# users/urls.py
from django.urls import path
from .views import (
    MyTokenObtainPairView,
    CustomTokenRefreshView,
    LogoutView,
    RegisterView,
    UserProfileView,
    AuthConfigView,
    VerifyEmailView,
    ResendVerificationView,
    PasswordResetRequestView,
    PasswordResetConfirmView,
)

urlpatterns = [
    path('api/token/', MyTokenObtainPairView.as_view(), name='token_obtain_pair'),
    path('api/token/refresh/', CustomTokenRefreshView.as_view(), name='token_refresh'),
    path('api/LogoutUser/', LogoutView.as_view(), name='logout'),
    path('api/register/', RegisterView.as_view(), name='register'),
    path('api/profile/', UserProfileView.as_view(), name='profile'),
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