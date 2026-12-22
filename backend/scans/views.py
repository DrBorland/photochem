# backend\scans\views.py
from datetime import date

from rest_framework import generics, permissions
from .models import Scan, ScanDraft
from .serializers import ScanDraftSerializer, ScanSerializer
from .filters import apply_scan_filters, describe_filters
from photochem_backend.core.pagination import PerPagePagination
from rest_framework.views import APIView
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
import qrcode
from io import BytesIO
import time
from django.http import HttpResponse, StreamingHttpResponse
import json
from django.db.models import Q, F, Value, CharField, IntegerField, DateField
from django.db.models.functions import TruncDate
from django.utils.formats import date_format
from django.utils.translation import gettext as _
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response
from rest_framework import status
import os
import re
from photochem_backend.core.logger import get_logger
from photochem_backend.core.time_utils import format_duration
from photochem_backend.core.dilution_utils import format_dilution
from photochem_backend.core.photo_formats import FORMAT_CHOICES
from photochem_backend.core.xlsx_export import (
    create_xlsx_response,
    save_workbook_to_response,
    log_export_start,
    log_export_success,
    log_export_error,
)
from .xlsx_service import build_scans_workbook, build_scans_template_workbook

logger = get_logger(__name__)

# Поля, общие для Scan и ScanDraft: из них собираются строки каталога.
CATALOG_FIELDS = (
    'id',
    'scan_date',
    'location',
    'camera',
    'lenses',
    'film',
    'film_format',
    'frames',
    'ei',
    'development_type',
    'developer',
    'dilution',
    'development_time',
    'lab_name',
    'comments',
    'link',
    'created_at',
    'updated_at',
)

# Дата-заглушка для сортировки сканов: порядок сканов задаёт catalog_number,
# а черновики — дата создания и id.
SORT_EPOCH = date(1970, 1, 1)


def _catalog_union(scans, drafts):
    """Смешанная выборка каталога: черновики сверху, затем сканы.

    Обе таблицы после миграции имеют одинаковые поля, поэтому строки можно
    объединить через UNION и листать одной пагинацией. ``kind`` отличает
    черновик от записи, ``sort_kind``/``sort_date``/``sort_id`` задают порядок:
    сначала черновики (новые выше), затем сканы по убыванию номера листа.
    """
    scan_rows = scans.order_by().annotate(
        kind=Value('scan', output_field=CharField()),
        sort_kind=Value(1, output_field=IntegerField()),
        sort_date=Value(SORT_EPOCH, output_field=DateField()),
        sort_id=F('catalog_number'),
    ).values(
        *CATALOG_FIELDS,
        'catalog_number',
        'kind',
        'sort_kind',
        'sort_date',
        'sort_id',
    )
    draft_rows = drafts.order_by().annotate(
        kind=Value('draft', output_field=CharField()),
        catalog_number=Value(None, output_field=IntegerField()),
        sort_kind=Value(0, output_field=IntegerField()),
        sort_date=TruncDate('created_at'),
        sort_id=F('id'),
    ).values(
        *CATALOG_FIELDS,
        'catalog_number',
        'kind',
        'sort_kind',
        'sort_date',
        'sort_id',
    )
    return scan_rows.union(draft_rows, all=True).order_by(
        'sort_kind', '-sort_date', '-sort_id'
    )


def _renumbered_payload(instance):
    """Диапазон сдвинувшихся номеров: какие этикетки нужно перепечатать.

    None означает, что нумерация каталога не менялась.
    """
    if instance is None:
        return None
    rng = getattr(instance, 'renumbered', None)
    if not rng:
        return None
    return {'from': rng[0], 'to': rng[1]}


class ScanPagination(PerPagePagination):
    # Каталог сканов — самый объёмный список, поэтому значение 1000 работает
    # как «показать всё» наравне с ``per_page=all``.
    max_page_size = 1000

    def get_paginated_response(self, data):
        if self.get_page_size(self.request) == self.max_page_size:
            return Response({
                'count': self.page.paginator.count,
                'next': None,
                'previous': None,
                'results': data
            })
        return super().get_paginated_response(data)


