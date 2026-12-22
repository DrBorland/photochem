# backend\photochem_backend\urls.py
from django.contrib import admin
from django.urls import path, include

urlpatterns = [
    path('', include('user.urls')),
    path('', include('notifications.urls')),
    path('admin/', admin.site.urls),
    path('api/scans/', include('scans.urls')),
    path('api/', include('devchart.urls')),
    path('api/materials/', include('materials.urls')),
    path('api/knowledge/', include('knowledge.urls')),
]