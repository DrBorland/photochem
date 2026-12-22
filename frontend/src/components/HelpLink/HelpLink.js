// frontend/src/components/HelpLink.js
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BiHelpCircle } from "react-icons/bi";

/**
 * Ссылка на статью справки рядом с заголовком страницы.
 *
 * URL справки не содержит язык (`/about/features/timer`): при переключении
 * языка откроется та же статья на новом языке — см.
 * `pages/AboutPage/aboutPathUtils.js`.
 */
const HelpLink = ({ article, className = "ms-2" }) => {
  const { t } = useTranslation();
  const to = article ? `/about/features/${article}` : "/about";
  const label = t("help.openArticle");

  return (
    <Link
      to={to}
      className={`text-muted text-decoration-none ${className}`.trim()}
      title={label}
      aria-label={label}
    >
      <BiHelpCircle aria-hidden="true" />
    </Link>
  );
};

export default HelpLink;