class ScanDraftListCreateView(generics.ListCreateAPIView):
    """Черновики сканов пользователя.

    Черновик появляется при списании катушки плёнки (``POST
    /api/films/{id}/use_one/``) или создаётся вручную. Оформление — обычное
    создание скана: каталог и нумерация черновики не видят.
    """

    serializer_class = ScanDraftSerializer
    permission_classes = [permissions.IsAuthenticated]
    pagination_class = None

    def get_queryset(self):
        queryset = ScanDraft.objects.filter(user=self.request.user)
        return apply_scan_filters(queryset, self.request.query_params)

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)
        logger.info(
            f"Scan draft created | user={self.request.user.username}"
        )


class ScanDraftRetrieveUpdateDestroyView(
    generics.RetrieveUpdateDestroyAPIView
):
    """Один черновик: чтение, правка (PATCH) и удаление."""

    serializer_class = ScanDraftSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return ScanDraft.objects.filter(user=self.request.user)

    def perform_destroy(self, instance):
        logger.info(
            f"Scan draft deleted | id={instance.id} | "
            f"user={self.request.user.username}"
        )
        instance.delete()


class ScanListCreateView(generics.ListCreateAPIView):
    """Каталог сканов: записи и черновики в одной выборке.

    Черновики для пользователя — те же записи, только без номера листа,
    поэтому список общий: фильтры, поиск и пагинация работают по обоим видам.
    В ответе у каждой строки есть ``kind`` (``scan``/``draft``); черновики
    идут первыми, записи — по убыванию номера листа.
    """

    serializer_class = ScanSerializer
    permission_classes = [permissions.IsAuthenticated]
    pagination_class = ScanPagination

    def get_queryset(self):
        # Используется только DRF-инфраструктурой для create; список собирается
        # в list() из объединённой выборки сканов и черновиков.
        return Scan.objects.filter(user=self.request.user)

    def list(self, request, *args, **kwargs):
        user_info = f"user={request.user.username}" if request.user.is_authenticated else "user=anonymous"
        logger.info(f"Fetching scan catalog | {user_info}")

        try:
            params = request.query_params
            scans = apply_scan_filters(
                Scan.objects.filter(user=request.user), params
            )
            drafts = apply_scan_filters(
                ScanDraft.objects.filter(user=request.user), params
            )
            scan_count = scans.count()
            draft_count = drafts.count()
            catalog = _catalog_union(scans, drafts)

            page = self.paginate_queryset(catalog)
            if page is not None:
                response = self.get_paginated_response(list(page))
                response.data['scan_count'] = scan_count
                response.data['draft_count'] = draft_count
            else:
                # per_page=all: контракт плоского списка сохраняем.
                response = Response(list(catalog))

            logger.debug(
                f"Returned catalog | scans={scan_count}, drafts={draft_count}, "
                f"filters={describe_filters(params)} | {user_info}"
            )
            return response
        except Exception as e:
            logger.error(f"Failed to fetch scan catalog: {str(e)} | {user_info}", exc_info=True)
            raise

    def create(self, request, *args, **kwargs):
        user_info = f"user={request.user.username}" if request.user.is_authenticated else "user=anonymous"
        logger.info(f"Creating new scan | {user_info}")

        try:
            response = super().create(request, *args, **kwargs)
            response.data['renumbered'] = _renumbered_payload(
                getattr(self, '_saved_scan', None)
            )
            logger.debug(f"Scan created | id={response.data.get('id')} | {user_info}")
            return response
        except Exception as e:
            logger.error(f"Failed to create scan: {str(e)} | {user_info}", exc_info=True)
            raise

    def perform_create(self, serializer):
        if 'id' in serializer.validated_data:
            serializer.validated_data.pop('id')
        self._saved_scan = serializer.save(user=self.request.user)


