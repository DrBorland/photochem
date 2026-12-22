from django.urls import path
from .views import NotificationSettingsView, TestEmailView

urlpatterns = [
    path('api/notification-settings/', NotificationSettingsView.as_view(), name='notification-settings'),
    path('api/notification-settings/test-email/', TestEmailView.as_view(), name='notification-settings-test-email'),
]