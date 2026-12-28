# backend\photochem_backend\urls.py
from django.contrib import admin
from django.urls import path, include

from user.admin_login import admin_login_view

urlpatterns = [
    path('', include('user.urls')),
    path('', include('notifications.urls')),
    # Вход в админку: при включённом у staff-пользователя TOTP — два шага
    # (см. user/admin_login.py). Стоит раньше admin.site.urls, поэтому
    # /admin/login/ попадает сюда; всё остальное админки не меняется.
    path('admin/login/', admin_login_view),
    path('admin/', admin.site.urls),
    path('api/scans/', include('scans.urls')),
    path('api/', include('devchart.urls')),
    path('api/materials/', include('materials.urls')),
    path('api/knowledge/', include('knowledge.urls')),
]