class ScanRetrieveUpdateDestroyView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = ScanSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return Scan.objects.filter(user=self.request.user)

    def retrieve(self, request, *args, **kwargs):
        user_info = f"user={request.user.username}" if request.user.is_authenticated else "user=anonymous"
        logger.info(f"Fetching scan | id={kwargs.get('pk')} | {user_info}")
        try:
            response = super().retrieve(request, *args, **kwargs)
            return response
        except Exception as e:
            logger.error(f"Failed to fetch scan: {str(e)} | id={kwargs.get('pk')} | {user_info}", exc_info=True)
            raise

    def update(self, request, *args, **kwargs):
        user_info = f"user={request.user.username}" if request.user.is_authenticated else "user=anonymous"
        logger.info(f"Updating scan | id={kwargs.get('pk')} | {user_info}")
        try:
            response = super().update(request, *args, **kwargs)
            response.data['renumbered'] = _renumbered_payload(
                getattr(self, '_saved_scan', None)
            )
            return response
        except Exception as e:
            logger.error(f"Failed to update scan: {str(e)} | id={kwargs.get('pk')} | {user_info}", exc_info=True)
            raise

    def perform_update(self, serializer):
        self._saved_scan = serializer.save()

    def destroy(self, request, *args, **kwargs):
        user_info = f"user={request.user.username}" if request.user.is_authenticated else "user=anonymous"
        logger.info(f"Deleting scan | id={kwargs.get('pk')} | {user_info}")
        try:
            instance = self.get_object()
            instance.delete()
            # 200 с диапазоном сдвинутых номеров вместо 204: клиенту нужно
            # знать, какие этикетки перепечатать.
            return Response(
                {'renumbered': _renumbered_payload(instance)},
                status=status.HTTP_200_OK,
            )
        except Exception as e:
            logger.error(f"Failed to delete scan: {str(e)} | id={kwargs.get('pk')} | {user_info}", exc_info=True)
            raise


class ScanExportLabelsSSEView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        user_info = f"user={request.user.username}" if request.user.is_authenticated else "user=anonymous"
        logger.info(f"Exporting labels via SSE | {user_info}")
        try:
            def event_stream():
                scans = Scan.objects.filter(user=request.user)
                total = scans.count()
                yield "event: start\ndata: {}\n\n"
                for i in range(101):
                    progress = min(i, 100)
                    yield f"data: {json.dumps({'progress': progress})}\n\n"
                    time.sleep(0.05)
                yield "event: end\ndata: {}\n\n"

            response = StreamingHttpResponse(event_stream(), content_type='text/event-stream')
            response['Cache-Control'] = 'no-cache'
            return response
        except Exception as e:
            logger.error(f"Failed to export labels via SSE: {str(e)} | {user_info}", exc_info=True)
            raise


