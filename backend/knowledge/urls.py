# backend/knowledge/urls.py
from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import (
    CameraViewSet,
    DeveloperCardViewSet,
    FilmCardViewSet,
    KnowledgeMergeView,
    KnowledgeOverviewView,
    KnowledgeRenameView,
    KnowledgeSuggestionsView,
    LabCardViewSet,
    LensViewSet,
)

router = DefaultRouter()
router.register(r'cameras', CameraViewSet, basename='knowledge-camera')
router.register(r'lenses', LensViewSet, basename='knowledge-lens')
router.register(r'developers', DeveloperCardViewSet, basename='knowledge-developer')
router.register(r'films', FilmCardViewSet, basename='knowledge-film')
router.register(r'labs', LabCardViewSet, basename='knowledge-lab')

urlpatterns = [
    path('overview/', KnowledgeOverviewView.as_view(), name='knowledge-overview'),
    path('suggestions/', KnowledgeSuggestionsView.as_view(), name='knowledge-suggestions'),
    path('rename/', KnowledgeRenameView.as_view(), name='knowledge-rename'),
    path('merge/', KnowledgeMergeView.as_view(), name='knowledge-merge'),
    path('', include(router.urls)),
]
