# backend\notifications\views.py
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from django.utils.translation import gettext as _

from user.models import UserProfile
from .models import NotificationSettings
from .serializers import NotificationSettingsSerializer
from .services import EmailNotificationService
from photochem_backend.core.logger import get_logger

logger = get_logger(__name__)


class NotificationSettingsView(APIView):
    """Управление настройками уведомлений."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user_info = f"user={request.user.username}"
        logger.info(f"Request notification settings | {user_info}")

        try:
            profile, _ = UserProfile.objects.get_or_create(user=request.user)
            settings, _ = NotificationSettings.objects.get_or_create(user_profile=profile)

            serializer = NotificationSettingsSerializer(settings)
            logger.debug(f"Notification settings returned | {user_info}")
            return Response(serializer.data)

        except Exception as e:
            logger.error(f"Error getting notification settings: {e} | {user_info}", exc_info=True)
            return Response(
                {'error': _('Ошибка при получении настроек: %(error)s') % {'error': e}},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    def put(self, request):
        user_info = f"user={request.user.username}"
        logger.info(f"Update notification settings | {user_info}")

        try:
            profile, _ = UserProfile.objects.get_or_create(user=request.user)
            settings, _ = NotificationSettings.objects.get_or_create(user_profile=profile)

            serializer = NotificationSettingsSerializer(
                settings, data=request.data, partial=True
            )
            if serializer.is_valid():
                serializer.save()
                logger.debug(f"Notification settings updated | {user_info}")
                return Response(serializer.data)

            logger.warning(f"Validation error in notification settings: {serializer.errors} | {user_info}")
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        except Exception as e:
            logger.error(f"Error updating notification settings: {e} | {user_info}", exc_info=True)
            return Response(
                {'error': _('Ошибка при обновлении настроек: %(error)s') % {'error': e}},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

class TestEmailView(APIView):
    """Отправляет тестовое письмо на email текущего пользователя."""
    permission_classes = [IsAuthenticated]

    def post(self, request):
        user_info = f"user={request.user.username}"
        user = request.user

        if not user.email:
            logger.warning(f"Test email: user has no email | {user_info}")
            return Response(
                {'error': _('Email не указан в профиле. Укажите email на странице профиля.')},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            sent = EmailNotificationService.send_test_email(user)
            if not sent:
                raise RuntimeError(_('Письмо не отправлено'))
            logger.info(f"Test email sent to {user.email} | {user_info}")
            return Response({
                'success': True,
                'message': _('Письмо отправлено на %(email)s') % {'email': user.email},
            })
        except Exception as e:
            logger.error(f"Test email failed: {e} | {user_info}", exc_info=True)
            return Response(
                {'error': _('Ошибка отправки: %(error)s') % {'error': e}},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )