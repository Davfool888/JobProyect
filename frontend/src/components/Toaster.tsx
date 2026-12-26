import { useCallback, useRef, useState, type ReactNode } from "react";
import { CircleAlert, CircleCheck, X } from "lucide-react";
import { ToastContext, type ToastOptions } from "../hooks/useToast";

interface Toast extends ToastOptions {
  id: number;
  text: string;
}

export function Toaster({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const timer = useRef(0);
  const show = useCallback((text: string, options: ToastOptions = {}) => {
    window.clearTimeout(timer.current);
    setToast({ ...options, text, id: Date.now() });
    timer.current = window.setTimeout(
      () => setToast(null),
      options.action || options.tone === "error" ? 8000 : 4000,
    );
  }, []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="toast-zone" aria-live="polite">
        {toast && (
          <div key={toast.id} className={`toast toast-${toast.tone ?? "ok"}`}>
            {toast.tone === "error" ? (
              <CircleAlert size={17} />
            ) : (
              <CircleCheck size={17} />
            )}
            <span>{toast.text}</span>
            {toast.action && (
              <button
                className="toast-action"
                onClick={() => {
                  toast.action?.run();
                  setToast(null);
                }}
              >
                {toast.action.label}
              </button>
            )}
            <button
              className="toast-close"
              aria-label="Cerrar aviso"
              onClick={() => setToast(null)}
            >
              <X size={14} />
            </button>
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}
