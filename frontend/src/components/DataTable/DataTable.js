// frontend/src/components/DataTable.js
import { Fragment } from "react";
import { Link } from "react-router-dom";
import { BiDuplicate, BiEdit, BiGitMerge, BiTrash } from "react-icons/bi";

/**
 * Таблица списка, общая для каталога сканов, плёнок, химии, техники и рецептов.
 *
 * Колонка описывается объектом:
 *   { key, header, style, headerClassName, cellClassName, cellStyle, render }
 * `render(row, index)` возвращает содержимое ячейки; `cellClassName` может быть
 * функцией — у химии и плёнок класс зависит от строки (просрочено/мало).
 *
 * Колонку действий объявляют через `actionsColumn`: ширина 1% + nowrap, то есть
 * ровно по кнопкам. Фиксированные 120–150px были уже своего содержимого, и
 * последняя кнопка вылезала за правый край таблицы.
 *
 * Кнопки — `EditAction` / `CopyAction` / `DeleteAction` внутри `TableActions`:
 * в приложении у них один смысл, цвет и иконка, поэтому собирать их вручную в
 * каждой таблице не нужно (в «Технике» так и забыли копирование).
 */
const DataTable = ({
  id,
  columns,
  rows,
  rowKey,
  className = "table table-striped table-hover",
  // Строки над данными (например, черновики сканов) — готовые <tr>.
  beforeRows = null,
  // Своя строка для отдельных элементов (например, черновик в каталоге сканов):
  // если вернёт элемент, он вставляется вместо строки из колонок.
  renderRow = null,
  // Что показать, когда строк нет; оборачивается в <td colSpan>.
  empty = null,
}) => (
  <div className="table-responsive d-none d-lg-block">
    <table className={className} id={id}>
      <thead>
        <tr>
          {columns.map((column) => (
            <th
              key={column.key}
              className={column.headerClassName}
              style={column.style}
            >
              {column.header}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {beforeRows}
        {rows.length > 0
          ? rows.map((row, index) => {
              const customRow = renderRow ? renderRow(row, index) : null;
              if (customRow) {
                return (
                  <Fragment key={rowKey(row, index)}>
                    {customRow}
                  </Fragment>
                );
              }
              return (
                <tr key={rowKey(row, index)}>
                  {columns.map((column) => (
                    <td
                      key={column.key}
                      className={
                        typeof column.cellClassName === "function"
                          ? column.cellClassName(row, index)
                          : column.cellClassName
                      }
                      style={column.cellStyle}
                    >
                      {column.render(row, index)}
                    </td>
                  ))}
                </tr>
              );
            })
          : empty && (
              <tr>
                <td colSpan={columns.length} className="text-center py-4">
                  {empty}
                </td>
              </tr>
            )}
      </tbody>
    </table>
  </div>
);

/** Обёртка кнопок в ячейке: одинаковый отступ между ними во всех таблицах. */
export const TableActions = ({ children }) => (
  <div className="d-flex gap-2">{children}</div>
);

/** Колонка действий: ширина по содержимому, заголовок без переноса. */
export const actionsColumn = ({ header, render }) => ({
  key: "actions",
  header,
  style: { width: "1%" },
  headerClassName: "text-nowrap",
  render,
});

const ACTION_CLASSES = {
  edit: "btn btn-sm btn-outline-primary",
  copy: "btn btn-sm btn-outline-secondary",
  merge: "btn btn-sm btn-outline-secondary",
  delete: "btn btn-sm btn-outline-danger",
};

export const EditAction = ({ to, state, title, onClick }) =>
  to ? (
    <Link to={to} state={state} className={ACTION_CLASSES.edit} title={title}>
      <BiEdit />
    </Link>
  ) : (
    <button
      type="button"
      className={ACTION_CLASSES.edit}
      title={title}
      onClick={onClick}
    >
      <BiEdit />
    </button>
  );

export const CopyAction = ({ to, state, title, onClick }) =>
  to ? (
    <Link to={to} state={state} className={ACTION_CLASSES.copy} title={title}>
      <BiDuplicate />
    </Link>
  ) : (
    <button
      type="button"
      className={ACTION_CLASSES.copy}
      title={title}
      onClick={onClick}
    >
      <BiDuplicate />
    </button>
  );

export const MergeAction = ({ onClick, title }) => (
  <button
    type="button"
    className={ACTION_CLASSES.merge}
    title={title}
    onClick={onClick}
  >
    <BiGitMerge />
  </button>
);

export const DeleteAction = ({ onClick, title }) => (
  <button
    type="button"
    className={ACTION_CLASSES.delete}
    title={title}
    onClick={onClick}
  >
    <BiTrash />
  </button>
);

export default DataTable;
