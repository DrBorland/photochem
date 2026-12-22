// frontend/src/components/MarkdownNote/MarkdownNote.js
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

const REMARK_PLUGINS = [remarkGfm];

const MARKDOWN_COMPONENTS = {
  a: ({ href, children }) => {
    if (!href) return <span>{children}</span>;
    const external = /^(https?:|mailto:)/i.test(href);
    return (
      <a
        href={href}
        {...(external
          ? { target: "_blank", rel: "noopener noreferrer" }
          : {})}
      >
        {children}
      </a>
    );
  },
  table: ({ children }) => (
    <div className="table-responsive">
      <table className="table table-sm mb-0">{children}</table>
    </div>
  ),
};

/**
 * Рендер пользовательских заметок в Markdown (GFM: списки, таблицы,
 * зачёркивания, ссылки). Сырой HTML не подключается — react-markdown
 * экранирует его по умолчанию.
 */
const MarkdownNote = ({ source, className = "" }) => {
  const text = String(source || "").trim();
  if (!text) return null;

  return (
    <div className={`markdown-note ${className}`.trim()}>
      <ReactMarkdown
        remarkPlugins={REMARK_PLUGINS}
        components={MARKDOWN_COMPONENTS}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
};

export default MarkdownNote;