class ScanExportLabelsFileView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @staticmethod
    def _number_param(value):
        """Разбирает ?from=/?to= (номера листов); None — параметр не задан."""
        if value in (None, ''):
            return None
        number = int(value)
        if number < 1:
            raise ValueError(value)
        return number

    def get(self, request):
        user_info = f"user={request.user.username}" if request.user.is_authenticated else "user=anonymous"
        try:
            number_from = self._number_param(request.query_params.get('from'))
            number_to = self._number_param(request.query_params.get('to'))
        except (TypeError, ValueError):
            return Response(
                {'error': _('Параметры from/to должны быть положительными целыми числами')},
                status=status.HTTP_400_BAD_REQUEST,
            )

        logger.info(
            f"Exporting labels to PDF | from={number_from}, to={number_to} | {user_info}"
        )
        try:
            scans = Scan.objects.filter(user=self.request.user)
            if number_from is not None or number_to is not None:
                # Перепечатка сдвинутых номеров важнее текущего фильтра.
                if number_from is not None:
                    scans = scans.filter(catalog_number__gte=number_from)
                if number_to is not None:
                    scans = scans.filter(catalog_number__lte=number_to)
            else:
                scans = apply_scan_filters(scans, request.query_params)
            scans = scans.order_by('catalog_number')
            output = self.generate_labels_pdf(scans)
            response = HttpResponse(output.getvalue(), content_type='application/pdf')
            response['Content-Disposition'] = 'attachment; filename="film_labels.pdf"'
            return response
        except Exception as e:
            logger.error(f"Failed to export labels to PDF: {str(e)} | {user_info}", exc_info=True)
            raise

    def register_custom_fonts(self):
        try:
            current_dir = os.path.dirname(os.path.abspath(__file__))
            fonts_dir = os.path.normpath(os.path.join(current_dir, '..', 'fonts'))
            if not os.path.exists(fonts_dir):
                return "Helvetica"
            font_files = {
                'TaylorSans-Regular': 'TaylorSans-Regular.ttf',
                'TaylorSans-Bold': 'TaylorSans-Bold.ttf',
                'TaylorSans-ExtraBold': 'TaylorSans-ExtraBold.ttf',
                'TaylorSans-Light': 'TaylorSans-Light.ttf',
                'TaylorSans-SemiBold': 'TaylorSans-SemiBold.ttf',
                'TaylorSans-Thin': 'TaylorSans-Thin.ttf',
            }
            registered = []
            for font_name, font_file in font_files.items():
                font_path = os.path.join(fonts_dir, font_file)
                if os.path.exists(font_path):
                    try:
                        pdfmetrics.registerFont(TTFont(font_name, font_path))
                        registered.append(font_name)
                    except Exception:
                        pass
            if 'TaylorSans-Regular' in registered:
                return "TaylorSans-Regular"
            return registered[0] if registered else "Helvetica"
        except Exception:
            return "Helvetica"

    def generate_labels_pdf(self, scans):
        main_font = self.register_custom_fonts()
        buffer = BytesIO()
        pdf = canvas.Canvas(buffer, pagesize=landscape(A4))
        width, height = landscape(A4)
        margin_left = 10 * mm
        margin_top = 10 * mm
        margin_bottom = 10 * mm
        section_widths_mm = [22, 75, 25, 57, 32, 10, 16]
        section_widths = [w * mm for w in section_widths_mm]
        label_height = 16 * mm
        total_width = sum(section_widths)
        current_y = height - margin_top
        for scan_index, scan in enumerate(scans):
            if current_y < margin_bottom + label_height:
                pdf.showPage()
                current_y = height - margin_top
            start_x = margin_left
            pdf.setLineWidth(0.3)
            pdf.setDash(2, 2)
            pdf.line(start_x, current_y, start_x, current_y - label_height)
            pdf.line(start_x + total_width, current_y, start_x + total_width, current_y - label_height)
            pdf.line(start_x, current_y, start_x + total_width, current_y)
            pdf.line(start_x, current_y - label_height, start_x + total_width, current_y - label_height)
            pdf.setDash()
            current_x = start_x
            for section_index, section_width in enumerate(section_widths):
                self._fill_section_content(pdf, scan, section_index, current_x, current_y,
                                            section_width, label_height, main_font)
                current_x += section_width
            current_y -= label_height
        pdf.save()
        buffer.seek(0)
        return buffer

    def _fill_section_content(self, pdf, scan, section_index, x, y, width, height, main_font):
        top_padding = 2 * mm
        bottom_padding = 2 * mm
        available_height = height - top_padding - bottom_padding

        def split_text(text, max_chars):
            if len(text) <= max_chars:
                return [text]
            words = text.split()
            lines = []
            current_line = ""
            for word in words:
                test_line = current_line + " " + word if current_line else word
                if len(test_line) <= max_chars:
                    current_line = test_line
                else:
                    if current_line:
                        lines.append(current_line)
                    current_line = word
                    if len(current_line) > max_chars:
                        lines.append(current_line[:max_chars-3] + "...")
                        current_line = ""
            if current_line:
                lines.append(current_line)
            return lines

        def draw_centered_text(lines, font_name, font_size, line_height=None):
            if line_height is None:
                line_height = font_size + 2
            pdf.setFont(font_name, font_size)
            total_text_height = (len(lines) - 1) * line_height + font_size
            start_y = y - top_padding - (available_height - total_text_height) / 2
            for i, line in enumerate(lines):
                text_width = pdf.stringWidth(line, font_name, font_size)
                current_y = start_y - i * line_height - font_size * 0.7
                pdf.drawString(x + (width - text_width) / 2, current_y, line)

        def draw_left_aligned_text(lines, font_name, font_size, line_height=None):
            if line_height is None:
                line_height = font_size + 2
            pdf.setFont(font_name, font_size)
            total_text_height = (len(lines) - 1) * line_height + font_size
            start_y = y - top_padding - (available_height - total_text_height) / 2
            for i, line in enumerate(lines):
                current_y = start_y - i * line_height - font_size * 0.7
                pdf.drawString(x + 2, current_y, line)

        if section_index == 0:
            date_text = f"{scan.scan_date.day:02d} {date_format(scan.scan_date, 'M')} {scan.scan_date.year}"
            font_name = 'TaylorSans-Bold' if 'TaylorSans-Bold' in pdfmetrics.getRegisteredFontNames() else main_font
            draw_centered_text([date_text], font_name, 9)
        elif section_index == 1:
            info_lines = []
            if scan.location:
                for line in split_text(scan.location, 40)[:1]:
                    if line.strip():
                        info_lines.append(line)
            if scan.development_type == 'home':
                dev_info = ""
                if scan.developer:
                    dev_info += scan.developer
                    if scan.dilution:
                        dev_info += f" {format_dilution(scan.dilution, scan.dilution)}"
                if scan.development_time:
                    dev_info += f" {format_duration(scan.development_time, scan.development_time)}"
                if dev_info:
                    for line in split_text(dev_info, 40)[:1]:
                        if line.strip():
                            info_lines.append(line)
            else:
                if scan.lab_name:
                    for line in split_text(scan.lab_name, 40)[:1]:
                        if line.strip():
                            info_lines.append(line)
            if scan.comments and len(info_lines) < 3:
                for line in split_text(scan.comments, 40)[:3 - len(info_lines)]:
                    if line.strip():
                        info_lines.append(line)
            info_lines = info_lines[:3]
            if info_lines:
                draw_left_aligned_text(info_lines, main_font, 7, 9)
            else:
                draw_centered_text(["-"], main_font, 7)
        elif section_index == 2:
            draw_centered_text(split_text(scan.camera or "-", 15), main_font, 7, 9)
        elif section_index == 3:
            if scan.lenses:
                lenses_list = [l.strip() for l in scan.lenses.split(',') if l.strip()]
                draw_centered_text(lenses_list[:3], main_font, 6, 8)
            else:
                draw_centered_text(["-"], main_font, 7)
        elif section_index == 4:
            draw_centered_text(split_text(scan.film or "-", 18), main_font, 8, 10)
        elif section_index == 5:
            font_name = 'TaylorSans-Bold' if 'TaylorSans-Bold' in pdfmetrics.getRegisteredFontNames() else main_font
            draw_centered_text([str(scan.catalog_number)], font_name, 11)
        elif section_index == 6:
            if scan.link:
                try:
                    qr = qrcode.QRCode(version=1, error_correction=qrcode.constants.ERROR_CORRECT_L, box_size=3, border=1)
                    qr.add_data(scan.link)
                    qr.make(fit=True)
                    qr_img = qr.make_image(fill_color="black", back_color="white")
                    import tempfile
                    with tempfile.NamedTemporaryFile(delete=False, suffix='.png') as tmp_file:
                        qr_img.save(tmp_file, format='PNG')
                        tmp_file_path = tmp_file.name
                    qr_size = min(width - 1, height - 1)
                    qr_y = y - height/2 - qr_size/2
                    pdf.drawImage(tmp_file_path, x + (width - qr_size) / 2, qr_y, width=qr_size, height=qr_size)
                    os.unlink(tmp_file_path)
                except Exception as e:
                    logger.warning(f"Failed to generate QR code: {str(e)}")
                    draw_centered_text(["QR"], main_font, 6)
            else:
                draw_centered_text(["-"], main_font, 7)


