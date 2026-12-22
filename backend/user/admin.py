# backend/user/admin.py
"""Админка аккаунтов: отметка подтверждения email и токены действий.

Полноценная проверка адреса не должна быть единственным способом активации:
на self-hosted инстансе без SMTP администратор подтверждает пользователей
вручную — действие «Подтвердить email вручную» или команда ``verify_user``.
"""

from django.conf import settings
from django.contrib import admin, messages
from django.utils.translation import gettext_lazy as _

from .models import UserActionToken, UserProfile
from .verification import activate, is_email_verified, mark_email_verified


@admin.register(UserProfile)
class UserProfileAdmin(admin.ModelAdmin):
    list_display = (
        'user', 'email_verified_at', 'language', 'currency', 'timezone',
    )
    list_filter = (
        'language', 'currency',
        ('email_verified_at', admin.EmptyFieldListFilter),
    )
    search_fields = ('user__username', 'user__email')
    readonly_fields = ('created_at', 'updated_at', 'email_verified_at')
    actions = ('mark_verified', 'send_verification')

    def changelist_view(self, request, extra_context=None):
        # Единственная комбинация, которая ломает регистрацию: проверка
        # включена, а письмо уйти не может. Предупреждаем прямо в админке.
        if (
            settings.EMAIL_VERIFICATION_REQUIRED
            and not settings.EMAIL_DELIVERY_CONFIGURED
        ):
            self.message_user(
                request,
                _(
                    'Подтверждение email включено, но SMTP не настроен: '
                    'письма не уходят. Подтверждайте аккаунты вручную.'
                ),
                messages.WARNING,
            )
        return super().changelist_view(request, extra_context)

    @admin.action(description=_('Подтвердить email вручную'))
    def mark_verified(self, request, queryset):
        changed = 0
        for profile in queryset.select_related('user'):
            user = profile.user
            if not is_email_verified(user):
                mark_email_verified(user)
            if activate(user):
                changed += 1
        self.message_user(
            request,
            _('Подтверждено и активировано: %(count)s') % {'count': changed},
            messages.SUCCESS,
        )

    @admin.action(description=_('Отправить письмо подтверждения повторно'))
    def send_verification(self, request, queryset):
        from notifications.tasks import queue_auth_email

        from . import tokens

        sent = 0
        skipped = 0
        for profile in queryset.select_related('user'):
            user = profile.user
            if is_email_verified(user) or not user.email:
                skipped += 1
                continue
            raw = tokens.issue(
                user, UserActionToken.PURPOSE_EMAIL_VERIFICATION
            )
            queue_auth_email(user, raw, 'email_verification')
            sent += 1
        self.message_user(
            request,
            _('Писем отправлено: %(sent)s, пропущено: %(skipped)s')
            % {'sent': sent, 'skipped': skipped},
            messages.SUCCESS if sent else messages.WARNING,
        )


@admin.register(UserActionToken)
class UserActionTokenAdmin(admin.ModelAdmin):
    """Токены только для чтения: хеши наружу не показываем, вручную не создаём."""

    list_display = (
        'user', 'purpose', 'email', 'created_at', 'expires_at', 'used_at',
    )
    list_filter = ('purpose', ('used_at', admin.EmptyFieldListFilter))
    search_fields = ('user__username', 'user__email', 'email')
    readonly_fields = (
        'user', 'purpose', 'email', 'created_at', 'expires_at', 'used_at',
    )

    def has_add_permission(self, request):
        return False
