# backend\devchart\views.py
from rest_framework import generics, viewsets, permissions, status
from rest_framework.decorators import action
from rest_framework.response import Response
from django.db.models import Q
from photochem_backend.core.query_filters import multi_param
from photochem_backend.core.pagination import PerPagePagination
from django.utils.translation import gettext as _

from .models import UserRecipe, TimerPreset
from .serializers import (
    UserRecipeSerializer,
    UserRecipeListSerializer,
    TimerPresetSerializer,
)
from .xlsx_service import (
    build_recipes_workbook,
    build_recipes_template_workbook,
)
from photochem_backend.core.xlsx_export import (
    create_xlsx_response,
    save_workbook_to_response,
    log_export_start,
    log_export_success,
    log_export_error,
)
from photochem_backend.core.logger import get_logger

logger = get_logger(__name__)


def _sorted_iso_values(values):
    """Уникальные ISO рецептов: числа по возрастанию, затем текст."""
    def sort_key(value):
        raw = str(value).strip()
        try:
            return (0, int(raw), raw)
        except (TypeError, ValueError):
            return (1, 0, raw)

    unique = {
        str(value).strip()
        for value in values
        if value is not None and str(value).strip()
    }
    return sorted(unique, key=sort_key)


class RecipePagination(PerPagePagination):
    """Список рецептов пользователя: 20 на страницу, ``per_page=all`` — все."""


