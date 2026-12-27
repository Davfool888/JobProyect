import { useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { Check, FileText, Radar, X } from "lucide-react";
import { Brand } from "../components/Brand";
import { ErrorState, LoadingState } from "../components/jobs/States";
import { Match } from "../components/ui";
import { useAuth } from "../hooks/useAuth";
import {
  isAuthConfigured,
  signInError,
  signInGoogle,
  signInGuest,
} from "../lib/firebase";

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">
      <path fill="#FFC107" d="M43.600 20.100H42V20H24v8h11.300c-1.600 4.700-6.100 8-11.300 8a12 12 0 1 1 7.900-21l5.700-5.700A20 20 0 1 0 44 24c0-1.300-.100-2.600-.400-3.900z" />
      <path fill="#FF3D00" d="m6.300 14.700 6.600 4.800A12 12 0 0 1 31.900 15l5.700-5.700A20 20 0 0 0 6.300 14.700z" />
      <path fill="#4CAF50" d="M24 44c5.200 0 9.900-2 13.400-5.200l-6.200-5.200A12 12 0 0 1 12.700 28l-6.500 5A20 20 0 0 0 24 44z" />
      <path fill="#1976D2" d="M43.600 20.100H24v8h11.300a12 12 0 0 1-4.100 5.500l6.200 5.200C37 39.200 44 34 44 24c0-1.300-.100-2.600-.400-3.900z" />
    </svg>
  );
}

export function Login() {
  const { user, loading } = useAuth();
  const location = useLocation();
  const [busy, setBusy] = useState<"google" | "guest" | null>(null);
  const [error, setError] = useState("");
  const from = (location.state as { from?: string } | null)?.from ?? "/inicio";

  if (loading) return <LoadingState label="Abriendo…" />;
  if (user) return <Navigate to={from} replace />;

  const enter = async (kind: "google" | "guest") => {
    setBusy(kind);
    setError("");
    try {
      await (kind === "google" ? signInGoogle() : signInGuest());
    } catch (e) {
      setError(signInError(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="login">
      <section className="login-form">
        <Brand />
        <div className="login-main">
          <h1>Encuentra trabajo sin buscar todo el día</h1>
          <p>
            Reunimos las ofertas de los portales de empleo de Colombia, te
            decimos cuáles van con tu perfil y dejamos lista tu hoja de vida
            para cada una.
          </p>
          {error && <ErrorState message={error} />}
          {isAuthConfigured ? (
            <>
              <button
                className="google-btn"
                disabled={busy !== null}
                onClick={() => void enter("google")}
              >
                {busy === "google" ? <span className="spinner" /> : <GoogleMark />}
                Continuar con Google
              </button>
              <p className="login-small">
                Si es tu primera vez, la cuenta se crea sola. Solo usamos tu
                nombre y tu correo.
              </p>
              <button
                className="btn btn-ghost demo-btn"
                disabled={busy !== null}
                onClick={() => void enter("guest")}
              >
                {busy === "guest"
                  ? "Abriendo la demostración…"
                  : "Probar con datos de ejemplo"}
              </button>
            </>
          ) : (
            <ErrorState message="El inicio de sesión todavía no está configurado en esta instalación." />
          )}
        </div>
      </section>
      <section className="login-art" aria-hidden="true">
        <div className="art-stack">
          <div className="art-card art-back" />
          <div className="art-card art-mid" />
          <div className="art-card">
            <div className="swipe-top">
              <div>
                <strong>Ejemplo de oferta</strong>
                <small>Tu ciudad · Híbrido</small>
              </div>
              <Match score={86} size={58} />
            </div>
            <div className="art-lines">
              <i /> <i /> <i />
            </div>
            <div className="art-actions">
              <span className="round round-no">
                <X />
              </span>
              <span className="round round-yes">
                <Check />
              </span>
            </div>
          </div>
        </div>
        <ul>
          <li>
            <Radar /> Búsquedas automáticas cada cuanto tú digas
          </li>
          <li>
            <FileText /> Un PDF adaptado para cada postulación
          </li>
        </ul>
      </section>
    </div>
  );
}
