# users/urls.py
from django.urls import path
from .views import (
    MyTokenObtainPairView,
    CustomTokenRefreshView,
    LogoutView,
    RegisterView,
    UserProfileView,
    ChangePasswordView,
    AuthConfigView,
    VerifyEmailView,
    ResendVerificationView,
    PasswordResetRequestView,
    PasswordResetConfirmView,
    SessionTokenView,
    SessionStateView,
    TOTPLoginView,
    TOTPStatusView,
    TOTPSetupView,
    TOTPConfirmView,
    TOTPRecoveryCodesView,
    TOTPDisableView,
)

urlpatterns = [
    path('api/token/', MyTokenObtainPairView.as_view(), name='token_obtain_pair'),
    # Второй шаг входа: код из аутентификатора (после /api/token/ с TOTP).
    path('api/token/totp/', TOTPLoginView.as_view(), name='token_obtain_totp'),
    # Сквозной вход из админки: токены по активной Django-сессии браузера.
    path('api/token/session/', SessionTokenView.as_view(), name='token_obtain_session'),
    # Кто сейчас в сессии браузера (сверка при возврате на вкладку).
    path('api/session-state/', SessionStateView.as_view(), name='session_state'),
    path('api/token/refresh/', CustomTokenRefreshView.as_view(), name='token_refresh'),
    # Двухфакторная защита в профиле.
    path('api/totp/', TOTPStatusView.as_view(), name='totp-status'),
    path('api/totp/setup/', TOTPSetupView.as_view(), name='totp-setup'),
    path('api/totp/confirm/', TOTPConfirmView.as_view(), name='totp-confirm'),
    path(
        'api/totp/recovery-codes/',
        TOTPRecoveryCodesView.as_view(),
        name='totp-recovery-codes',
    ),
    path('api/totp/disable/', TOTPDisableView.as_view(), name='totp-disable'),
    path('api/LogoutUser/', LogoutView.as_view(), name='logout'),
    path('api/register/', RegisterView.as_view(), name='register'),
    path('api/profile/', UserProfileView.as_view(), name='profile'),
    path(
        'api/profile/password/',
        ChangePasswordView.as_view(),
        name='profile-password',
    ),
    # Публичные страницы входа: без авторизации.
    path('api/auth-config/', AuthConfigView.as_view(), name='auth-config'),
    path('api/verify-email/', VerifyEmailView.as_view(), name='verify-email'),
    path(
        'api/resend-verification/',
        ResendVerificationView.as_view(),
        name='resend-verification',
    ),
    path(
        'api/password-reset/',
        PasswordResetRequestView.as_view(),
        name='password-reset',
    ),
    path(
        'api/password-reset/confirm/',
        PasswordResetConfirmView.as_view(),
        name='password-reset-confirm',
    ),
]