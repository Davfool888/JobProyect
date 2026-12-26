import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Plus, X } from "lucide-react";

export function Page({
  title,
  subtitle,
  actions,
  children,
  narrow,
}: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  narrow?: boolean;
}) {
  useEffect(() => {
    document.title = `${title} · Job Agent`;
  }, [title]);
  return (
    <div className={`content${narrow ? " content-narrow" : ""}`}>
      <header className="page-head">
        <div>
          <h1>{title}</h1>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {actions && <div className="page-actions">{actions}</div>}
      </header>
      {children}
    </div>
  );
}

/** Porcentaje de coincidencia: anillo + número. */
export function Match({
  score,
  size = 52,
  estimated,
}: {
  score: number | null;
  size?: number;
  estimated?: boolean;
}) {
  if (score === null) return null;
  const value = Math.round(score);
  const tone = value >= 70 ? "high" : value >= 45 ? "mid" : "low";
  const label = `${value} % de coincidencia${estimated ? ", estimada: la oferta trae poca información" : ""}`;
  return (
    <div
      className={`match match-${tone}`}
      style={{ width: size, height: size }}
      role="img"
      aria-label={label}
      title={label}
    >
      <svg viewBox="0 0 36 36" aria-hidden="true">
        <circle className="match-track" cx="18" cy="18" r="15.5" />
        <circle
          className="match-value"
          cx="18"
          cy="18"
          r="15.5"
          pathLength={100}
          strokeDasharray={`${value} 100`}
        />
      </svg>
      <span style={{ fontSize: size * 0.27 }}>
        {estimated && "~"}
        {value}%
      </span>
    </div>
  );
}

/** Panel lateral (en celular ocupa la pantalla). */
export function Sheet({
  title,
  onClose,
  children,
  footer,
  wide,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    // <dialog> trae foco atrapado, Escape y fondo inerte.
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`sheet${wide ? " sheet-wide" : ""}`}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        // Un panel abierto desde otro solo se cierra a sí mismo.
        e.stopPropagation();
        onClose();
      }}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      <div className="sheet-body">
        <header className="sheet-head">
          <h2 id={titleId}>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Cerrar">
            <X size={18} />
          </button>
        </header>
        <div className="sheet-content">{children}</div>
        {footer && <footer className="sheet-foot">{footer}</footer>}
      </div>
    </dialog>
  );
}

export function Tabs<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (value: T) => void;
  options: Array<{ id: T; label: string; count?: number }>;
  label: string;
}) {
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="tab"
          aria-selected={o.id === value}
          className={o.id === value ? "tab active" : "tab"}
          onClick={() => onChange(o.id)}
        >
          {o.label}
          {o.count !== undefined && <span className="tab-count">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** Lista de textos cortos: Enter o coma agrega, la X quita. */
export function TermInput({
  values,
  onChange,
  placeholder,
  label,
  suggestions = [],
  disabled,
}: {
  values: string[];
  onChange: (values: string[]) => void;
  placeholder?: string;
  label: string;
  suggestions?: string[];
  disabled?: boolean;
}) {
  const [text, setText] = useState("");
  const listId = useId();
  const has = (term: string) =>
    values.some((v) => v.toLowerCase() === term.toLowerCase());
  const add = () => {
    const terms = text
      .split(",")
      .map((t) => t.trim())
      .filter((t) => t.length > 1 && !has(t));
    if (terms.length) onChange([...values, ...new Set(terms)]);
    setText("");
  };
  return (
    <div className="terms">
      {values.length > 0 && (
        <div className="term-list">
          {values.map((value) => (
            <span className="term" key={value}>
              {value}
              <button
                type="button"
                disabled={disabled}
                aria-label={`Quitar ${value}`}
                onClick={() => onChange(values.filter((v) => v !== value))}
              >
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="term-add">
        <input
          className="input"
          value={text}
          disabled={disabled}
          aria-label={label}
          placeholder={placeholder}
          list={suggestions.length ? listId : undefined}
          onChange={(e) => setText(e.target.value)}
          onBlur={add}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              add();
            }
          }}
        />
        <button
          type="button"
          className="btn btn-ghost"
          disabled={disabled || !text.trim()}
          onClick={add}
          aria-label="Agregar"
        >
          <Plus size={15} />
        </button>
        {suggestions.length > 0 && (
          <datalist id={listId}>
            {suggestions.slice(0, 300).map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        )}
      </div>
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  disabled?: boolean;
}) {
  return (
    <label className="switch">
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="switch-track" aria-hidden="true" />
      <span>{label}</span>
    </label>
  );
}
