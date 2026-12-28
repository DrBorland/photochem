# backend/user/admin_login.py
"""Вход в Django-админку с двухфакторной защитой (TOTP).

Если у staff-пользователя включён TOTP (тот же, что в веб-интерфейсе —
профиль → «Двухфакторная защита»), пароль становится только первым шагом:
после него админка просит код из приложения-аутентификатора или резервный
код. По умолчанию TOTP выключен, и вход в админку остаётся одношаговым.

Отдельной настройки нет: правило то же, что у API, — ``totp.enabled_for()``
(учитывает ``settings.TOTP_ENABLED``). Потерянный телефон — та же команда
``manage.py totp_reset`` и действие «Сбросить TOTP» в админке.

Почему не ``AdminSite.login``: штатный ``LoginView`` вызывает ``login()``
сразу после проверки формы, а здесь между паролем и сессией нужен ещё один
шаг. Поэтому в ``urls.py`` путь ``admin/login/`` перекрыт этим
представлением, а всё «обычное» (GET-страница, ошибки формы, вход без
второго фактора) делегируется штатному ``admin.site.login`` без изменений.
"""

import time

from django.conf import settings
from django.contrib import admin
from django.contrib.admin.forms import AdminAuthenticationForm
from django.contrib.auth import login as auth_login
from django.contrib.auth.models import User
from django.contrib.auth.views import LoginView
from django.http import HttpResponseRedirect
from django.template.response import TemplateResponse
from django.urls import reverse
from django.utils.translation import gettext as _
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import csrf_protect
from django.views.decorators.debug import sensitive_post_parameters

from photochem_backend.core.logger import get_logger

from . import rate_limits, totp

logger = get_logger(__name__)

# Ожидание кода живёт в сессии: кто прошёл пароль, когда и куда его вести.
SESSION_KEY = 'admin_totp_pending'
# Сколько времени даётся на ввод кода после пароля (как у веб-входа).
PENDING_TTL = 300
# Скрытое поле, отличающее вторую ступень от первой.
STAGE_FIELD = 'totp_stage'
CODE_FIELD = 'totp_code'
# Ссылка «назад ко входу по паролю»: сбрасывает ожидание кода.
BACK_FIELD = 'back'


def _redirect_url(request):
    """Куда вести после входа — ровно как штатный ``AdminSite.login``.

    ``LoginView.get_redirect_url`` сам проверяет ``next`` (open redirect
    невозможен) и возвращает ``None``, если параметра нет или он не
    прошёл; тогда ведём в индекс админки.
    """
    return LoginView().get_redirect_url(request) or reverse(
        'admin:index', current_app=admin.site.name
    )


def _clear_pending(request):
    request.session.pop(SESSION_KEY, None)


def _pending_login(request):
    """Возвращает ``(user, next_url)`` ожидания кода или ``(None, '')``.

    Ожидание просрочено или пользователь перестал быть активным staff —
    оно сбрасывается: код без только что введённого пароля не спрашивается.
    """
    data = request.session.get(SESSION_KEY) or {}
    user_id = data.get('user_id')
    started = data.get('ts') or 0
    if not user_id or time.time() - started > PENDING_TTL:
        if data:
            _clear_pending(request)
        return None, ''
    user = User.objects.filter(pk=user_id).first()
    if user is None or not user.is_active or not user.is_staff:
        _clear_pending(request)
        return None, ''
    return user, data.get('next') or ''


def _render_totp_stage(request, user, *, next_url='', error=None):
    """Вторая ступень входа: форма ввода кода в оформлении админки."""
    site = admin.site
    app_path = request.get_full_path()
    separator = '&' if '?' in app_path else '?'
    context = {
        **site.each_context(request),
        'title': _('Вход в админку'),
        'username': user.get_username(),
        'app_path': app_path,
        'back_url': f'{app_path}{separator}{BACK_FIELD}=1',
        'next_url': next_url,
        'error': error,
    }
    request.current_app = site.name
    return TemplateResponse(request, 'admin/totp_login.html', context)


def _handle_totp_stage(request, user, next_url):
    """Проверяет код (или резервный код) и завершает вход в админку."""
    if rate_limits.hit('totp', str(user.pk)):
        logger.warning(f'Admin TOTP login throttled | user={user.username}')
        return _render_totp_stage(
            request, user, next_url=next_url,
            error=_('Слишком много попыток. Попробуйте позже.'),
        )

    method = totp.verify_code(user, request.POST.get(CODE_FIELD) or '')
    if method is None:
        logger.info(
            f'Admin TOTP login failed: wrong code | user={user.username}'
        )
        return _render_totp_stage(
            request, user, next_url=next_url,
            error=_('Неверный код. Проверьте время на устройстве.'),
        )

    _clear_pending(request)
    rate_limits.reset('totp', str(user.pk))
    # Пользователь пришёл из БД, а не из authenticate(): backend нужно
    # указать явно, иначе login() не знает, чем его проверять.
    backends = getattr(settings, 'AUTHENTICATION_BACKENDS', None) or [
        'django.contrib.auth.backends.ModelBackend'
    ]
    user.backend = backends[0]
    auth_login(request, user)
    logger.info(
        f'Admin login succeeded via TOTP ({method}) | user={user.username}'
    )
    # next_url уже проверен на первом шаге (см. _redirect_url).
    return HttpResponseRedirect(
        next_url or reverse('admin:index', current_app=admin.site.name)
    )


@sensitive_post_parameters('password', CODE_FIELD)
@csrf_protect
@never_cache
def admin_login_view(request, extra_context=None):
    """Замена штатного ``/admin/login/``: пароль → код, если включён TOTP."""
    site = admin.site

    # Уже вошли под staff — уводим в админку, как штатный AdminSite.login.
    if request.method == 'GET' and site.has_permission(request):
        return HttpResponseRedirect(_redirect_url(request))

    if request.method == 'POST' and request.POST.get(STAGE_FIELD) == '1':
        user, next_url = _pending_login(request)
        if user is not None:
            return _handle_totp_stage(request, user, next_url)
        logger.info('Admin TOTP stage rejected: no pending login')
        return site.login(request, extra_context)

    if request.method == 'POST':
        form_class = site.login_form or AdminAuthenticationForm
        form = form_class(request, data=request.POST)
        if form.is_valid() and totp.enabled_for(form.get_user()):
            user = form.get_user()
            # Сессии ещё нет: запоминаем, кто прошёл пароль, и просим код.
            next_url = _redirect_url(request)
            request.session[SESSION_KEY] = {
                'user_id': user.pk,
                'ts': time.time(),
                'next': next_url,
            }
            logger.info(
                f'Admin login: password accepted, TOTP required | '
                f'user={user.username}'
            )
            return _render_totp_stage(request, user, next_url=next_url)
        # Форма не прошла или второй фактор не нужен — вход как раньше.
        return site.login(request, extra_context)

    # GET: обновление страницы на втором шаге или возврат «назад» к паролю.
    if request.GET.get(BACK_FIELD) == '1':
        _clear_pending(request)
    else:
        user, next_url = _pending_login(request)
        if user is not None:
            return _render_totp_stage(request, user, next_url=next_url)
    return site.login(request, extra_context)