class UserRecipeViewSet(viewsets.ModelViewSet):
    serializer_class = UserRecipeSerializer
    permission_classes = [permissions.IsAuthenticated]
    pagination_class = RecipePagination

    def get_serializer_class(self):
        if self.action == 'list':
            return UserRecipeListSerializer
        return UserRecipeSerializer

    def get_queryset(self):
        qs = (
            UserRecipe.objects
            .filter(user=self.request.user)
            .select_related('timer_preset')
            .order_by('-created_at')
        )

        search = self.request.query_params.get('search', '').strip()
        if search:
            qs = qs.filter(
                Q(name__icontains=search)
                | Q(film_name__icontains=search)
                | Q(developer_name__icontains=search)
            )

        process_types = multi_param(self.request.query_params, 'process_type')
        if process_types:
            qs = qs.filter(process_type__in=process_types)

        film_names = multi_param(self.request.query_params, 'film_name')
        if film_names:
            qs = qs.filter(film_name__in=film_names)

        developer_names = multi_param(
            self.request.query_params, 'developer_name'
        )
        if developer_names:
            qs = qs.filter(developer_name__in=developer_names)

        isos = multi_param(self.request.query_params, 'iso')
        if isos:
            qs = qs.filter(iso__in=isos)

        # Push/pull: «push» — только недодержка, «pull» — только передержка,
        # «none» — рецепты без пометки (снимали на номинал). Можно выбрать
        # несколько значений — внутри фильтра они объединяются по OR.
        push_values = multi_param(self.request.query_params, 'push')
        push_queries = []
        if 'push' in push_values:
            push_queries.append(Q(push_stops__gt=0))
        if 'pull' in push_values:
            push_queries.append(Q(push_stops__lt=0))
        if 'none' in push_values:
            push_queries.append(Q(push_stops__isnull=True) | Q(push_stops=0))
        if push_queries:
            push_query = push_queries[0]
            for clause in push_queries[1:]:
                push_query |= clause
            qs = qs.filter(push_query)

        return qs

    def perform_create(self, serializer):
        logger.info(f"Creating recipe | user={self.request.user.username}")
        serializer.save(user=self.request.user)

    @action(detail=False, methods=['get'])
    def filter_options(self, request):
        """Уникальные плёнки, проявители и ISO для фильтров.

        Учитываем только process_type, чтобы выпадающие списки
        не сужались при выборе плёнки/проявителя/ISO.
        """
        qs = UserRecipe.objects.filter(user=request.user)

        process_types = multi_param(request.query_params, 'process_type')
        if process_types:
            qs = qs.filter(process_type__in=process_types)

        films = list(
            qs.values_list('film_name', flat=True)
            .distinct()
            .order_by('film_name')
        )
        developers = list(
            qs.values_list('developer_name', flat=True)
            .distinct()
            .order_by('developer_name')
        )
        isos = _sorted_iso_values(qs.values_list('iso', flat=True))

        return Response({
            'films': films,
            'developers': developers,
            'isos': isos,
        })

    @action(detail=False, methods=['get'])
    def export_xlsx(self, request):
        """Экспорт всех рецептов пользователя в XLSX (openpyxl)."""
        user_info = f"user={request.user.username}"
        log_export_start('recipes', UserRecipe.objects.filter(user=request.user).count())
        try:
            workbook = build_recipes_workbook(request.user)
            response = create_xlsx_response('photochem_recipes.xlsx')
            save_workbook_to_response(workbook, response)
            log_export_success(
                'recipes',
                UserRecipe.objects.filter(user=request.user).count(),
            )
            logger.info(f"Exported recipes to XLSX | {user_info}")
            return response
        except Exception as e:
            log_export_error('recipes', e)
            logger.error(f"Failed to export recipes to XLSX | {user_info}: {e}", exc_info=True)
            return Response(
                {'error': _('Ошибка экспорта: %(error)s') % {'error': e}},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    @action(detail=False, methods=['get'])
    def import_template(self, request):
        """Скачать XLSX-шаблон для импорта рецептов."""
        user_info = f"user={request.user.username}"
        try:
            workbook = build_recipes_template_workbook()
            response = create_xlsx_response('photochem_recipes_template.xlsx')
            save_workbook_to_response(workbook, response)
            logger.info(f"Downloaded recipes import template | {user_info}")
            return response
        except Exception as e:
            logger.error(f"Failed to build recipes template | {user_info}: {e}", exc_info=True)
            return Response(
                {'error': _('Ошибка генерации шаблона: %(error)s') % {'error': e}},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    @action(detail=False, methods=['post'], url_path='import_excel')
    def import_excel(self, request):
        """Импорт рецептов из распарсенного на фронте XLSX.

        Тело запроса:
          {
            "recipes": [{name, film_name, ...}, ...],
            "mode": "append" | "replace",
            "dry_run": true | false
          }
        """
        from .import_service import import_recipes

        rows = request.data.get('recipes')
        if not isinstance(rows, list):
            return Response(
                {'error': _('Поле "recipes" должно быть массивом')},
                status=status.HTTP_400_BAD_REQUEST,
            )

        mode = request.data.get('mode', 'append')
        dry_run = bool(request.data.get('dry_run', False))

        try:
            result = import_recipes(request.user, rows, mode=mode, dry_run=dry_run)
        except ValueError as e:
            return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)

        logger.info(
            f"Recipes import | user={request.user.username}, "
            f"mode={mode}, dry_run={dry_run}, "
            f"created={result['created']}, skipped={result['skipped']}, "
            f"errors={len(result['errors'])}, deleted={result['deleted']}"
        )
        return Response(result)


class TimerPresetViewSet(viewsets.ModelViewSet):
    serializer_class = TimerPresetSerializer
    permission_classes = [permissions.IsAuthenticated]
    pagination_class = None

    def get_queryset(self):
        return (
            TimerPreset.objects
            .filter(user=self.request.user)
            .select_related('recipe')
            .order_by('-updated_at')
        )

    def perform_create(self, serializer):
        logger.info(f"Creating timer preset | user={self.request.user.username}")
        serializer.save(user=self.request.user)

    def perform_update(self, serializer):
        instance = self.get_object()
        if instance.recipe_id:
            new_type = serializer.validated_data.get('process_type')
            if new_type and new_type != instance.process_type:
                from rest_framework.exceptions import PermissionDenied
                raise PermissionDenied(
                    _('Нельзя изменить тип процесса у пресета с рецептом. '
                      'Измените тип в самом рецепте.')
                )
        serializer.save()