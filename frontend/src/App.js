// frontend\src\App.js
import { lazy, Suspense } from "react";
import { createBrowserRouter, Navigate, Outlet, RouterProvider } from "react-router-dom";

import "bootstrap/dist/css/bootstrap.min.css";
import "bootstrap/dist/js/bootstrap.bundle.min.js";
import "bootstrap-icons/font/bootstrap-icons.css";
import { ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";

import { AuthProvider } from "./contexts/AuthContext";
import { ThemeProvider } from "./contexts/ThemeContext";
import AuthGuard from "./components/AuthGuard";
import Navbar from "./components/Navbar";
import Footer from "./components/Footer";
import ConnectionStatus from "./components/ConnectionStatus";
import Loader from "./components/Loader";
import { NavigationGuardProvider } from "./components/UnsavedChangesGuard";
// Экран ошибки грузим сразу, а не лениво: он нужен в errorElement, где нет
// Suspense, и не должен зависеть от чанка, который мог не загрузиться.
import NotFound from "./pages/NotFound";

// Страницы грузим лениво: в основном бандле остаются каркас, навбар и
// провайдеры, а xlsx / markdown и прочие тяжёлые зависимости попадают только
// на те экраны, где нужны.
const LandingPage = lazy(() => import("./pages/Landing"));
const Login = lazy(() => import("./pages/Auth/Login"));
const Register = lazy(() => import("./pages/Auth/Register"));
const VerifyEmail = lazy(() => import("./pages/Auth/VerifyEmail"));
const ForgotPassword = lazy(() => import("./pages/Auth/ForgotPassword"));
const ResetPassword = lazy(() => import("./pages/Auth/ResetPassword"));
const DevChart = lazy(() => import("./pages/Recipes"));
const AboutPage = lazy(() => import("./pages/AboutPage"));
const Calculators = lazy(() => import("./pages/Calculators"));
const ScanCatalog = lazy(() => import("./pages/Catalog"));
const ScanRecord = lazy(() => import("./pages/Catalog/ScanRecord"));
const MyFilms = lazy(() => import("./pages/Films"));
const FilmForm = lazy(() => import("./pages/Films/FilmForm"));
const Profile = lazy(() => import("./pages/Profile"));
const DevTimerSetup = lazy(() => import("./pages/Timer"));
const DevTimer = lazy(() => import("./pages/Timer/DevTimer"));
const Chemicals = lazy(() => import("./pages/Chemicals"));
const ChemicalForm = lazy(() => import("./pages/Chemicals/ChemicalForm"));
const KnowledgeList = lazy(() => import("./pages/Knowledge"));
const KnowledgeDetail = lazy(() => import("./pages/Knowledge/KnowledgeDetail"));
const KnowledgeForm = lazy(() => import("./pages/Knowledge/KnowledgeForm"));
const ReferenceList = lazy(() => import("./pages/Knowledge/ReferenceList"));
const ReferenceForm = lazy(() => import("./pages/Knowledge/ReferenceForm"));
const RecipeForm = lazy(() => import("./pages/Recipes/RecipeForm"));
const RecipeDetail = lazy(() => import("./pages/Recipes/RecipeDetail"));

import "./styles/theme.css";

// Каркас страницы. Провайдеры живут внутри маршрута: AuthProvider пользуется
// навигацией, а она доступна только внутри роутера.
const RootLayout = () => (
  <AuthProvider>
    <NavigationGuardProvider>
      <div className="d-flex flex-column min-vh-100">
        <ConnectionStatus />
        <Navbar />
        <div className="flex-grow-1 d-flex flex-column">
          <Suspense fallback={<Loader />}>
            <Outlet />
          </Suspense>
        </div>
        <Footer />
      </div>
      <ToastContainer />
    </NavigationGuardProvider>
  </AuthProvider>
);

// Data-router, а не <BrowserRouter>: только он умеет useBlocker, который
// перехватывает клики по ссылкам, кнопку «Назад» и историю браузера, когда в
// форме есть несохранённые изменения.
const router = createBrowserRouter([
  {
    element: <RootLayout />,
    // Падение при рендере показывает понятный экран вместо служебной страницы
    // React Router с подсказками для разработчика.
    errorElement: <NotFound />,
    children: [
      { path: "/", element: <LandingPage /> },
      { path: "/login", element: <Login /> },
      { path: "/register", element: <Register /> },
      { path: "/verify-email", element: <VerifyEmail /> },
      { path: "/forgot-password", element: <ForgotPassword /> },
      { path: "/reset-password", element: <ResetPassword /> },
      { path: "/timer-setup", element: <DevTimerSetup /> },
      { path: "/timer", element: <DevTimer /> },
      { path: "/calc", element: <Navigate to="/calc/development" replace /> },
      // Каждый калькулятор — отдельная страница; адрес открывает нужный.
      { path: "/calc/:calculator", element: <Calculators /> },
      { path: "/about/*", element: <AboutPage /> },
      {
        element: <AuthGuard />,
        children: [
          { path: "/devchart", element: <DevChart /> },
          { path: "/catalog", element: <ScanCatalog /> },
          { path: "/catalog/new", element: <ScanRecord /> },
          { path: "/catalog/edit/:id", element: <ScanRecord /> },
          { path: "/films", element: <MyFilms /> },
          { path: "/films/new", element: <FilmForm /> },
          { path: "/films/edit/:id", element: <FilmForm /> },
          { path: "/chemicals", element: <Chemicals /> },
          { path: "/chemicals/new", element: <ChemicalForm /> },
          { path: "/chemicals/edit/:id", element: <ChemicalForm /> },
          {
            path: "/knowledge",
            element: <Navigate to="/knowledge/cameras" replace />,
          },
          {
            path: "/knowledge/cameras",
            element: <KnowledgeList kind="camera" />,
          },
          {
            path: "/knowledge/lenses",
            element: <KnowledgeList kind="lens" />,
          },
          {
            path: "/knowledge/developers",
            element: <ReferenceList kind="developer" />,
          },
          {
            path: "/knowledge/films",
            element: <ReferenceList kind="film" />,
          },
          {
            path: "/knowledge/cameras/new",
            element: <KnowledgeForm kind="camera" />,
          },
          {
            path: "/knowledge/cameras/edit/:id",
            element: <KnowledgeForm kind="camera" />,
          },
          {
            path: "/knowledge/cameras/:id",
            element: <KnowledgeDetail kind="camera" />,
          },
          {
            path: "/knowledge/lenses/new",
            element: <KnowledgeForm kind="lens" />,
          },
          {
            path: "/knowledge/lenses/edit/:id",
            element: <KnowledgeForm kind="lens" />,
          },
          {
            path: "/knowledge/lenses/:id",
            element: <KnowledgeDetail kind="lens" />,
          },
          {
            path: "/knowledge/developers/new",
            element: <ReferenceForm kind="developer" />,
          },
          {
            path: "/knowledge/developers/edit/:id",
            element: <ReferenceForm kind="developer" />,
          },
          {
            path: "/knowledge/developers/:id",
            element: <KnowledgeDetail kind="developer" />,
          },
          {
            path: "/knowledge/films/new",
            element: <ReferenceForm kind="film" />,
          },
          {
            path: "/knowledge/films/edit/:id",
            element: <ReferenceForm kind="film" />,
          },
          {
            path: "/knowledge/films/:id",
            element: <KnowledgeDetail kind="film" />,
          },
          {
            path: "/knowledge/labs",
            element: <ReferenceList kind="lab" />,
          },
          {
            path: "/knowledge/labs/new",
            element: <ReferenceForm kind="lab" />,
          },
          {
            path: "/knowledge/labs/edit/:id",
            element: <ReferenceForm kind="lab" />,
          },
          {
            path: "/knowledge/labs/:id",
            element: <KnowledgeDetail kind="lab" />,
          },
          { path: "/recipes/new", element: <RecipeForm /> },
          { path: "/recipes/:id", element: <RecipeDetail /> },
          { path: "/recipes/edit/:id", element: <RecipeForm /> },
          { path: "/profile", element: <Profile /> },
        ],
      },
      // Неизвестный адрес (опечатка, старая закладка) — та же дружелюбная
      // страница, но внутри каркаса с навбаром.
      { path: "*", element: <NotFound /> },
    ],
  },
]);

const App = () => (
  <ThemeProvider>
    <RouterProvider router={router} />
  </ThemeProvider>
);

export default App;
