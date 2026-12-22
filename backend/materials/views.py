# backend\materials\views.py
from rest_framework import viewsets, permissions, status
from rest_framework.decorators import action
from rest_framework.response import Response
from photochem_backend.core.query_filters import multi_param
from django.db.models import Q, Sum
from decimal import Decimal
from datetime import date, timedelta
from django.utils import timezone
from django.utils.translation import gettext as _

from .models import FilmStock, ChemicalType, ChemicalProduct, ChemicalUsage
from .dashboard_service import (
    build_chemicals_dashboard,
    build_films_dashboard,
    has_active_filters,
)
from .pagination import MaterialsPagination
from .serializers import (
    FilmStockSerializer,
    ChemicalTypeSerializer,
    ChemicalProductSerializer,
    ChemicalUsageSerializer,
    ChemicalUsageCreateSerializer,
)
from .xlsx_service import (
    build_films_workbook,
    build_films_template_workbook,
    build_chemicals_workbook,
    build_chemicals_template_workbook,
)
from photochem_backend.core.xlsx_export import (
    create_xlsx_response,
    save_workbook_to_response,
    log_export_start,
    log_export_success,
    log_export_error,
)
from photochem_backend.core.currencies import DEFAULT_CURRENCY
from photochem_backend.core.logger import get_logger

logger = get_logger(__name__)


def _as_bool(value, default=True):
    """Флаг из JSON или form-data: 'false'/'0'/'no' тоже дают False."""
    if value is None:
        return default
    if isinstance(value, bool):
        return value
    return str(value).strip().lower() not in ('false', '0', 'no', 'off', '')


def _parse_int(value):
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _parse_date(value):
    if not value:
        return None
    try:
        return date.fromisoformat(str(value).strip())
    except (TypeError, ValueError):
        return None


