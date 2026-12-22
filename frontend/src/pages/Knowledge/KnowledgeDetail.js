// frontend/src/pages/Knowledge/KnowledgeDetail.js
import { Link, useLocation, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  BiArrowBack,
  BiBuilding,
  BiCamera,
  BiEdit,
  BiFilm,
  BiSolidFlask,
} from "react-icons/bi";

import api from "../../api/api";
import { KNOWLEDGE_API } from "../../constants";
import { queryKeys } from "../../queryClient";
import { useAuth } from "../../hooks/useAuth";
import { useLanguage } from "../../hooks/useLanguage";
import { usePageTitle } from "../../hooks/usePageTitle";
import Loader from "../../components/Loader";
import DataUnavailable from "../../components/DataUnavailable";
import MarkdownNote from "../../components/MarkdownNote";
import { formatCurrency } from "../../utils/currency";
import { formatFilmFormat, formatFilmFormatFull } from "../../utils/filmDetail";
import {
  knowledgeEditLink,
  knowledgeSectionPath,
  normalizeKnowledgeKey,
} from "../../utils/knowledgeLinks";

const KINDS = {
  camera: { plural: "cameras", Icon: BiCamera },
  lens: { plural: "lenses", Icon: BiCamera },
  developer: { plural: "developers", Icon: BiSolidFlask },
  film: { plural: "films", Icon: BiFilm },
  lab: { plural: "labs", Icon: BiBuilding },
};

const STATUS_CLASS = {
  in_use: "badge-soft-success",
  borrowed: "badge-soft-info",
  wishlist: "badge-soft-warning",
  sold: "badge-soft",
  broken: "badge-soft-danger",
};

const FILM_COLOR_LABEL = {
  bw: "knowledge.form.colorBw",
  color: "knowledge.form.colorColor",
};

const FILM_TYPE_LABEL = {
  negative: "knowledge.form.filmTypeNegative",
  reversal: "knowledge.form.filmTypeReversal",
  slide: "knowledge.form.filmTypeSlide",
};

const LENS_TYPE_LABEL = {
  prime: "knowledge.form.lensTypePrime",
  zoom: "knowledge.form.lensTypeZoom",
};

const formatDate = (value, locale) => {
  if (!value) return "—";
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
};

const Field = ({ label, children }) => (
  <div className="col-12 col-md-6">
    <div className="text-muted small">{label}</div>
    <div className="fw-semibold">{children ?? "—"}</div>
  </div>
);

const Section = ({ title, children }) => (
  <div className="card mb-4">
    <div className="card-header">
      <h5 className="mb-0">{title}</h5>
    </div>
    <div className="card-body">{children}</div>
  </div>
);

