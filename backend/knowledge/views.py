# backend/knowledge/views.py
from django.db import transaction
from django.db.models import Q
from rest_framework import permissions, status, viewsets
from photochem_backend.core.query_filters import multi_param
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.views import APIView

from photochem_backend.core.currencies import DEFAULT_CURRENCY
from photochem_backend.core.logger import get_logger
from photochem_backend.core.xlsx_export import (
    create_xlsx_response,
    log_export_error,
    log_export_start,
    log_export_success,
    save_workbook_to_response,
)

from .import_service import import_items
from .models import (
    Camera,
    DeveloperCard,
    FilmCard,
    LabCard,
    Lens,
    normalize_knowledge_name,
)
from .merge_service import MODELS as MERGE_MODELS, merge_knowledge_names
from .reference_service import build_reference_overview, build_reference_summary
from .rename_service import rename_knowledge_value
from .serializers import (
    CameraSerializer,
    DeveloperCardSerializer,
    FilmCardSerializer,
    LabCardSerializer,
    LensSerializer,
)
from .service import build_overview, build_summary, normalize_kind
from .xlsx_service import ENDPOINT_NAMES, build_template, build_workbook

logger = get_logger(__name__)


class KnowledgeViewSetMixin:
    """Общие фильтры и владелец для карточек техники."""

    model = None
    kind = None
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        queryset = self.model.objects.filter(user=self.request.user)

        search = self.request.query_params.get('search', '').strip()
        if search:
            queryset = queryset.filter(
                Q(name__icontains=search)
                | Q(brand__icontains=search)
                | Q(mount__icontains=search)
                | Q(serial_number__icontains=search)
            )

        statuses = multi_param(self.request.query_params, 'status')
        if statuses:
            queryset = queryset.filter(status__in=statuses)

        conditions = multi_param(self.request.query_params, 'condition')
        if conditions:
            queryset = queryset.filter(condition__in=conditions)

        return queryset

    def perform_create(self, serializer):
        logger.info(f"Creating gear item | user={self.request.user.username}")
        serializer.save(user=self.request.user)

    def perform_update(self, serializer):
        logger.info(
            f"Updating gear item id={self.get_object().id} | "
            f"user={self.request.user.username}"
        )
        serializer.save()

    def perform_destroy(self, instance):
        logger.warning(
            f"Deleting gear item id={instance.id} | "
            f"user={self.request.user.username}"
        )
        instance.delete()

    @action(detail=False, methods=['get'])
    def export_xlsx(self, request):
        singular = self.kind
        queryset = self.get_queryset()
        log_export_start(f'knowledge_{singular}', queryset.count())
        try:
            workbook = build_workbook(singular, queryset=queryset)
            response = create_xlsx_response(
                f'photochem_knowledge_{ENDPOINT_NAMES[singular]}.xlsx'
            )
            save_workbook_to_response(workbook, response)
            log_export_success(f'knowledge_{singular}', queryset.count())
            return response
        except Exception as e:
            log_export_error(f'knowledge_{singular}', e)
            return Response(
                {'error': f'Ошибка экспорта: {e}'},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    @action(detail=False, methods=['get'])
    def import_template(self, request):
        singular = self.kind
        currency = getattr(
            getattr(request.user, 'profile', None),
            'currency',
            DEFAULT_CURRENCY,
        )
        try:
            workbook = build_template(singular, currency=currency)
            response = create_xlsx_response(
                f'photochem_knowledge_{ENDPOINT_NAMES[singular]}_template.xlsx'
            )
            save_workbook_to_response(workbook, response)
            logger.info(
                f"Downloaded gear template | kind={singular} | "
                f"user={request.user.username}"
            )
            return response
        except Exception as e:
            logger.error(
                f"Failed to build gear template: {e}", exc_info=True
            )
            return Response(
                {'error': f'Ошибка генерации шаблона: {e}'},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    @action(detail=False, methods=['post'], url_path='import_excel')
    def import_excel(self, request):
        rows = request.data.get('items')
        if not isinstance(rows, list):
            return Response(
                {'error': 'Поле "items" должно быть массивом'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        mode = request.data.get('mode', 'append')
        dry_run = bool(request.data.get('dry_run', False))

        try:
            result = import_items(
                self.kind,
                request.user,
                rows,
                mode=mode,
                dry_run=dry_run,
            )
        except ValueError as e:
            return Response(
                {'error': str(e)}, status=status.HTTP_400_BAD_REQUEST
            )

        logger.info(
            f"Knowledge import | kind={self.kind}, user={request.user.username}, "
            f"mode={mode}, dry_run={dry_run}, created={result['created']}, "
            f"skipped={result['skipped']}, errors={len(result['errors'])}, "
            f"deleted={result['deleted']}"
        )
        return Response(result)


class CameraViewSet(KnowledgeViewSetMixin, viewsets.ModelViewSet):
    model = Camera
    kind = 'camera'
    serializer_class = CameraSerializer


class LensViewSet(KnowledgeViewSetMixin, viewsets.ModelViewSet):
    model = Lens
    kind = 'lens'
    serializer_class = LensSerializer


class ReferenceViewSetMixin:
    """Общие CRUD- и XLSX-операции для карточек проявителей и плёнок."""

    model = None
    kind = None
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        queryset = self.model.objects.filter(user=self.request.user)
        search = self.request.query_params.get('search', '').strip()
        if search:
            conditions = Q(name__icontains=search) | Q(notes__icontains=search)
            if self.kind == 'lab':
                conditions |= Q(address__icontains=search) | Q(url__icontains=search)
            queryset = queryset.filter(conditions)
        return queryset

    def perform_create(self, serializer):
        logger.info(
            f"Creating knowledge card | model={self.model.__name__} | "
            f"user={self.request.user.username}"
        )
        serializer.save(user=self.request.user)

    def perform_update(self, serializer):
        logger.info(
            f"Updating knowledge card id={self.get_object().id} | "
            f"model={self.model.__name__} | user={self.request.user.username}"
        )
        serializer.save()

    def perform_destroy(self, instance):
        logger.warning(
            f"Deleting knowledge card id={instance.id} | "
            f"model={self.model.__name__} | user={self.request.user.username}"
        )
        instance.delete()

    @action(detail=False, methods=['get'])
    def export_xlsx(self, request):
        singular = self.kind
        queryset = self.get_queryset()
        log_export_start(f'knowledge_{singular}', queryset.count())
        try:
            workbook = build_workbook(singular, queryset=queryset)
            response = create_xlsx_response(
                f'photochem_knowledge_{ENDPOINT_NAMES[singular]}.xlsx'
            )
            save_workbook_to_response(workbook, response)
            log_export_success(f'knowledge_{singular}', queryset.count())
            return response
        except Exception as e:
            log_export_error(f'knowledge_{singular}', e)
            return Response(
                {'error': f'Ошибка экспорта: {e}'},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    @action(detail=False, methods=['get'])
    def import_template(self, request):
        singular = self.kind
        try:
            workbook = build_template(singular)
            response = create_xlsx_response(
                f'photochem_knowledge_{ENDPOINT_NAMES[singular]}_template.xlsx'
            )
            save_workbook_to_response(workbook, response)
            logger.info(
                f"Downloaded knowledge template | kind={singular} | "
                f"user={request.user.username}"
            )
            return response
        except Exception as e:
            logger.error(
                f"Failed to build knowledge template: {e}", exc_info=True
            )
            return Response(
                {'error': f'Ошибка генерации шаблона: {e}'},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    @action(detail=False, methods=['post'], url_path='import_excel')
    def import_excel(self, request):
        rows = request.data.get('items')
        if not isinstance(rows, list):
            return Response(
                {'error': 'Поле "items" должно быть массивом'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        mode = request.data.get('mode', 'append')
        dry_run = bool(request.data.get('dry_run', False))

        try:
            result = import_items(
                self.kind,
                request.user,
                rows,
                mode=mode,
                dry_run=dry_run,
            )
        except ValueError as e:
            return Response(
                {'error': str(e)}, status=status.HTTP_400_BAD_REQUEST
            )

        logger.info(
            f"Knowledge import | kind={self.kind}, user={request.user.username}, "
            f"mode={mode}, dry_run={dry_run}, created={result['created']}, "
            f"skipped={result['skipped']}, errors={len(result['errors'])}, "
            f"deleted={result['deleted']}"
        )
        return Response(result)


class DeveloperCardViewSet(ReferenceViewSetMixin, viewsets.ModelViewSet):
    model = DeveloperCard
    kind = 'developer'
    serializer_class = DeveloperCardSerializer


class FilmCardViewSet(ReferenceViewSetMixin, viewsets.ModelViewSet):
    model = FilmCard
    kind = 'film'
    serializer_class = FilmCardSerializer


class LabCardViewSet(ReferenceViewSetMixin, viewsets.ModelViewSet):
    model = LabCard
    kind = 'lab'
    serializer_class = LabCardSerializer


class KnowledgeOverviewView(APIView):
    """Строки и сводка для страницы «База знаний»."""

    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        requested_kind = request.query_params.get('kind')
        reference_serializers = {
            'developer': DeveloperCardSerializer,
            'film': FilmCardSerializer,
            'lab': LabCardSerializer,
        }
        if requested_kind in reference_serializers:
            serializer_class = reference_serializers[requested_kind]
            rows = []
            for row in build_reference_overview(request.user, requested_kind):
                card = row.pop('card')
                row['card'] = serializer_class(card).data if card else None
                rows.append(row)
            return Response(
                {
                    'kind': requested_kind,
                    'summary': build_reference_summary(
                        request.user, requested_kind
                    ),
                    'rows': rows,
                }
            )

        kind = normalize_kind(requested_kind)
        serializer_class = LensSerializer if kind == 'lens' else CameraSerializer

        rows = []
        for row in build_overview(request.user, kind):
            card = row.pop('card')
            row['card'] = serializer_class(card).data if card else None
            rows.append(row)

        return Response(
            {
                'kind': kind,
                'summary': build_summary(request.user, kind),
                'rows': rows,
            }
        )


class KnowledgeSuggestionsView(APIView):
    """Список имён для автодополнения: история + карточки."""

    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        requested_kind = request.query_params.get('kind')
        if requested_kind in ('developer', 'film', 'lab'):
            rows = build_reference_overview(request.user, requested_kind)
        else:
            kind = normalize_kind(requested_kind)
            rows = build_overview(request.user, kind)
        return Response([row['name'] for row in rows])


class KnowledgeMergeView(APIView):
    """Объединение дублей в базе знаний — два режима.

    * ``card_id`` + ``target_name`` — карточка переименовывается в подсказанное
      название из истории (кнопка «Объединить с «…»»);
    * ``source_name`` + ``target_name`` — ручное слияние двух произвольных
      строк списка, в том числе без вложенности названий («Nikkor 85 1.8» и
      «Nikon 85/1.8»): связанные записи переименовываются, карточки
      объединяются, лишняя строка исчезает.

    Оба режима атомарны: нет промежуточного состояния, когда карточка уже
    переименована, а история ещё нет.
    """

    permission_classes = [permissions.IsAuthenticated]

    CONFIG = MERGE_MODELS

    def post(self, request):
        kind = request.data.get('kind')
        if kind not in self.CONFIG:
            return Response(
                {'error': f'Unsupported kind: {kind!r}'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        source_name = (request.data.get('source_name') or '').strip()
        if source_name:
            return self._merge_rows(request, kind, source_name)

        card_id = request.data.get('card_id')
        target_name = (request.data.get('target_name') or '').strip()
        if not target_name:
            return Response(
                {'error': 'target_name must not be empty'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        model, rename_field = self.CONFIG[kind]
        card = model.objects.filter(user=request.user, pk=card_id).first()
        if card is None:
            return Response(
                {'error': 'Card not found'},
                status=status.HTTP_404_NOT_FOUND,
            )

        target_key = normalize_knowledge_name(target_name)
        if model.objects.filter(
            user=request.user, name_key=target_key
        ).exclude(pk=card.pk).exists():
            return Response(
                {'error': 'A card with this name already exists'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            rename_result = rename_knowledge_value(
                request.user,
                rename_field,
                card.name,
                target_name,
            )
            card.name = target_name
            card.save()

        return Response(
            {
                'merged': True,
                'name': card.name,
                'renamed': rename_result['updated'],
                'details': rename_result['details'],
            }
        )

    def _merge_rows(self, request, kind, source_name):
        """Ручное слияние: исходная строка -> выбранная цель."""
        target_name = (request.data.get('target_name') or '').strip()
        if not target_name:
            return Response(
                {'error': 'target_name must not be empty'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            result = merge_knowledge_names(
                request.user, kind, source_name, target_name
            )
        except ValueError as e:
            return Response(
                {'error': str(e)}, status=status.HTTP_400_BAD_REQUEST
            )
        except LookupError as e:
            return Response(
                {'error': str(e)}, status=status.HTTP_404_NOT_FOUND
            )
        return Response(result)


class KnowledgeRenameView(APIView):
    """Массовая замена названия в рецептах, сканах, черновиках и запасах."""

    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        field = request.data.get('field')
        old_name = request.data.get('from')
        new_name = request.data.get('to')
        dry_run = bool(request.data.get('dry_run', False))

        try:
            result = rename_knowledge_value(
                request.user,
                field,
                old_name,
                new_name,
                dry_run=dry_run,
            )
        except ValueError as e:
            return Response(
                {'error': str(e)},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(result)
