# backend\materials\urls.py
from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import FilmStockViewSet, ChemicalTypeViewSet, ChemicalProductViewSet, ChemicalUsageViewSet

router = DefaultRouter()
router.register(r'films', FilmStockViewSet, basename='filmstock')
router.register(r'chemical-types', ChemicalTypeViewSet, basename='chemicaltype')
router.register(r'chemicals', ChemicalProductViewSet, basename='chemicalproduct')
router.register(r'chemical-usage', ChemicalUsageViewSet, basename='chemicalusage')

urlpatterns = [
    path('', include(router.urls)),
]