import { useEffect, useState } from "react";
import { Inbox, TriangleAlert } from "lucide-react";

export function EmptyState({
  title,
  hint,
  action,
  icon,
}: {
  title: string;
  hint?: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
}) {
  return (
    <div className="state-box">
      {icon ?? <Inbox />}
      <h3>{title}</h3>
      {hint && <p>{hint}</p>}
      {action}
    </div>
  );
}

const SLOW_AFTER = 6000;

export function LoadingState({ label = "Cargando…" }: { label?: string }) {
  // El servidor se duerme sin visitas: la espera larga se explica.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), SLOW_AFTER);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <div className="loading" role="status">
      <p>
        <span className="spinner" />
        {label}
      </p>
      {slow && (
        <p className="loading-slow">
          El servidor se está despertando. La primera carga puede tardar cerca
          de un minuto; las siguientes son rápidas.
        </p>
      )}
      <div className="skeleton" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="alert-error alert-row" role="alert">
      <TriangleAlert size={16} />
      <span>{message}</span>
      {onRetry && (
        <button className="btn btn-ghost btn-sm" onClick={onRetry}>
          Reintentar
        </button>
      )}
    </div>
  );
}
