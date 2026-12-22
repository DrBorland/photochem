// frontend\src\pages\AboutPage\AboutPage.js
import { useState, useEffect, useMemo } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { APP_NAME } from "../../constants";
import Loader from "../../components/Loader";
import ScrollToTopButton from "../../components/ScrollToTopButton";
import { toast } from "react-toastify";
import ImageModal from "./ImageModal";
import ImageWithFallback from "./ImageWithFallback";
import Breadcrumbs from "./Breadcrumbs";
import { headingId, pagePathFromUrl, urlForPagePath } from "./aboutPathUtils";
import { useTranslation } from "react-i18next";
import { useLanguage } from "../../hooks/useLanguage";
import { usePageTitle } from "../../hooks/usePageTitle";

// GFM нужен для таблиц в справке (и привычных зачёркиваний/автоссылок).
const REMARK_PLUGINS = [remarkGfm];

const AboutPage = () => {
  const { t } = useTranslation();
  const { language } = useLanguage();
  const location = useLocation();
  const navigate = useNavigate();
  usePageTitle("about.title");

  // URL — единственный источник текущей страницы: /about/features/timer.
  // При смене языка тот же URL открывает статью на другом языке.
  const currentPage = useMemo(
    () => pagePathFromUrl(location.pathname, language),
    [location.pathname, language]
  );
  const canGoBack = (window.history.state?.idx ?? 0) > 0;

  const [markdown, setMarkdown] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedImage, setSelectedImage] = useState(null);
  const [isNavigating, setIsNavigating] = useState(false);
  const [contentKey, setContentKey] = useState(0); // Добавляем ключ для сброса состояния
  const [reloadToken, setReloadToken] = useState(0);

  // Функция для нормализации пути к MD-файлу
  const normalizePath = (basePath, linkPath) => {
    console.log('Normalizing path:', { basePath, linkPath });
    
    if (linkPath.startsWith('/content/')) {
      return linkPath;
    }
    
    if (linkPath.startsWith('../') || linkPath.startsWith('./')) {
      const baseDir = basePath.substring(0, basePath.lastIndexOf('/'));
      let result = baseDir;
      
      if (linkPath.startsWith('../')) {
        const parts = linkPath.split('/');
        let backLevels = 0;
        
        while (parts[0] === '..') {
          backLevels++;
          parts.shift();
        }
        
        for (let i = 0; i < backLevels; i++) {
          result = result.substring(0, result.lastIndexOf('/'));
        }
        
        if (parts.length > 0) {
          result += '/' + parts.join('/');
        }
      } else if (linkPath.startsWith('./')) {
        result += linkPath.substring(1);
      }
      
      console.log('Normalized relative path:', result);
      return result;
    }
    
    const baseDir = basePath.substring(0, basePath.lastIndexOf('/'));
    const result = `${baseDir}/${linkPath}`;
    console.log('Normalized absolute path:', result);
    return result;
  };

  // Загрузка markdown. Ошибка 404 — это отсутствие перевода статьи:
  // показываем сообщение, а не русскую версию (страниц немного, перевод
  // добавляется отдельным файлом).
  const fetchMarkdown = async (url) => {
    const response = await fetch(url);
    if (!response.ok) {
      const error = new Error(`Failed to load: ${url}`);
      error.status = response.status;
      throw error;
    }
    const text = await response.text();
    return text.replace(/\{APP_NAME\}/g, APP_NAME);
  };

  // Функция для определения пути к изображениям
  const getImageBasePath = (currentPath) => {
    const basePath = currentPath.substring(0, currentPath.lastIndexOf('/') + 1);
    console.log('Image base path for', currentPath, 'is:', basePath);
    return basePath;
  };

  // Загрузка контента
  useEffect(() => {
    const loadContent = async () => {
      try {
        console.log('=== STARTING PAGE LOAD ===', currentPage);
        setLoading(true);
        setError(null);
        setSelectedImage(null);
        setIsNavigating(true);
        
        // Очищаем предыдущий контент и сбрасываем ключ
        console.log('Clearing previous markdown content');
        setMarkdown("");
        setContentKey(prev => prev + 1); // Сбрасываем ключ для принудительного пересоздания
        
        // Даем время для очистки DOM
        await new Promise(resolve => setTimeout(resolve, 10));
        
        const content = await fetchMarkdown(currentPage);
        console.log('Setting new markdown content');
        setMarkdown(content);
        
        setIsNavigating(false);
        window.scrollTo(0, 0);
        console.log('=== PAGE LOAD COMPLETE ===', currentPage);
      } catch (err) {
        console.error("Error loading page:", err);
        // 404 = статьи нет на текущем языке; отдельный текст полезнее
        // общего «не удалось загрузить».
        const message = err?.status === 404
          ? t("about.notAvailable")
          : t("about.loadError");
        toast.error(message);
        setError(message);
        setIsNavigating(false);
      } finally {
        setLoading(false);
      }
    };

    loadContent();
  }, [currentPage, reloadToken, t]);

  // После загрузки статьи переходим к якорю из URL (/about/...#section).
  useEffect(() => {
    if (!markdown || !location.hash) return;
    const id = decodeURIComponent(location.hash.slice(1));
    const element = document.getElementById(id);
    if (element) {
      element.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [markdown, location.hash, contentKey]);

  // Навигация по ссылкам
  const handleNavigation = (path) => {
    try {
      console.log('Navigation requested to:', path);
      const normalizedPath = normalizePath(currentPage, path);
      console.log('Normalized path:', normalizedPath);
      const nextUrl = urlForPagePath(normalizedPath);
      if (nextUrl === location.pathname) return;
      setIsNavigating(true);
      navigate(nextUrl);
    } catch (err) {
      console.error("Navigation error:", err);
      toast.error(t("about.navError"));
      setIsNavigating(false);
    }
  };

  // Назад — средствами браузера (URL обновляется при навигации).
  const goBack = () => {
    if (canGoBack) {
      navigate(-1);
    } else {
      toast.info(t("about.firstPage"));
    }
  };

  // Домашняя страница справки
  const goHome = () => {
    if (location.pathname === '/about') {
      setReloadToken((value) => value + 1);
      return;
    }
    navigate('/about');
  };

  if (loading) {
    return <Loader />;
  }

  const imageBasePath = getImageBasePath(currentPage);

  return (
    <div className="container mt-4">
      <ImageModal 
        image={selectedImage} 
        onClose={() => setSelectedImage(null)} 
      />

      <nav className="mb-4">
        <div className="d-flex justify-content-between align-items-center mb-3">
          <div>
            <button 
              onClick={goHome}
              className="btn btn-outline-primary btn-sm me-2"
            >
              <i className="bi bi-house me-1"></i>
              {t("about.home")}
            </button>
            <button 
              onClick={goBack} 
              disabled={!canGoBack}
              className="btn btn-outline-secondary btn-sm"
            >
              <i className="bi bi-arrow-left me-1"></i>
              {t("about.back")}
            </button>
          </div>
        </div>
        
        <Breadcrumbs 
          currentPage={currentPage} 
          onNavigate={handleNavigation} 
        />
      </nav>

      {error && (
        <div className="alert alert-danger" role="alert">
          <i className="bi bi-exclamation-triangle-fill me-2"></i>
          {error}
          <div className="mt-2">
            <button onClick={goHome} className="btn btn-primary btn-sm me-2">
              <i className="bi bi-house me-1"></i>
              {t("about.toHome")}
            </button>
            <button onClick={goBack} className="btn btn-outline-secondary btn-sm">
              <i className="bi bi-arrow-left me-1"></i>
              {t("about.back")}
            </button>
          </div>
        </div>
      )}

      {/* Показываем Loader во время навигации */}
      {isNavigating && (
        <div className="d-flex justify-content-center my-5">
          <Loader />
        </div>
      )}

      {/* Рендерим контент только когда НЕ в процессе навигации */}
      {!error && !isNavigating && markdown && (
        <div className="markdown-content" key={contentKey}>
          <ReactMarkdown
            key={`${currentPage}-${contentKey}`}
            remarkPlugins={REMARK_PLUGINS}
            components={{
              img: ({ src, alt }) => {
                if (!src) return null;
                
                const imageUrl = `${imageBasePath}${src}`;
                
                // Проверка: изображение должно существовать в текущей директории
                const currentDir = currentPage.substring(0, currentPage.lastIndexOf('/'));
                const imageBelongsToCurrentPage = imageUrl.startsWith(currentDir + '/');
                
                if (!imageBelongsToCurrentPage) {
                  console.log('BLOCKING IMAGE FROM WRONG PAGE:', imageUrl, 'currentPage:', currentPage);
                  return null;
                }
                
                console.log('ALLOWING IMAGE:', imageUrl);
                
                return (
                  <ImageWithFallback 
                    key={`${src}-${imageBasePath}-${contentKey}`}
                    src={src} 
                    alt={alt} 
                    imageBasePath={imageBasePath}
                    onImageClick={setSelectedImage}
                  />
                );
              },
              a: ({ href, children }) => {
                console.log('ReactMarkdown rendering link:', { href, children });
                
                if (!href) return <span>{children}</span>;
                
                if (href.startsWith('#')) {
                  return (
                    <button
                      onClick={() => {
                        const id = decodeURIComponent(href.slice(1));
                        const element = document.getElementById(id);
                        if (element) {
                          element.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }
                      }}
                      className="btn btn-link p-0 text-decoration-none border-0"
                      style={{
                        color: 'var(--btn-outline-primary-color)',
                        background: 'none',
                        cursor: 'pointer'
                      }}
                    >
                      {children}
                    </button>
                  );
                }

                if (href.endsWith('.md') || href.includes('/content/')) {
                  return (
                    <button 
                      onClick={() => {
                        try {
                          console.log('Internal link clicked:', href);
                          handleNavigation(href);
                        } catch (err) {
                          console.error("Link navigation error:", err);
                          toast.error(t("about.linkError"));
                        }
                      }}
                      className="btn btn-link p-0 text-decoration-none border-0"
                      style={{ 
                        color: 'var(--btn-outline-primary-color)',
                        background: 'none',
                        cursor: 'pointer'
                      }}
                    >
                      {children} 
                      <i className="bi bi-arrow-up-right ms-1 small"></i>
                    </button>
                  );
                }
                
                return (
                  <a 
                    href={href} 
                    target="_blank" 
                    rel="noopener noreferrer"
                    style={{ color: 'var(--btn-outline-primary-color)' }}
                    onClick={() => {
                      console.log('External link clicked:', href);
                      toast.info(t("about.externalLink"));
                    }}
                  >
                    {children} 
                    <i className="bi bi-box-arrow-up-right ms-1 small"></i>
                  </a>
                );
              },
              h1: ({ children }) => (
                <h1 id={headingId(children)} className="border-bottom pb-2 mb-4" style={{ color: 'var(--text-primary)' }}>
                  {children}
                </h1>
              ),
              h2: ({ children }) => (
                <h2 id={headingId(children)} className="border-bottom pb-2 mt-4 mb-3" style={{ color: 'var(--text-primary)' }}>
                  {children}
                </h2>
              ),
              h3: ({ children }) => (
                <h3 id={headingId(children)} className="mt-3 mb-2" style={{ color: 'var(--text-primary)' }}>
                  {children}
                </h3>
              ),
              p: ({ children, node }) => {
                // Исправление: если внутри параграфа есть блоковые элементы, оборачиваем в div
                const hasBlockElements = node?.children?.some(child => 
                  child.type === 'element' && 
                  ['div', 'img', 'pre', 'table', 'ul', 'ol', 'blockquote'].includes(child.tagName)
                );
                
                if (hasBlockElements) {
                  return <div className="my-3">{children}</div>;
                }
                
                return <p className="my-3">{children}</p>;
              },
              code: ({ children, className }) => {
                const isInline = !className;
                if (isInline) {
                  return (
                    <code 
                      className="px-1 py-1 rounded small"
                      style={{ 
                        backgroundColor: 'var(--bg-secondary)', 
                        color: 'var(--text-primary)' 
                      }}
                    >
                      {children}
                    </code>
                  );
                }
                return (
                  <div className="my-3">
                    <pre 
                      className="p-3 rounded"
                      style={{ 
                        backgroundColor: 'var(--bg-dark)', 
                        color: 'var(--text-light)',
                        border: '1px solid var(--border-color)'
                      }}
                    >
                      <code>{children}</code>
                    </pre>
                  </div>
                );
              },
              blockquote: ({ children }) => (
                <blockquote 
                  className="border-start ps-3 ms-3 my-3"
                  style={{ 
                    borderLeftColor: 'var(--btn-primary-bg)',
                    color: 'var(--text-secondary)',
                    backgroundColor: 'var(--bg-secondary)',
                    padding: '1rem 1.5rem',
                    borderRadius: '0 0.375rem 0.375rem 0'
                  }}
                >
                  {children}
                </blockquote>
              ),
              ul: ({ children }) => (
                <ul className="my-3" style={{ color: 'var(--text-primary)' }}>
                  {children}
                </ul>
              ),
              ol: ({ children }) => (
                <ol className="my-3" style={{ color: 'var(--text-primary)' }}>
                  {children}
                </ol>
              ),
              li: ({ children }) => (
                <li className="mb-1" style={{ color: 'var(--text-primary)' }}>
                  {children}
                </li>
              ),
              table: ({ children }) => (
                <div className="table-responsive my-3">
                  <table className="table table-striped">{children}</table>
                </div>
              )
            }}
          >
            {markdown}
          </ReactMarkdown>
        </div>
      )}

      <ScrollToTopButton />

      {canGoBack && !isNavigating && (
        <div className="mt-5 pt-3 border-top mb-5">
          <button 
            onClick={goBack}
            className="btn btn-outline-secondary"
          >
            <i className="bi bi-arrow-left me-1"></i>
            {t("about.backAgain")}
          </button>
        </div>
      )}
    </div>
  );
};

export default AboutPage;