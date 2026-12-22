# backend\photochem_backend\core\middleware.py
import time
from django.utils.deprecation import MiddlewareMixin
from photochem_backend.core.logger import get_logger

from django.utils import translation

# Используем специальный API логгер
api_logger = get_logger('api')

class RequestLoggingMiddleware(MiddlewareMixin):
    """Логирует все API запросы и ответы в отдельный файл"""
    
    def process_request(self, request):
        request.start_time = time.time()
        
    def process_response(self, request, response):
        # Логируем только API запросы
        if request.path.startswith('/api/'):
            duration = time.time() - request.start_time
            
            log_data = {
                'method': request.method,
                'path': request.path,
                'status': response.status_code,
                'duration': f"{duration:.3f}s",
                'user': getattr(request.user, 'username', 'anonymous'),
                'ip': self.get_client_ip(request),
            }
            
            # Логируем все запросы как INFO
            api_logger.info(f"API Request: {log_data}")
                
        return response
    
    def get_client_ip(self, request):
        x_forwarded_for = request.META.get('HTTP_X_FORWARDED_FOR')
        if x_forwarded_for:
            ip = x_forwarded_for.split(',')[0]
        else:
            ip = request.META.get('REMOTE_ADDR')
        return ip


class UserLanguageMiddleware:
    """Активирует язык из UserProfile.language для авторизованных запросов.

    Ставится в MIDDLEWARE **после** AuthenticationMiddleware (иначе
    request.user — AnonymousUser) и после LocaleMiddleware. Для анонимных
    запросов язык остаётся тем, что выбрал LocaleMiddleware.
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        language = None
        user = getattr(request, 'user', None)
        if user is not None and user.is_authenticated:
            try:
                language = getattr(user.profile, 'language', None)
            except Exception:
                # Профиля может не быть у совсем старых пользователей.
                language = None

        if language:
            translation.activate(language)
            request.LANGUAGE_CODE = translation.get_language()

        response = self.get_response(request)

        if language:
            translation.deactivate()

        return response