class FilmStockViewSet(viewsets.ModelViewSet):
    serializer_class = FilmStockSerializer
    permission_classes = [permissions.IsAuthenticated]
    pagination_class = MaterialsPagination

    def get_queryset(self):
        qs = FilmStock.objects.filter(user=self.request.user)
        params = self.request.query_params

        search = params.get('search', '').strip()
        if search:
            qs = qs.filter(name__icontains=search)

        film_formats = multi_param(params, 'film_format')
        if film_formats:
            qs = qs.filter(format__in=film_formats)

        film_types = multi_param(params, 'film_type')
        if film_types:
            qs = qs.filter(film_type__in=film_types)

        color_types = multi_param(params, 'color_type')
        if color_types:
            qs = qs.filter(color_type__in=color_types)

        iso_values = [
            value
            for value in (_parse_int(raw) for raw in multi_param(params, 'iso'))
            if value is not None
        ]
        if iso_values:
            qs = qs.filter(iso__in=iso_values)

        quantity_min = _parse_int(params.get('quantity_min'))
        if quantity_min is not None:
            qs = qs.filter(quantity__gte=quantity_min)

        quantity_max = _parse_int(params.get('quantity_max'))
        if quantity_max is not None:
            qs = qs.filter(quantity__lte=quantity_max)

        expiry_date_from = _parse_date(params.get('expiry_date_from'))
        if expiry_date_from:
            qs = qs.filter(expiry_date__gte=expiry_date_from)

        expiry_date_to = _parse_date(params.get('expiry_date_to'))
        if expiry_date_to:
            qs = qs.filter(expiry_date__lte=expiry_date_to)

        return qs

    def perform_create(self, serializer):
        logger.info(f"Creating film | user={self.request.user.username}")
        serializer.save(user=self.request.user)

    def perform_update(self, serializer):
        logger.info(f"Updating film id={self.get_object().id} | user={self.request.user.username}")
        serializer.save()

    def perform_destroy(self, instance):
        logger.warning(f"Deleting film id={instance.id} | user={self.request.user.username}")
        instance.delete()

    @action(detail=False, methods=['get'])
    def filter_options(self, request):
        """Доступные значения для фильтров (без учёта текущих фильтров)."""
        qs = FilmStock.objects.filter(user=request.user)

        def values(field):
            return list(
                qs.exclude(**{field: ''})
                .values_list(field, flat=True)
                .distinct()
                .order_by(field)
            )

        isos = sorted(
            {
                int(value)
                for value in qs.values_list('iso', flat=True)
                if value is not None
            }
        )

        return Response({
            'formats': values('format'),
            'film_types': values('film_type'),
            'color_types': values('color_type'),
            'isos': [str(value) for value in isos],
        })

    @action(detail=False, methods=['get'])
    def dashboard_stats(self, request):
        qs = self.get_queryset()
        return Response(
            build_films_dashboard(
                request.user,
                qs,
                is_filtered=has_active_filters(request),
            )
        )

    @action(detail=True, methods=['post'])
    def use_one(self, request, pk=None):
        logger.info(f"Using one film id={pk} | user={request.user.username}")
        try:
            film = self.get_object()
            # Снимок полей до удаления: последняя катушка удаляет строку запаса,
            # а черновику и уведомлению нужны её значения.
            film_name = film.name
            film_format = film.format or ''
            film_frames = film.frames
            film_id = film.pk
            if film.quantity > 1:
                film.quantity -= 1
                film.save()
            else:
                film.delete()

            # Черновик карточки каталога: катушка списана, а скан ещё не
            # оформлен. Пользователь может отказаться (подарил плёнку, списал
            # по ошибке) — тогда черновик не создаём.
            # Формат и кадры берём из запаса: они известны уже сейчас, и в
            # карточке их не придётся вспоминать (кадры правятся потом — снято
            # могло быть меньше номинала).
            draft_id = None
            if _as_bool(request.data.get('create_draft'), default=True):
                try:
                    from scans.models import ScanDraft

                    draft = ScanDraft.objects.create(
                        user=request.user,
                        scan_date=timezone.localdate(),
                        film=film_name,
                        film_format=film_format,
                        frames=film_frames,
                    )
                    draft_id = draft.id
                    logger.info(
                        f"Scan draft created from film write-off | "
                        f"draft={draft_id} | film_format={film_format} | "
                        f"frames={film_frames} | user={request.user.username}"
                    )
                except Exception as e:
                    logger.error(
                        f"Failed to create scan draft for film id={film_id}: {e}",
                        exc_info=True,
                    )

            try:
                from notifications.tasks import notify_film_spent_task

                if film.pk:
                    notify_film_spent_task.delay(request.user.id, film_id, 1)
                else:
                    # Строки запаса больше нет — уведомление о списании
                    # относится к несуществующей плёнке, поэтому не шлём.
                    logger.info(
                        f"Last roll removed, spent notification skipped | "
                        f"film_id={film_id} | user={request.user.username}"
                    )
            except Exception as e:
                logger.error(f"Failed to send film-spent notification: {e}")

            return Response(
                {
                    'status': 'quantity decreased'
                    if film.pk
                    else 'last item removed',
                    'scan_draft': draft_id,
                },
                status=status.HTTP_200_OK,
            )
        except Exception as e:
            logger.error(f"Failed to use film id={pk}: {e}", exc_info=True)
            return Response(
                {'error': _('Ошибка при списании пленки')},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    @action(detail=False, methods=['get'])
    def export_xlsx(self, request):
        user_info = f"user={request.user.username}"
        qs = self.get_queryset()
        log_export_start('films', qs.count())
        try:
            workbook = build_films_workbook(request.user, queryset=qs)
            response = create_xlsx_response('photochem_films.xlsx')
            save_workbook_to_response(workbook, response)
            log_export_success('films', qs.count())
            return response
        except Exception as e:
            log_export_error('films', e)
            return Response(
                {'error': _('Ошибка экспорта: %(error)s') % {'error': e}},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    @action(detail=False, methods=['get'])
    def import_template(self, request):
        try:
            workbook = build_films_template_workbook(
                currency=getattr(
                    getattr(request.user, 'profile', None),
                    'currency',
                    DEFAULT_CURRENCY,
                )
            )
            response = create_xlsx_response('photochem_films_template.xlsx')
            save_workbook_to_response(workbook, response)
            logger.info(f"Downloaded films import template | user={request.user.username}")
            return response
        except Exception as e:
            logger.error(f"Failed to build films template: {e}", exc_info=True)
            return Response(
                {'error': _('Ошибка генерации шаблона: %(error)s') % {'error': e}},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    @action(detail=False, methods=['post'], url_path='import_excel')
    def import_excel(self, request):
        from .import_service import import_films

        rows = request.data.get('items')
        if not isinstance(rows, list):
            return Response(
                {'error': _('Поле "items" должно быть массивом')},
                status=status.HTTP_400_BAD_REQUEST,
            )

        mode = request.data.get('mode', 'append')
        dry_run = bool(request.data.get('dry_run', False))

        try:
            result = import_films(request.user, rows, mode=mode, dry_run=dry_run)
        except ValueError as e:
            return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)

        logger.info(
            f"Films import | user={request.user.username}, mode={mode}, "
            f"dry_run={dry_run}, created={result['created']}, "
            f"skipped={result['skipped']}, errors={len(result['errors'])}"
        )
        return Response(result)


class ChemicalTypeViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = ChemicalType.objects.all()
    serializer_class = ChemicalTypeSerializer
    permission_classes = [permissions.IsAuthenticated]


class ChemicalProductViewSet(viewsets.ModelViewSet):
    serializer_class = ChemicalProductSerializer
    permission_classes = [permissions.IsAuthenticated]
    pagination_class = MaterialsPagination

    def get_queryset(self):
        qs = ChemicalProduct.objects.filter(user=self.request.user)
        params = self.request.query_params

        search = params.get('search', '').strip()
        if search:
            qs = qs.filter(
                Q(name__icontains=search) | Q(brand__icontains=search)
            )

        type_values = multi_param(params, 'chemical_type')
        type_ids = [int(value) for value in type_values if value.isdigit()]
        if type_ids:
            qs = qs.filter(chemical_type_id__in=type_ids)

        states = multi_param(params, 'state')
        if states:
            qs = qs.filter(state__in=states)

        accounting_types = multi_param(params, 'accounting_type')
        if accounting_types:
            qs = qs.filter(accounting_type__in=accounting_types)

        working_values = {
            value.lower()
            for value in multi_param(params, 'is_working_solution')
        }
        working_booleans = set()
        if working_values & {'true', '1'}:
            working_booleans.add(True)
        if working_values & {'false', '0'}:
            working_booleans.add(False)
        if working_booleans:
            qs = qs.filter(is_working_solution__in=working_booleans)

        expiry_statuses = multi_param(params, 'expiry_status')
        if expiry_statuses:
            today = timezone.localdate()
            expiry_query = Q()
            matched = False
            for expiry_status in expiry_statuses:
                if expiry_status == 'expired':
                    expiry_query |= Q(expiry_date__lt=today)
                    matched = True
                elif expiry_status == 'expiring_soon':
                    expiry_query |= Q(
                        expiry_date__gte=today,
                        expiry_date__lte=today + timedelta(days=30),
                    )
                    matched = True
                elif expiry_status == 'not_expired':
                    expiry_query |= (
                        Q(expiry_date__isnull=True)
                        | Q(expiry_date__gte=today)
                    )
                    matched = True
            if matched:
                qs = qs.filter(expiry_query)

        return qs

    def perform_create(self, serializer):
        logger.info(f"Creating chemical | user={self.request.user.username}")
        serializer.save(user=self.request.user)

    def perform_update(self, serializer):
        logger.info(f"Updating chemical id={self.get_object().id} | user={self.request.user.username}")
        serializer.save()

    def perform_destroy(self, instance):
        logger.warning(f"Deleting chemical id={instance.id} | user={self.request.user.username}")
        instance.delete()

    @action(detail=True, methods=['post'])
    def use_chemical(self, request, pk=None):
        """Использование химиката — без изменений, перенесено как есть."""
        user_info = f"user={request.user.username}"
        try:
            chemical = self.get_object()
            amount_used = request.data.get('amount_used')
            process_type = request.data.get('process_type', '')
            film_used_id = request.data.get('film_used')
            notes = request.data.get('notes', '')

            if not chemical.can_be_used:
                return Response(
                    {'error': _('Химикат нельзя использовать (израсходован или недоступен)')},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if chemical.is_expired:
                return Response(
                    {'error': _('Срок годности химиката истек')},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if chemical.accounting_type == 'volume':
                if not amount_used:
                    return Response(
                        {'error': _('Не указано количество использованного химиката')},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                try:
                    amount_used = Decimal(str(amount_used))
                    if amount_used <= Decimal('0'):
                        return Response(
                            {'error': _('Количество должно быть положительным числом')},
                            status=status.HTTP_400_BAD_REQUEST,
                        )
                except (ValueError, TypeError):
                    return Response(
                        {'error': _('Некорректное количество')},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                if chemical.quantity < amount_used:
                    return Response(
                        {'error': _('Недостаточно химиката. Доступно: %(quantity)s %(unit)s') % {
                            'quantity': chemical.quantity,
                            'unit': chemical.get_unit_display(),
                        }},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                chemical.quantity -= amount_used
                usage_amount = amount_used
                unit = chemical.unit
            else:  # resource
                chemical.current_uses += 1
                usage_amount = Decimal('1')
                unit = _('использований')
                if chemical.quantity > Decimal('0.1'):
                    chemical.quantity -= Decimal('0.01')

            chemical.save()

            try:
                from notifications.tasks import notify_chemical_spent_task
                notify_chemical_spent_task.delay(
                    request.user.id, chemical.id, float(usage_amount), unit
                )
            except Exception as e:
                logger.error(f"Failed to send chemical-spent notification: {e}")

            usage_data = {
                'chemical': chemical.id,
                'amount_used': usage_amount,
                'unit': chemical.unit,
                'process_type': process_type,
                'notes': notes,
            }
            if film_used_id:
                usage_data['film_used'] = film_used_id

            usage_serializer = ChemicalUsageCreateSerializer(
                data=usage_data, context={'request': request}
            )
            if usage_serializer.is_valid():
                usage_record = usage_serializer.save()

                response_data = {
                    'status': 'chemical used',
                    'accounting_type': chemical.accounting_type,
                    'usage_record': ChemicalUsageSerializer(usage_record).data,
                }
                if chemical.accounting_type == 'volume':
                    response_data.update({
                        'remaining_quantity': float(chemical.quantity),
                        'remaining_percentage': float(chemical.remaining_percentage),
                    })
                else:
                    response_data.update({
                        'current_uses': chemical.current_uses,
                        'remaining_uses': chemical.remaining_uses,
                        'remaining_percentage': float(chemical.remaining_percentage),
                    })
                response_data['is_low_stock'] = chemical.is_low_stock
                return Response(response_data, status=status.HTTP_200_OK)
            else:
                return Response(
                    {'error': _('Ошибка создания записи об использовании'),
                     'details': usage_serializer.errors},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        except Exception as e:
            logger.error(f"Failed to use chemical id={pk}: {e}", exc_info=True)
            return Response(
                {'error': _('Ошибка при использовании химиката')},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    @action(detail=False, methods=['get'])
    def dashboard_stats(self, request):
        qs = self.get_queryset()
        return Response(
            build_chemicals_dashboard(
                request.user,
                qs,
                is_filtered=has_active_filters(request),
            )
        )

    @action(detail=False, methods=['get'])
    def export_xlsx(self, request):
        qs = self.get_queryset()
        log_export_start('chemicals', qs.count())
        try:
            workbook = build_chemicals_workbook(request.user, queryset=qs)
            response = create_xlsx_response('photochem_chemicals.xlsx')
            save_workbook_to_response(workbook, response)
            log_export_success('chemicals', qs.count())
            return response
        except Exception as e:
            log_export_error('chemicals', e)
            return Response(
                {'error': _('Ошибка экспорта: %(error)s') % {'error': e}},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    @action(detail=False, methods=['get'])
    def import_template(self, request):
        try:
            workbook = build_chemicals_template_workbook(
                currency=getattr(
                    getattr(request.user, 'profile', None),
                    'currency',
                    DEFAULT_CURRENCY,
                )
            )
            response = create_xlsx_response('photochem_chemicals_template.xlsx')
            save_workbook_to_response(workbook, response)
            logger.info(f"Downloaded chemicals import template | user={request.user.username}")
            return response
        except Exception as e:
            logger.error(f"Failed to build chemicals template: {e}", exc_info=True)
            return Response(
                {'error': _('Ошибка генерации шаблона: %(error)s') % {'error': e}},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    @action(detail=False, methods=['post'], url_path='import_excel')
    def import_excel(self, request):
        from .import_service import import_chemicals

        rows = request.data.get('items')
        if not isinstance(rows, list):
            return Response(
                {'error': _('Поле "items" должно быть массивом')},
                status=status.HTTP_400_BAD_REQUEST,
            )

        mode = request.data.get('mode', 'append')
        dry_run = bool(request.data.get('dry_run', False))

        try:
            result = import_chemicals(request.user, rows, mode=mode, dry_run=dry_run)
        except ValueError as e:
            return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)

        logger.info(
            f"Chemicals import | user={request.user.username}, mode={mode}, "
            f"dry_run={dry_run}, created={result['created']}, "
            f"skipped={result['skipped']}, errors={len(result['errors'])}"
        )
        return Response(result)


class ChemicalUsageViewSet(viewsets.ModelViewSet):
    serializer_class = ChemicalUsageSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return ChemicalUsage.objects.filter(user=self.request.user)

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)

    @action(detail=False, methods=['get'])
    def usage_stats(self, request):
        try:
            thirty_days_ago = timezone.now() - timezone.timedelta(days=30)
            recent_usage = self.get_queryset().filter(
                usage_date__gte=thirty_days_ago
            ).values('chemical__name').annotate(
                total_used=Sum('amount_used')
            ).order_by('-total_used')

            top_chemicals = self.get_queryset().values(
                'chemical__name',
                'chemical__chemical_type__name',
            ).annotate(
                total_used=Sum('amount_used')
            ).order_by('-total_used')[:10]

            return Response({
                'recent_usage': list(recent_usage),
                'top_chemicals': list(top_chemicals),
            })
        except Exception as e:
            logger.error(f"Failed to build usage statistics: {e}", exc_info=True)
            return Response(
                {'error': _('Ошибка при получении статистики использования')},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )