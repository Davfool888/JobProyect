import { Suspense, useEffect } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import { useToast } from "../../hooks/useToast";
import { listenExtension } from "../../services/extension";
import { ErrorState, LoadingState } from "../jobs/States";
import { Sidebar } from "./Sidebar";

export function Layout() {
  const { serverError, retry, user } = useAuth();
  const { pathname } = useLocation();
  const toast = useToast();
  useEffect(
    () => listenExtension(() => toast("Quedó en tus postulaciones enviadas.")),
    [toast],
  );
  return (
    <div className="layout">
      <a className="skip-link" href="#contenido">
        Saltar al contenido
      </a>
      <Sidebar />
      <main className="main" id="contenido">
        {serverError && (
          <div className="content-banner">
            <ErrorState message={serverError} onRetry={retry} />
          </div>
        )}
        {user?.isGuest && (
          <p className="demo-banner">
            Estás en la demostración: los datos son de ejemplo y no se consultan
            los portales.
          </p>
        )}
        <Suspense fallback={<LoadingState />}>
          {/* La clave repite la entrada al cambiar de página. */}
          <div className="page-enter" key={pathname}>
            <Outlet />
          </div>
        </Suspense>
      </main>
    </div>
  );
}
