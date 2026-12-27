import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Plus, X } from "lucide-react";

export function Page({
  title,
  subtitle,
  actions,
  children,
  deck,
}: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  /** Ancho de la baraja de ofertas. */
  deck?: boolean;
}) {
  useEffect(() => {
    document.title = `${title} · Job Agent`;
  }, [title]);
  return (
    <div className={`content${deck ? " content-deck" : ""}`}>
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

/** Pregunta corta antes de algo que cuesta deshacer. */
export function Confirm({
  title,
  text,
  action,
  danger,
  onConfirm,
  onClose,
}: {
  title: string;
  text?: string;
  action: string;
  danger?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="confirm"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      <div className="confirm-body">
        <h2 id={titleId}>{title}</h2>
        {text && <p>{text}</p>}
        <div className="confirm-actions">
          <button className="btn btn-ghost" onClick={onClose}>
            Cancelar
          </button>
          <button
            className={danger ? "btn btn-danger" : "btn btn-primary"}
            onClick={() => {
              onClose();
              onConfirm();
            }}
          >
            {action}
          </button>
        </div>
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
  const ref = useRef<HTMLDivElement>(null);
  // En pantallas angostas la pestaña elegida siempre queda a la vista.
  useEffect(() => {
    const box = ref.current;
    const tab = box?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (box && tab)
      box.scrollLeft = tab.offsetLeft - (box.clientWidth - tab.offsetWidth) / 2;
  }, [value]);
  const byKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const at = options.findIndex((o) => o.id === value);
    const next = (at + step + options.length) % options.length;
    onChange(options[next].id);
    ref.current?.querySelectorAll<HTMLElement>("[role=tab]")[next]?.focus();
  };
  return (
    <div
      className="tabs"
      role="tablist"
      aria-label={label}
      ref={ref}
      onKeyDown={byKey}
    >
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="tab"
          aria-selected={o.id === value}
          tabIndex={o.id === value ? 0 : -1}
          className={o.id === value ? "tab active" : "tab"}
          onClick={() => onChange(o.id)}
        >
          {o.label}
          {o.count !== undefined && (
            <span className="tab-count">{o.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}

/** Lista de textos cortos: Enter o coma agrega, la X quita. */
const TERMS_SHOWN = 12;

export function TermInput({
  values,
  onChange,
  placeholder,
  label,
  suggestions = [],
  quick = [],
  disabled,
}: {
  values: string[];
  onChange: (values: string[]) => void;
  placeholder?: string;
  label: string;
  suggestions?: string[];
  /** Las más comunes, para agregarlas con un toque. */
  quick?: string[];
  disabled?: boolean;
}) {
  const [text, setText] = useState("");
  const [all, setAll] = useState(false);
  const shown = all ? values : values.slice(-TERMS_SHOWN);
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
          {shown.map((value) => (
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
          {values.length > TERMS_SHOWN && (
            <button
              type="button"
              className="link-btn"
              onClick={() => setAll((v) => !v)}
            >
              {all ? "Ver menos" : `Ver las ${values.length}`}
            </button>
          )}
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
      {quick.some((q) => !has(q)) && (
        <div className="chips-row">
          {quick
            .filter((q) => !has(q))
            .map((q) => (
              <button
                key={q}
                type="button"
                className="pick pick-add"
                disabled={disabled}
                onClick={() => onChange([...values, q])}
              >
                <Plus size={14} /> {q}
              </button>
            ))}
        </div>
      )}
    </div>
  );
}

/** Una sola opción entre pocas, a un toque. */
export function ChoiceChips<T extends string | number>({
  value,
  options,
  onChange,
  label,
  children,
}: {
  value: T | null;
  options: Array<[value: T, label: string]>;
  onChange: (value: T | null) => void;
  label: string;
  children?: ReactNode;
}) {
  return (
    <div className="chips-row" role="group" aria-label={label}>
      {options.map(([id, text]) => (
        <button
          key={id}
          type="button"
          className="pick"
          aria-pressed={id === value}
          onClick={() => onChange(id === value ? null : id)}
        >
          {text}
        </button>
      ))}
      {children}
    </div>
  );
}

/** Un número que sube desde cero la primera vez que se ve. */
export function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const start = from.current;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const began = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = still ? 1 : Math.min(1, Math.max(0, now - began) / 700);
      const next = Math.round(start + (value - start) * (1 - (1 - t) ** 3));
      from.current = next;
      setShown(next);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <>{shown.toLocaleString("es-CO")}</>;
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