const KnowledgeDetail = ({ kind = "camera" }) => {
  const { t } = useTranslation();
  const { currency } = useAuth();
  const { locale } = useLanguage();
  const { id } = useParams();
  const location = useLocation();
  usePageTitle("knowledge.title");

  const config = KINDS[kind] || KINDS.camera;
  const basePath = knowledgeSectionPath(kind);
  const { Icon } = config;
  const listSearch = location.state?.listSearch || "";
  const stateFrom = location.state?.from;
  // Переход из каталога, рецепта или запасов передаёт исходный адрес в state.
  // При прямом открытии карточки возвращаемся в список раздела.
  const from =
    typeof stateFrom === "string" &&
    stateFrom.startsWith("/") &&
    !stateFrom.startsWith("//")
      ? stateFrom
      : "";
  const backTo = from || (listSearch ? `${basePath}?${listSearch}` : basePath);

  const cardQuery = useQuery({
    queryKey: [...queryKeys.knowledge, "detail", kind, id],
    retry: false,
    queryFn: async ({ signal }) => {
      const { data } = await api.get(
        `${KNOWLEDGE_API}${config.plural}/${id}/`,
        { signal }
      );
      return data;
    },
  });

  const overviewQuery = useQuery({
    queryKey: [...queryKeys.knowledge, "overview", kind],
    retry: false,
    queryFn: async ({ signal }) => {
      const { data } = await api.get(
        `${KNOWLEDGE_API}overview/?kind=${kind}`,
        { signal }
      );
      return data;
    },
  });

  if (cardQuery.isLoading) return <Loader />;

  if (cardQuery.isError || !cardQuery.data) {
    return (
      <div className="container mt-4">
        <DataUnavailable
          title={t("knowledge.messages.unavailableTitle")}
          message={t("knowledge.messages.unavailableMessage")}
          onRetry={() => cardQuery.refetch()}
        />
        <div className="mt-3">
          <Link to={backTo} className="btn btn-outline-secondary">
            <BiArrowBack className="me-1" />
            {t("actions.back")}
          </Link>
        </div>
      </div>
    );
  }

  const card = cardQuery.data;
  const row = (overviewQuery.data?.rows || []).find(
    (item) =>
      (item.name_key || normalizeKnowledgeKey(item.name)) ===
      normalizeKnowledgeKey(card.name)
  );
  const counts = row?.counts || {};
  const stock = row?.stock;
  const statusClass = STATUS_CLASS[card.status] || "badge-soft";

  const catalogLink = () => {
    const name = encodeURIComponent(card.name || "");
    if (kind === "camera") return `/catalog?camera=${name}`;
    if (kind === "lens") return `/catalog?lenses=${name}`;
    if (kind === "film") return `/catalog?film=${name}`;
    return `/catalog?search=${name}`;
  };

  const recipesLink = () =>
    `/devchart?${kind === "film" ? "film" : "dev"}=${encodeURIComponent(
      card.name || ""
    )}`;

  const stockLink = (format) => {
    const params = new URLSearchParams({ search: card.name || "" });
    if (format) params.append("format", format);
    return `/films?${params.toString()}`;
  };

  const focalText = () => {
    const min = card.focal_min ? Number(card.focal_min) : null;
    const max = card.focal_max ? Number(card.focal_max) : null;
    const mm = t("knowledge.units.mm");
    if (min && max) return min === max ? `${min} ${mm}` : `${min}–${max} ${mm}`;
    if (min || max) return `${min ?? max} ${mm}`;
    return "—";
  };

  const apertureText = () => {
    const min = card.aperture_min ? Number(card.aperture_min) : null;
    const max = card.aperture_max ? Number(card.aperture_max) : null;
    if (min && max && min !== max) return `f/${min}–${max}`;
    if (min || max) return `f/${max ?? min}`;
    return "—";
  };

  const usageItems = () => {
    if (kind === "camera" || kind === "lens") {
      if (!row || !row.count) return [];
      return [
        {
          key: "catalog",
          to: catalogLink(),
          label: `${t("knowledge.table.count")}: ${row.count}`,
        },
      ];
    }
    const items = [];
    if (counts.scans) {
      items.push({
        key: "scans",
        to: catalogLink(),
        label: `${t("knowledge.reference.usage.scans")}: ${counts.scans}`,
      });
    }
    if (counts.drafts) {
      items.push({
        key: "drafts",
        to: catalogLink(),
        label: `${t("knowledge.reference.usage.drafts")}: ${counts.drafts}`,
      });
    }
    if (counts.recipes) {
      items.push({
        key: "recipes",
        to: recipesLink(),
        label: `${t("knowledge.reference.usage.recipes")}: ${counts.recipes}`,
      });
    }
    return items;
  };

  const usage = usageItems();
  const editPath = knowledgeEditLink(kind, card.id);
  const editState = {
    listSearch,
    listPath: basePath,
    returnToDetail: `${basePath}/${card.id}`,
    ...(from ? { from } : {}),
  };
  const ratingStars = card.rating
    ? `${"★".repeat(card.rating)}${"☆".repeat(5 - card.rating)}`
    : "";
  const tags = card.tags || [];
  const statusLabel = card.status ? t(`knowledge.status.${card.status}`) : "";

  return (
    <div className="container mt-4 pb-4">
      <div className="d-flex flex-wrap justify-content-between align-items-start gap-3 mb-4">
        <div>
          <h2 className="mb-1">
            <Icon className="me-2" />
            {card.name}
          </h2>
          <div className="d-flex flex-wrap align-items-center gap-2">
            {ratingStars && (
              <span className="text-warning" title={t("knowledge.form.rating")}>
                {ratingStars}
              </span>
            )}
            {tags.map((tag) => (
              <span key={tag} className="badge badge-soft">
                {tag}
              </span>
            ))}
            {(kind === "camera" || kind === "lens") && statusLabel && (
              <span className={`badge ${statusClass}`}>{statusLabel}</span>
            )}
          </div>
        </div>
        <div className="d-flex flex-wrap gap-2">
          <Link to={backTo} className="btn btn-outline-secondary">
            <BiArrowBack className="me-1" />
            {t("actions.back")}
          </Link>
          <Link to={editPath} state={editState} className="btn btn-primary">
            <BiEdit className="me-1" />
            {t("actions.edit")}
          </Link>
        </div>
      </div>

      {(kind === "camera" || kind === "lens") && (
        <Section title={t("knowledge.form.sectionMain")}>
          <div className="row g-3">
            <Field label={t("knowledge.form.brand")}>{card.brand || "—"}</Field>
            <Field label={t("knowledge.form.mount")}>{card.mount || "—"}</Field>
            <Field label={t("knowledge.form.serialNumber")}>
              {card.serial_number || "—"}
            </Field>
            <Field label={t("knowledge.form.status")}>
              {statusLabel ? (
                <span className={`badge ${statusClass}`}>{statusLabel}</span>
              ) : (
                "—"
              )}
            </Field>
            <Field label={t("knowledge.form.condition")}>
              {card.condition
                ? t(`knowledge.condition.${card.condition}`)
                : "—"}
            </Field>
          </div>
        </Section>
      )}

      {kind === "camera" && (
        <Section title={t("knowledge.form.sectionModel")}>
          <div className="row g-3">
            <Field label={t("knowledge.form.format")}>
              {card.format
                ? formatFilmFormatFull(card.format, t) || card.format
                : "—"}
            </Field>
            <Field label={t("knowledge.form.years")}>{card.years || "—"}</Field>
          </div>
        </Section>
      )}

      {kind === "lens" && (
        <Section title={t("knowledge.form.sectionModel")}>
          <div className="row g-3">
            <Field label={t("knowledge.form.lensType")}>
              {card.lens_type && LENS_TYPE_LABEL[card.lens_type]
                ? t(LENS_TYPE_LABEL[card.lens_type])
                : "—"}
            </Field>
            <Field label={t("knowledge.form.years")}>{card.years || "—"}</Field>
            <Field label={t("knowledge.table.optics")}>
              {[focalText(), apertureText()]
                .filter((value) => value !== "—")
                .join(" · ") || "—"}
            </Field>
          </div>
        </Section>
      )}

      {kind === "film" && (
        <Section title={t("knowledge.form.sectionMain")}>
          <div className="row g-3">
            <Field label={t("knowledge.form.iso")}>{card.iso ?? "—"}</Field>
            <Field label={t("knowledge.form.colorType")}>
              {card.color_type && FILM_COLOR_LABEL[card.color_type]
                ? t(FILM_COLOR_LABEL[card.color_type])
                : "—"}
            </Field>
            <Field label={t("knowledge.form.filmType")}>
              {card.film_type && FILM_TYPE_LABEL[card.film_type]
                ? t(FILM_TYPE_LABEL[card.film_type])
                : "—"}
            </Field>
          </div>
        </Section>
      )}

      {kind === "lab" && (
        <Section title={t("knowledge.form.sectionContacts")}>
          <div className="row g-3">
            <Field label={t("knowledge.form.address")}>
              {card.address || "—"}
            </Field>
            <Field label={t("knowledge.form.url")}>
              {card.url ? (
                <a
                  href={card.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-break"
                >
                  {card.url}
                </a>
              ) : (
                "—"
              )}
            </Field>
          </div>
        </Section>
      )}

      {(kind === "camera" || kind === "lens") && (
        <Section title={t("knowledge.form.sectionPurchase")}>
          <div className="row g-3">
            <Field label={t("knowledge.form.purchaseDate")}>
              {formatDate(card.purchase_date, locale)}
            </Field>
            <Field label={t("knowledge.form.purchasePrice")}>
              {card.purchase_price
                ? formatCurrency(card.purchase_price, currency, locale)
                : "—"}
            </Field>
          </div>
        </Section>
      )}

      <Section title={t("knowledge.table.usage")}>
        {usage.length > 0 ? (
          <div className="d-flex flex-wrap align-items-center gap-2">
            {usage.map((item, index) => (
              <span key={item.key}>
                {index > 0 && <span className="text-muted me-2">·</span>}
                <Link to={item.to}>{item.label}</Link>
              </span>
            ))}
            {(kind === "camera" || kind === "lens") && row?.count > 0 && (
              <span className="text-muted small">
                {formatDate(row.first_use, locale)} /{" "}
                {formatDate(row.last_use, locale)}
              </span>
            )}
          </div>
        ) : (
          <span className="text-muted">{t("knowledge.reference.noUsage")}</span>
        )}
      </Section>

      {kind === "film" && stock?.rolls > 0 && (
        <Section title={t("knowledge.reference.filters.stock")}>
          <div className="d-flex flex-wrap gap-2">
            {(stock.by_format?.length
              ? stock.by_format
              : (stock.formats || []).map((format) => ({
                  format,
                  rolls: null,
                  low: false,
                  expired: false,
                }))
            )
              .filter((item) => item.format)
              .map((item) => {
                const formatLabel =
                  formatFilmFormat(item.format, t) || item.format;
                const formatPrefix = t("knowledge.reference.formatLabel", {
                  format: formatLabel,
                });
                const label =
                  item.rolls != null
                    ? t("knowledge.reference.formatStock", {
                        format: formatPrefix,
                        count: item.rolls,
                      })
                    : formatPrefix;
                return (
                  <Link
                    key={item.format}
                    to={stockLink(item.format)}
                    className={`badge text-decoration-none ${
                      item.expired
                        ? "bg-danger"
                        : item.low
                          ? "bg-warning text-dark"
                          : "badge-soft"
                    }`}
                  >
                    {label}
                  </Link>
                );
              })}
          </div>
        </Section>
      )}

      {card.notes && (
        <Section title={t("knowledge.form.notes")}>
          <MarkdownNote source={card.notes} />
        </Section>
      )}
    </div>
  );
};

export default KnowledgeDetail;



