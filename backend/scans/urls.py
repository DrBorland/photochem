# backend\scans\urls.py
from django.urls import path
from .views import (
    ScanListCreateView,
    ScanRetrieveUpdateDestroyView,
    ScanDraftListCreateView,
    ScanDraftRetrieveUpdateDestroyView,
    ScanExportLabelsSSEView,
    ScanExportLabelsFileView,
    ScanExportXlsxView,
    ScanImportTemplateView,
    ScanImportXlsxView,
    ScanRenameValueView,
    get_user_films,
    get_user_cameras,
    get_user_lenses,
    get_scan_filter_options,
)

urlpatterns = [
    path('', ScanListCreateView.as_view(), name='scan-list'),
    path('<int:pk>/', ScanRetrieveUpdateDestroyView.as_view(), name='scan-detail'),
    path('export-labels/sse/', ScanExportLabelsSSEView.as_view(), name='scan-export-labels-sse'),
    path('export-labels/file/', ScanExportLabelsFileView.as_view(), name='scan-export-labels-file'),
    path('export_xlsx/', ScanExportXlsxView.as_view(), name='scan-export-xlsx'),
    path('import_template/', ScanImportTemplateView.as_view(), name='scan-import-template'),
    path('import_excel/', ScanImportXlsxView.as_view(), name='scan-import-excel'),
    path('rename_value/', ScanRenameValueView.as_view(), name='scan-rename-value'),
    path('drafts/', ScanDraftListCreateView.as_view(), name='scan-draft-list'),
    path(
        'drafts/<int:pk>/',
        ScanDraftRetrieveUpdateDestroyView.as_view(),
        name='scan-draft-detail',
    ),
    path('filter_options/', get_scan_filter_options, name='scan-filter-options'),
    path('films/', get_user_films, name='user-films'),
    path('cameras/', get_user_cameras, name='user-cameras'),
    path('lenses/', get_user_lenses, name='user-lenses'),
]