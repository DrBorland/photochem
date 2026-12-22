// frontend/src/pages/AboutPage/aboutPathUtils.js
// Преобразование между URL справки (/about/features/timer) и путями к md.
// URL не содержит язык: при смене языка тот же адрес открывает статью на
// нужном языке, а ссылкой можно поделиться с внешнего ресурса.

import { SUPPORTED_LANGUAGES } from '../../i18n/languages';

const CONTENT_PREFIX = '/content/';
// Языки берём из единого списка: добавление нового не требует правки URL-логики.
const CONTENT_LANGUAGE_PREFIX = new RegExp(
  `^/content/(?:${SUPPORTED_LANGUAGES.join('|')})/`
);
const ABOUT_SLUG = 'about';

// '.../about/features/timer?x' → 'features/timer'
const urlToSlug = (pathname) =>
  String(pathname || '')
    .split('?')[0]
    .split('#')[0]
    .replace(/^\/about\/?/, '')
    .replace(/\/+$/, '')
    .replace(/\.md$/, '');

/** URL → путь к markdown для текущего языка. */
export const pagePathFromUrl = (pathname, language = 'ru') => {
  const parts = urlToSlug(pathname)
    .split('/')
    .filter((part) => part && part !== '.' && part !== '..');
  const relative = parts.length ? `${parts.join('/')}.md` : `${ABOUT_SLUG}.md`;
  return `${CONTENT_PREFIX}${language}/${relative}`;
};

/** Путь к markdown → URL справки (без языка и без .md). */
export const urlForPagePath = (pagePath) => {
  const relative = String(pagePath || '')
    .replace(CONTENT_LANGUAGE_PREFIX, '')
    .replace(CONTENT_PREFIX, '')
    .replace(/\.md$/, '');
  if (!relative || relative === ABOUT_SLUG) return '/about';
  return `/about/${relative}`;
};

const nodeText = (node) => {
  if (node === null || node === undefined || typeof node === 'boolean') {
    return '';
  }
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(nodeText).join('');
  }
  if (typeof node === 'object' && node.props) {
    return nodeText(node.props.children);
  }
  return '';
};

/** Заголовок markdown → id для якорной ссылки (#temperature-correction). */
export const headingId = (children) =>
  nodeText(children)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s+/g, '-');
