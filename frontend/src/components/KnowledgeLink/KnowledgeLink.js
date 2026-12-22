// frontend/src/components/KnowledgeLink/KnowledgeLink.js
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BiLinkExternal } from "react-icons/bi";
import { useKnowledgeIndexContext } from "../KnowledgeIndex";
import MarkdownNote from "../MarkdownNote";
import {
  knowledgeDetailLink,
  knowledgeNewLink,
  knowledgeSearchLink,
  normalizeKnowledgeKey,
} from "../../utils/knowledgeLinks";
import { formatFilmFormat, formatFilmFormatFull } from "../../utils/filmDetail";

const TOOLTIP_WIDTH = 360;
const HIDE_DELAY_MS = 120;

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

const buildFacts = (kind, entry, t) => {
  const card = entry?.card || {};
  const facts = [];

  if (kind === "camera") {
    if (card.brand) facts.push(card.brand);
    if (card.mount) facts.push(card.mount);
    if (card.format) {
      facts.push(formatFilmFormatFull(card.format, t) || card.format);
    }
    if (card.status) facts.push(t(`knowledge.status.${card.status}`));
    if (card.condition) {
      facts.push(t(`knowledge.condition.${card.condition}`));
    }
  } else if (kind === "lens") {
    if (card.brand) facts.push(card.brand);
    if (card.mount) facts.push(card.mount);
    if (card.lens_type && LENS_TYPE_LABEL[card.lens_type]) {
      facts.push(t(LENS_TYPE_LABEL[card.lens_type]));
    }
    const minFocal = card.focal_min ? Number(card.focal_min) : null;
    const maxFocal = card.focal_max ? Number(card.focal_max) : null;
    const mm = t("knowledge.units.mm");
    if (minFocal && maxFocal) {
      facts.push(
        minFocal === maxFocal
          ? `${minFocal} ${mm}`
          : `${minFocal}–${maxFocal} ${mm}`
      );
    } else if (minFocal || maxFocal) {
      facts.push(`${minFocal ?? maxFocal} ${mm}`);
    }
    const minAperture = card.aperture_min ? Number(card.aperture_min) : null;
    const maxAperture = card.aperture_max ? Number(card.aperture_max) : null;
    if (minAperture && maxAperture && minAperture !== maxAperture) {
      facts.push(`f/${minAperture}–${maxAperture}`);
    } else if (minAperture || maxAperture) {
      facts.push(`f/${maxAperture ?? minAperture}`);
    }
    if (card.status) facts.push(t(`knowledge.status.${card.status}`));
  } else if (kind === "lab") {
    if (card.address) facts.push(card.address);
  } else if (kind === "film") {
    if (card.iso) facts.push(`ISO ${card.iso}`);
    if (card.color_type && FILM_COLOR_LABEL[card.color_type]) {
      facts.push(t(FILM_COLOR_LABEL[card.color_type]));
    }
    if (card.film_type && FILM_TYPE_LABEL[card.film_type]) {
      facts.push(t(FILM_TYPE_LABEL[card.film_type]));
    }
    const stock = entry?.stock;
    if (stock?.by_format?.length) {
      const stockText = stock.by_format
        .filter((item) => item.format && item.rolls > 0)
        .map((item) => {
          const label = formatFilmFormat(item.format, t) || item.format;
          return t("knowledge.reference.formatStock", {
            format: t("knowledge.reference.formatLabel", { format: label }),
            count: item.rolls,
          });
        })
        .join(" · ");
      if (stockText) facts.push(stockText);
    }
  }

  return facts;
};

/**
 * Название из справочника, ведущее на конкретную карточку базы знаний.
 *
 * Точный id берётся из индекса по нормализованному названию. Если карточки
 * ещё нет (строка только из истории), ссылка ведёт на форму её заполнения.
 * При наведении/фокусе показывается кастомный поповер с Markdown-заметкой.
 */
