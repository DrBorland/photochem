// frontend\src\components\InventoryDashboard.js
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../../i18n";
import { DEFAULT_CURRENCY, formatCurrency } from "../../utils/currency";
import {
  BiError,
  BiErrorAlt,
  BiMoney,
  BiPlus,
  BiTime,
} from "react-icons/bi";

const ALERT_ICONS = {
  low_stock: BiErrorAlt,
  expired: BiTime,
  expiring_soon: BiTime,
  exhausted: BiError,
};

const formatNumber = (value, digits = 0) =>
  Number(value || 0).toLocaleString(currentLocale(), {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

const InventoryDashboard = ({
  groups = [],
  alerts = [],
  totalCount = 0,
  filteredCount = 0,
  totalValue = 0,
  averageRemainingPercentage = null,
  hasActiveFilters = false,
  onResetFilters,
  groupIcon: GroupIcon,
  groupLayout = "cards",
  compactGroupLimit = 6,
  emptyText,
  totalValueLabel,
  currency = DEFAULT_CURRENCY,
}) => {
  const { t } = useTranslation();
  const [showAllGroups, setShowAllGroups] = useState(false);
  const resolvedEmptyText = emptyText ?? t("inventory.emptyDefault");
  const resolvedTotalValueLabel = totalValueLabel ?? t("inventory.totalValue");
  const visibleGroups = groups.filter((group) => group.count > 0);
  const visibleAlerts = alerts.filter(
    (alert) => Array.isArray(alert.items) && alert.items.length > 0
  );

  const compactMode =
    groupLayout === "compact" ||
    (groupLayout === "auto" && visibleGroups.length > compactGroupLimit);

  useEffect(() => {
    setShowAllGroups(false);
  }, [visibleGroups.length, groupLayout]);

  const orderedGroups = compactMode
    ? [...visibleGroups].sort((a, b) => {
        const aRemaining = Number(a.remaining_percentage);
        const bRemaining = Number(b.remaining_percentage);
        return (
          (Number.isFinite(aRemaining) ? aRemaining : 100) -
          (Number.isFinite(bRemaining) ? bRemaining : 100)
        );
      })
    : visibleGroups;
  const displayedGroups =
    compactMode && !showAllGroups
      ? orderedGroups.slice(0, compactGroupLimit)
      : orderedGroups;

  const groupClass =
    visibleGroups.length <= 2
      ? "col-12 col-md-6"
      : visibleGroups.length === 3
      ? "col-12 col-sm-6 col-lg-4"
      : "col-12 col-sm-6 col-lg-4 col-xl-3";

  return (
    <section
      className="inventory-dashboard mb-4"
      aria-label={t("inventory.summaryAria")}
    >
      <div className="inventory-summary card mb-3">
        <div className="card-body d-flex flex-wrap align-items-center gap-3">
          <div className="flex-grow-1 min-w-0">
            <div className="inventory-summary-label">
              {hasActiveFilters ? t("inventory.filtered") : t("inventory.inStock")}
            </div>
            <div className="inventory-summary-value">
              {formatNumber(filteredCount)}
              <span className="inventory-summary-unit">
                {t("inventory.positions", { count: filteredCount })}
              </span>
              {hasActiveFilters && (
                <span className="inventory-summary-total">
                  {t("inventory.of", { count: formatNumber(totalCount) })}
                </span>
              )}
            </div>
            {averageRemainingPercentage !== null && (
              <div className="inventory-summary-note">
                {t("inventory.averageRemaining")}{" "}
                <strong>{formatNumber(averageRemainingPercentage, 1)}%</strong>
              </div>
            )}
          </div>

          {totalValue > 0 && (
            <div className="inventory-summary-money">
              <BiMoney className="me-1" />
              <span className="inventory-summary-money-label">
                {resolvedTotalValueLabel}:
              </span>
              <strong>
                {formatCurrency(totalValue, currency, currentLocale())}
              </strong>
            </div>
          )}

          {hasActiveFilters &&
            onResetFilters &&
            visibleGroups.length > 0 && (
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary"
                onClick={onResetFilters}
              >
                {t("inventory.resetFilters")}
              </button>
            )}
        </div>
      </div>

      {compactMode && visibleGroups.length > 0 && (
        <div className="inventory-compact card mb-3">
          <div className="inventory-compact-list">
            {displayedGroups.map((group) => (
              <div className="inventory-compact-row" key={group.key}>
                <div className="inventory-compact-main">
                  {GroupIcon && <GroupIcon className="inventory-compact-icon" />}
                  <div className="min-w-0">
                    <div className="inventory-compact-title">{group.title}</div>
                    <div className="inventory-compact-meta">
                      {formatNumber(group.count)} {t("inventory.positionsShort")}
                    </div>
                  </div>
                </div>

                <div className="inventory-compact-stats">
                  {(group.stats || []).map((stat) => (
                    <span className="inventory-compact-stat" key={stat.label}>
                      {stat.label}:{" "}
                      <strong>
                        {stat.value}
                        {stat.unit ? ` ${stat.unit}` : ""}
                      </strong>
                    </span>
                  ))}
                </div>

                {group.remaining_percentage !== undefined &&
                  group.remaining_percentage !== null && (
                    <div className="inventory-compact-progress">
                      <div className="d-flex justify-content-between small text-muted mb-1">
                        <span>{t("inventory.remaining")}</span>
                        <span>{formatNumber(group.remaining_percentage, 1)}%</span>
                      </div>
                      <div className="progress" style={{ height: "5px" }}>
                        <div
                          className={`progress-bar ${
                            group.remaining_percentage < 15
                              ? "badge-soft-danger"
                              : group.remaining_percentage < 30
                              ? "bg-warning"
                              : "badge-soft-success"
                          }`}
                          style={{
                            width: `${Math.min(
                              group.remaining_percentage,
                              100
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}

                {group.value > 0 && (
                  <div className="inventory-compact-value">
                    {formatCurrency(group.value, currency, currentLocale())}
                  </div>
                )}

                {group.action && (
                  <Link
                    to={group.action.to}
                    className="inventory-compact-action"
                    title={group.action.label || t("inventory.add")}
                  >
                    <BiPlus />
                  </Link>
                )}
              </div>
            ))}
          </div>

          {orderedGroups.length > compactGroupLimit && (
            <button
              type="button"
              className="inventory-compact-toggle"
              onClick={() => setShowAllGroups((value) => !value)}
            >
              {showAllGroups
                ? t("inventory.collapseTypes")
                : t("inventory.showAllTypes", {
                    count: orderedGroups.length,
                  })}
            </button>
          )}
        </div>
      )}

      {!compactMode && visibleGroups.length > 0 && (
        <div className="row g-3 mb-3">
          {visibleGroups.map((group) => (
            <div className={groupClass} key={group.key}>
              <div className="card inventory-group-card h-100">
                <div className="card-body">
                  <div className="d-flex align-items-start justify-content-between gap-2 mb-3">
                    <h6 className="inventory-group-title mb-0">
                      {GroupIcon && <GroupIcon className="me-2" />}
                      {group.title}
                    </h6>
                    {group.badge && (
                      <span
                        className={`badge ${
                          group.badgeClass || "badge-soft"
                        }`}
                      >
                        {group.badge}
                      </span>
                    )}
                  </div>

                  <div className="inventory-group-stats">
                    {(group.stats || []).map((stat) => (
                      <div className="inventory-stat" key={stat.label}>
                        <span className="inventory-stat-label">
                          {stat.label}
                        </span>
                        <span
                          className={`inventory-stat-value ${
                            stat.className || ""
                          }`}
                        >
                          {stat.value}
                          {stat.unit && (
                            <small className="inventory-stat-unit">
                              {stat.unit}
                            </small>
                          )}
                        </span>
                      </div>
                    ))}
                  </div>

                  {group.remaining_percentage !== undefined &&
                    group.remaining_percentage !== null && (
                      <div className="inventory-progress mt-3">
                        <div className="d-flex justify-content-between small text-muted mb-1">
                          <span>{t("inventory.remaining")}</span>
                          <span>
                            {formatNumber(group.remaining_percentage, 1)}%
                          </span>
                        </div>
                        <div className="progress" style={{ height: "6px" }}>
                          <div
                            className={`progress-bar ${
                              group.remaining_percentage < 15
                                ? "badge-soft-danger"
                                : group.remaining_percentage < 30
                                ? "bg-warning"
                                : "badge-soft-success"
                            }`}
                            style={{
                              width: `${Math.min(
                                group.remaining_percentage,
                                100
                              )}%`,
                            }}
                          />
                        </div>
                      </div>
                    )}

                  {group.value > 0 && (
                    <div className="inventory-group-value mt-2">
                      {t("inventory.value")}{" "}
                      <strong>
                        {formatCurrency(group.value, currency, currentLocale())}
                      </strong>
                    </div>
                  )}

                  {group.action && (
                    <div className="mt-3">
                      <Link
                        to={group.action.to}
                        className="inventory-group-action small"
                      >
                        <BiPlus className="me-1" />
                        {group.action.label || t("inventory.add")}
                      </Link>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {visibleGroups.length === 0 && (
        <div className="alert alert-info d-flex flex-wrap align-items-center gap-2">
          <span>{resolvedEmptyText}</span>
          {hasActiveFilters && onResetFilters && (
            <button
              type="button"
              className="btn btn-sm btn-outline-primary"
              onClick={onResetFilters}
            >
              {t("inventory.resetFilters")}
            </button>
          )}
        </div>
      )}

      {visibleAlerts.length > 0 && (
        <div className="row g-3 align-items-stretch">
          {visibleAlerts.map((alert) => {
            const AlertIcon = ALERT_ICONS[alert.key] || BiError;
            return (
              <div className="col-12 col-lg-6 d-flex" key={alert.key}>
                <div
                  className={`inventory-alert inventory-alert--${
                    alert.tone || "warning"
                  } w-100`}
                >
                  <h6 className="inventory-alert-title">
                    <AlertIcon className="me-2" />
                    {alert.title}
                  </h6>
                  <div className="inventory-alert-items">
                    {alert.items.map((item) => (
                      <div
                        className="inventory-alert-item"
                        key={item.id ?? item.label}
                      >
                        <div className="inventory-alert-item-title">
                          <span>{item.label ?? item}</span>
                          {item.count > 1 && (
                            <span className="badge badge-soft-warning ms-2">
                              ×{item.count}
                            </span>
                          )}
                        </div>
                        {item.meta && (
                          <div className="inventory-alert-item-meta">
                            {item.meta}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};

export default InventoryDashboard;
