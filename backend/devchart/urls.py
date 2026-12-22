# backend\devchart\urls.py
from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import UserRecipeViewSet, TimerPresetViewSet

router = DefaultRouter()
router.register(r'recipes', UserRecipeViewSet, basename='recipe')
router.register(r'timer-presets', TimerPresetViewSet, basename='timer-preset')

urlpatterns = [
    path('', include(router.urls)),
]