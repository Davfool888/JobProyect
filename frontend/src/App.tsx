import { lazy } from "react";
import { Navigate, Route, Routes, useLocation, useParams } from "react-router-dom";
import { LoadingState } from "./components/jobs/States";
import { Layout } from "./components/layout/Layout";
import { Toaster } from "./components/Toaster";
import { AuthProvider } from "./context/AuthContext";
import { useAuth } from "./hooks/useAuth";
import { Analysis } from "./pages/Analysis";
import { Applications } from "./pages/Applications";
import { Home } from "./pages/Home";
import { Login } from "./pages/Login";
import { NotFound } from "./pages/NotFound";
import { OfferDetail } from "./pages/OfferDetail";
import { Offers } from "./pages/Offers";
import { Saved } from "./pages/Saved";
import { Searches } from "./pages/Searches";

const Discover = lazy(() => import("./pages/Discover"));
const ProfilePage = lazy(() => import("./pages/Profile"));
const Settings = lazy(() => import("./pages/Settings"));

function Private() {
  const { loading, user } = useAuth();
  const location = useLocation();
  if (loading) return <LoadingState label="Abriendo…" />;
  if (!user)
    return (
      <Navigate
        to="/entrar"
        replace
        state={{ from: location.pathname + location.search }}
      />
    );
  // Al cambiar de cuenta se vuelve a montar todo.
  return <Layout key={user.uid} />;
}

/** Enlaces de la versión anterior (avisos de Telegram, favoritos). */
const OLD: Record<string, string> = {
  login: "/entrar",
  dashboard: "/inicio",
  jobs: "/ofertas",
  slices: "/descubrir",
  search: "/busquedas",
  discarded: "/ofertas",
  viewed: "/ofertas",
  applications: "/postulaciones",
  cv: "/guardadas",
  analytics: "/analisis",
  profile: "/perfil",
  settings: "/ajustes",
};

function OldOffer() {
  return <Navigate to={`/ofertas/${useParams().id}`} replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <Toaster>
        <Routes>
          <Route path="/entrar" element={<Login />} />
          {Object.entries(OLD).map(([from, to]) => (
            <Route
              key={from}
              path={`/${from}`}
              element={<Navigate to={to} replace />}
            />
          ))}
          <Route path="/jobs/:id" element={<OldOffer />} />
          <Route element={<Private />}>
            <Route index element={<Navigate to="/inicio" replace />} />
            <Route path="/inicio" element={<Home />} />
            <Route path="/descubrir" element={<Discover />} />
            <Route path="/ofertas" element={<Offers />} />
            <Route path="/ofertas/:id" element={<OfferDetail />} />
            <Route path="/busquedas" element={<Searches />} />
            <Route path="/guardadas" element={<Saved />} />
            <Route path="/postulaciones" element={<Applications />} />
            <Route path="/analisis" element={<Analysis />} />
            <Route path="/perfil" element={<ProfilePage />} />
            <Route path="/ajustes" element={<Settings />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </Toaster>
    </AuthProvider>
  );
}