# === НОВЫЕ: Excel export / template / import ===

class ScanExportXlsxView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        qs = Scan.objects.filter(user=request.user)
        log_export_start('scans', qs.count())
        try:
            workbook = build_scans_workbook(request.user)
            response = create_xlsx_response('photochem_scans.xlsx')
            save_workbook_to_response(workbook, response)
            log_export_success('scans', qs.count())
            return response
        except Exception as e:
            log_export_error('scans', e)
            return Response(
                {'error': _('Ошибка экспорта: %(error)s') % {'error': e}},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


class ScanImportTemplateView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        try:
            workbook = build_scans_template_workbook()
            response = create_xlsx_response('photochem_scans_template.xlsx')
            save_workbook_to_response(workbook, response)
            logger.info(f"Downloaded scans import template | user={request.user.username}")
            return response
        except Exception as e:
            logger.error(f"Failed to build scans template: {e}", exc_info=True)
            return Response(
                {'error': _('Ошибка генерации шаблона: %(error)s') % {'error': e}},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


class ScanImportXlsxView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        from .import_service import import_scans

        rows = request.data.get('items')
        if not isinstance(rows, list):
            return Response(
                {'error': _('Поле "items" должно быть массивом')},
                status=status.HTTP_400_BAD_REQUEST,
            )

        mode = request.data.get('mode', 'append')
        dry_run = bool(request.data.get('dry_run', False))

        try:
            result = import_scans(request.user, rows, mode=mode, dry_run=dry_run)
        except ValueError as e:
            return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)

        logger.info(
            f"Scans import | user={request.user.username}, mode={mode}, "
            f"dry_run={dry_run}, created={result['created']}, "
            f"errors={len(result['errors'])}, deleted={result['deleted']}"
        )
        return Response(result)


class ScanRenameValueView(APIView):
    """Массовая замена названия техники в каталоге сканов.

    Используется, когда пользователь переименовал карточку в справочнике и
    хочет, чтобы история съёмок осталась привязанной к тому же названию.
    ``dry_run`` возвращает только количество совпадений.
    """

    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        from .rename_service import rename_scan_value

        field = request.data.get('field')
        old_name = request.data.get('from')
        new_name = request.data.get('to')
        dry_run = bool(request.data.get('dry_run', False))

        try:
            result = rename_scan_value(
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

        logger.info(
            f"Rename scan values | user={request.user.username}, "
            f"field={field}, matched={result['matched']}, "
            f"updated={result['updated']}, dry_run={dry_run}"
        )
        return Response(result)


# === Справочники ===

@api_view(['GET'])
@permission_classes([permissions.IsAuthenticated])
def get_scan_filter_options(request):
    """Значения фильтров каталога: сканы и черновики вместе.

    Возвращаем только то, что реально встречается у пользователя. Черновик —
    такая же запись для фильтрации, поэтому его значения тоже попадают в
    списки. ``catalog_count`` — сколько у пользователя записей с номерами
    (для кнопки экспорта всего каталога, независимо от фильтров).
    """
    scans = Scan.objects.filter(user=request.user)
    drafts = ScanDraft.objects.filter(user=request.user)

    def distinct_values(field):
        values = set()
        for queryset in (scans, drafts):
            values.update(
                queryset.exclude(**{f'{field}__isnull': True})
                .exclude(**{field: ''})
                .values_list(field, flat=True)
                .distinct()
            )
        return values

    lens_names = set()
    for queryset in (scans, drafts):
        for raw in (
            queryset.exclude(lenses__isnull=True)
            .exclude(lenses='')
            .values_list('lenses', flat=True)
        ):
            lens_names.update(
                part.strip() for part in str(raw).split(',') if part.strip()
            )

    format_values = distinct_values('film_format')
    format_order = [code for code, _ in FORMAT_CHOICES]
    ordered_formats = sorted(
        format_values,
        key=lambda value: (
            format_order.index(value)
            if value in format_order
            else len(format_order)
        ),
    )

    ei_values = set()
    for queryset in (scans, drafts):
        ei_values.update(
            queryset.exclude(ei__isnull=True)
            .values_list('ei', flat=True)
            .distinct()
        )

    has_unset_format = any(
        queryset.filter(Q(film_format='') | Q(film_format__isnull=True)).exists()
        for queryset in (scans, drafts)
    )
    has_unset_ei = any(
        queryset.filter(ei__isnull=True).exists()
        for queryset in (scans, drafts)
    )

    return Response({
        'films': sorted(distinct_values('film'), key=str.casefold),
        'cameras': sorted(distinct_values('camera'), key=str.casefold),
        'lenses': sorted(lens_names, key=str.casefold),
        'film_formats': ordered_formats,
        'ei_values': sorted(ei_values),
        'has_unset_format': has_unset_format,
        'has_unset_ei': has_unset_ei,
        'catalog_count': scans.count(),
    })


@api_view(['GET'])
@permission_classes([permissions.IsAuthenticated])
def get_user_films(request):
    user_info = f"user={request.user.username}" if request.user.is_authenticated else "user=anonymous"
    logger.info(f"Fetching user films | {user_info}")
    try:
        films = Scan.objects.filter(user=request.user).values_list('film', flat=True).distinct().order_by('film')
        return Response(films)
    except Exception as e:
        logger.error(f"Failed to fetch user films: {str(e)} | {user_info}", exc_info=True)
        raise


def _merged_suggestion_names(history_names, card_names):
    """Подсказки для формы скана: история + справочник техники.

    Ответ остаётся массивом строк (контракт фронтенда не меняется), но
    дополняется названиями из карточек ``knowledge``, чтобы техника, добавленная
    вручную (или «хотелка»), появлялась в автодополнении до первого скана.
    Написание берётся из карточки: она обрабатывается последней.
    """
    from knowledge.models import normalize_knowledge_name

    merged = {}
    for name in list(history_names) + list(card_names):
        if not name:
            continue
        merged[normalize_knowledge_name(name)] = name
    return sorted(merged.values(), key=str.casefold)


@api_view(['GET'])
@permission_classes([permissions.IsAuthenticated])
def get_user_cameras(request):
    user_info = f"user={request.user.username}" if request.user.is_authenticated else "user=anonymous"
    logger.info(f"Fetching user cameras | {user_info}")
    try:
        from knowledge.models import Camera

        history = (
            Scan.objects.filter(user=request.user)
            .exclude(camera__isnull=True)
            .exclude(camera='')
            .values_list('camera', flat=True)
        )
        cards = Camera.objects.filter(user=request.user).values_list(
            'name', flat=True
        )
        return Response(_merged_suggestion_names(history, cards))
    except Exception as e:
        logger.error(f"Failed to fetch user cameras: {str(e)} | {user_info}", exc_info=True)
        raise


@api_view(['GET'])
@permission_classes([permissions.IsAuthenticated])
def get_user_lenses(request):
    user_info = f"user={request.user.username}" if request.user.is_authenticated else "user=anonymous"
    logger.info(f"Fetching user lenses | {user_info}")
    try:
        from knowledge.models import Lens

        history = set()
        for value in Scan.objects.filter(user=request.user).values_list(
            'lenses', flat=True
        ):
            for lens in (value or '').split(','):
                lens = lens.strip()
                if lens:
                    history.add(lens)

        cards = Lens.objects.filter(user=request.user).values_list(
            'name', flat=True
        )
        return Response(_merged_suggestion_names(history, cards))
    except Exception as e:
        logger.error(f"Failed to fetch user lenses: {str(e)} | {user_info}", exc_info=True)
        raise