const KnowledgeLink = ({ kind, name, className, children }) => {
  const { t } = useTranslation();
  const location = useLocation();
  const { index, ready } = useKnowledgeIndexContext();
  const [tooltip, setTooltip] = useState(null);
  const hideTimer = useRef(null);
  const tooltipId = useId();
  // Запоминаем, откуда открыли карточку: кнопка «Назад» на странице просмотра
  // вернёт в каталог, рецепт или запасы, а не в список базы знаний.
  const from = `${location.pathname}${location.search}`;
  const linkState = { from };

  const value = String(name || "").trim();
  const entry = value
    ? index?.[kind]?.get(normalizeKnowledgeKey(value))
    : null;
  const note = entry?.notes?.trim() || "";
  const hasCard = Boolean(entry?.id);

  useEffect(
    () => () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    },
    []
  );

  useEffect(() => {
    if (!tooltip) return undefined;
    const close = (event) => {
      if (event?.target?.closest?.(".knowledge-tooltip")) return;
      setTooltip(null);
    };
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [tooltip]);

  if (!value) return null;

  const to = entry?.id
    ? knowledgeDetailLink(kind, entry.id)
    : ready
      ? knowledgeNewLink(kind, value)
      : knowledgeSearchLink(kind, value);

  if (!to) return children ?? value;

  const cancelHide = () => {
    if (hideTimer.current) {
      clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
  };

  const hideTooltip = () => {
    cancelHide();
    hideTimer.current = setTimeout(() => setTooltip(null), HIDE_DELAY_MS);
  };

  const showTooltip = (event) => {
    if (!hasCard) return;
    cancelHide();
    const rect = event.currentTarget.getBoundingClientRect();
    const left = Math.min(
      Math.max(8, rect.left),
      Math.max(8, window.innerWidth - TOOLTIP_WIDTH - 8)
    );
    const spaceBelow = window.innerHeight - rect.bottom;
    const placeAbove = spaceBelow < 280 && rect.top > spaceBelow;
    setTooltip({
      left,
      ...(placeAbove
        ? { bottom: window.innerHeight - rect.top + 8 }
        : { top: rect.bottom + 8 }),
    });
  };

  const card = entry?.card || {};
  const facts = hasCard ? buildFacts(kind, entry, t) : [];
  const tags = card.tags || [];
  const rating = card.rating
    ? `${"★".repeat(card.rating)}${"☆".repeat(5 - card.rating)}`
    : "";

  const link = (
    <Link
      to={to}
      state={linkState}
      className={className}
      onMouseEnter={hasCard ? showTooltip : undefined}
      onMouseLeave={hasCard ? hideTooltip : undefined}
      onFocus={hasCard ? showTooltip : undefined}
      onBlur={hasCard ? hideTooltip : undefined}
      aria-describedby={tooltip ? tooltipId : undefined}
    >
      {children ?? value}
    </Link>
  );

  if (!hasCard) return link;

  return (
    <>
      {link}
      {tooltip &&
        createPortal(
          <div
            id={tooltipId}
            role="tooltip"
            className="knowledge-tooltip"
            style={{
              left: tooltip.left,
              ...(tooltip.bottom != null
                ? { bottom: tooltip.bottom }
                : { top: tooltip.top }),
            }}
            onMouseEnter={cancelHide}
            onMouseLeave={hideTooltip}
          >
            <div className="knowledge-tooltip-header">
              <span className="knowledge-tooltip-kind">
                {t(`knowledge.kind.${kind}`)}
              </span>
              {rating && <span className="text-warning">{rating}</span>}
            </div>
            {facts.length > 0 && (
              <div className="knowledge-tooltip-facts">
                {facts.map((fact) => (
                  <span key={fact} className="badge badge-soft">
                    {fact}
                  </span>
                ))}
              </div>
            )}
            {card.url && (
              <div className="knowledge-tooltip-link">
                <a
                  href={card.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-break"
                >
                  {card.url}
                  <BiLinkExternal className="ms-1" aria-hidden="true" />
                </a>
              </div>
            )}
            {tags.length > 0 && (
              <div className="knowledge-tooltip-tags">
                {tags.map((tag) => (
                  <span key={tag} className="badge badge-soft">
                    {tag}
                  </span>
                ))}
              </div>
            )}
            {note && (
              <div className="knowledge-tooltip-note">
                <MarkdownNote source={note} />
              </div>
            )}
            <Link to={to} state={linkState} className="knowledge-tooltip-open">
              {t("knowledge.openCard")}
            </Link>
          </div>,
          document.body
        )}
    </>
  );
};

export default KnowledgeLink;
