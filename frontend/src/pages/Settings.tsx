import { useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { ErrorState, LoadingState } from "../components/jobs/States";
import { AiKeysCard } from "../components/settings/AiKeysCard";
import { TelegramCard } from "../components/settings/TelegramCard";
import { Confirm, Page, Switch, Tabs } from "../components/ui";
import { useAuth } from "../hooks/useAuth";
import { useData } from "../hooks/useData";
import { useTheme, type Theme } from "../hooks/useTheme";
import { useToast } from "../hooks/useToast";
import { errorText } from "../services/api";
import {
  fetchPDFConfig,
  resetPDFConfig,
  updatePDFConfig,
  type PDFConfig,
  type PDFConfigUpdate,
} from "../services/pdfConfig";

type Option = [value: string | number, label: string];

const SELECTS: Array<[keyof PDFConfig, string, Option[]]> = [
  [
    "font_family",
    "Letra",
    [
      ["georgia", "Georgia (clásica)"],
      ["times", "Times New Roman (formal)"],
      ["arial", "Arial (moderna)"],
    ],
  ],
  ["font_size_pt", "Tamaño", [10, 11, 12, 14, 16].map((n) => [n, `${n} pt`])],
  [
    "header_style",
    "Encabezado",
    [
      ["classic", "Clásico"],
      ["modern", "Moderno"],
      ["minimal", "Minimalista"],
    ],
  ],
  [
    "max_pages",
    "Máximo de páginas",
    [
      [1, "1"],
      [2, "2 (recomendado)"],
      [3, "3"],
      [0, "Sin límite"],
    ],
  ],
  [
    "section_divider",
    "Línea entre secciones",
    [
      ["line", "Sencilla"],
      ["double", "Doble"],
      ["dots", "Punteada"],
      ["none", "Sin línea"],
    ],
  ],
  [
    "date_format",
    "Fechas",
    [
      ["MMM YYYY", "Mar 2026"],
      ["MMMM YYYY", "Marzo 2026"],
      ["MM/YYYY", "03/2026"],
      ["MM/YY", "03/26"],
      ["YYYY-MM", "2026-03"],
    ],
  ],
  [
    "max_experiences",
    "Experiencias",
    [1, 2, 3, 4, 5].map((n) => [n, `Hasta ${n}`]),
  ],
  ["max_projects", "Proyectos", [1, 2, 3, 4, 5].map((n) => [n, `Hasta ${n}`])],
  [
    "max_bullets",
    "Logros por experiencia",
    [0, 2, 3, 4, 5, 6].map((n) => [n, n ? `Hasta ${n}` : "Todos"]),
  ],
  [
    "profile_length",
    "Resumen",
    [
      ["short", "Corto"],
      ["medium", "Medio"],
      ["full", "Completo"],
    ],
  ],
];

// Las cuatro primeras quedan a la vista; el resto, en "Más opciones".
const MAIN = 4;

const SWITCHES: Array<[keyof PDFConfig, string]> = [
  ["show_soft_skills", "Incluir habilidades blandas"],
  ["show_courses", "Incluir cursos"],
  ["show_languages", "Incluir idiomas"],
  ["show_links", "Incluir LinkedIn, GitHub y portafolio"],
  ["compact_mode", "Diseño compacto"],
  ["ai_rewrite_bullets", "Mejorar la redacción con IA (necesita una clave)"],
];

const SECTIONS: Record<string, string> = {
  summary: "Resumen",
  experience: "Experiencia",
  education: "Educación",
  projects: "Proyectos",
  skills: "Habilidades técnicas",
  soft_skills: "Habilidades blandas",
  languages: "Idiomas",
  other_studies: "Cursos y otros estudios",
  other_knowledge: "Otros conocimientos",
};

function CvSettings() {
  const toast = useToast();
  const config = useData("pdf-config", fetchPDFConfig);
  const [resetting, setResetting] = useState(false);
  if (config.error)
    return <ErrorState message={config.error} onRetry={config.reload} />;
  if (!config.data) return <LoadingState />;
  const value = config.data;

  const save = async (work: Promise<PDFConfig>, next?: PDFConfigUpdate) => {
    if (next) config.setData({ ...value, ...next });
    try {
      config.setData(await work);
      toast("Cambios guardados. Se verán en los próximos PDF.");
    } catch (error) {
      config.setData(value);
      toast(errorText(error), { tone: "error" });
    }
  };
  const set = (patch: PDFConfigUpdate) =>
    void save(updatePDFConfig(patch), patch);
  const order = value.section_order.filter((s) => SECTIONS[s]);
  const hidden = Object.keys(SECTIONS).filter((s) => !order.includes(s));
  const select = ([key, label, options]: (typeof SELECTS)[number]) => (
    <label key={key}>
      {label}
      <select
        className="select"
        value={String(value[key])}
        onChange={(e) =>
          set({
            [key]:
              typeof options[0][0] === "number"
                ? Number(e.target.value)
                : e.target.value,
          })
        }
      >
        {options.map(([id, text]) => (
          <option key={id} value={id}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
  const move = (from: number, to: number) => {
    const next = [...order];
    next.splice(to, 0, ...next.splice(from, 1));
    set({ section_order: next });
  };

  return (
    <section className="card">
      <div className="section-head">
        <div>
          <h2 className="card-title">Tu hoja de vida en PDF</h2>
          <p className="card-sub">Así se ven los PDF que genera la app.</p>
        </div>
        <button
          className="btn btn-ghost btn-sm"
          onClick={() => setResetting(true)}
        >
          Restablecer
        </button>
      </div>
      {resetting && (
        <Confirm
          title="¿Volver al diseño recomendado?"
          text="Se pierden los cambios que hiciste a letra, tamaño, secciones y límites."
          action="Usar el recomendado"
          onConfirm={() => void save(resetPDFConfig())}
          onClose={() => setResetting(false)}
        />
      )}
      <div className="form-grid">{SELECTS.slice(0, MAIN).map(select)}</div>
      <details className="more">
        <summary>Más opciones de diseño y contenido</summary>
        <div className="form-grid form-grid-3">
          {SELECTS.slice(MAIN).map(select)}
        </div>
        <div className="grid-2 cv-settings">
          <div className="switches">
            {SWITCHES.map(([key, label]) => (
              <Switch
                key={key}
                checked={Boolean(value[key])}
                onChange={(on) => set({ [key]: on })}
                label={label}
              />
            ))}
          </div>
          <div>
            <h3>Orden de las secciones</h3>
            <ol className="order">
              {order.map((slug, i) => (
                <li key={slug}>
                  <span>{SECTIONS[slug]}</span>
                  <button
                    className="icon-btn"
                    disabled={i === 0}
                    aria-label={`Subir ${SECTIONS[slug]}`}
                    onClick={() => move(i, i - 1)}
                  >
                    <ArrowUp size={14} />
                  </button>
                  <button
                    className="icon-btn"
                    disabled={i === order.length - 1}
                    aria-label={`Bajar ${SECTIONS[slug]}`}
                    onClick={() => move(i, i + 1)}
                  >
                    <ArrowDown size={14} />
                  </button>
                  <button
                    className="link-btn"
                    onClick={() =>
                      set({ section_order: order.filter((s) => s !== slug) })
                    }
                  >
                    Ocultar
                  </button>
                </li>
              ))}
            </ol>
            {hidden.length > 0 && (
              <p className="hidden-sections">
                Ocultas:{" "}
                {hidden.map((slug) => (
                  <button
                    key={slug}
                    className="btn btn-ghost btn-sm"
                    onClick={() => set({ section_order: [...order, slug] })}
                  >
                    + {SECTIONS[slug]}
                  </button>
                ))}
              </p>
            )}
          </div>
        </div>
      </details>
    </section>
  );
}

const TABS = [
  { id: "cv", label: "Hoja de vida" },
  { id: "alerts", label: "Avisos" },
  { id: "ai", label: "IA" },
  { id: "account", label: "Cuenta" },
] as const;

export default function Settings() {
  const { theme, setTheme } = useTheme();
  const { user, name, logout } = useAuth();
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("cv");
  return (
    <Page title="Ajustes">
      <Tabs
        label="Secciones de ajustes"
        value={tab}
        onChange={setTab}
        options={[...TABS]}
      />
      <div className="tab-panel" key={tab}>
        {tab === "cv" && <CvSettings />}
        {tab === "alerts" && <TelegramCard />}
        {tab === "ai" && <AiKeysCard />}
        {tab === "account" && (
          <section className="card">
            <h2 className="card-title">Apariencia y cuenta</h2>
            <div className="account">
              <label>
                Tema{" "}
                <select
                  className="select"
                  value={theme}
                  onChange={(e) => setTheme(e.target.value as Theme)}
                >
                  <option value="oscuro">Oscuro</option>
                  <option value="claro">Claro</option>
                  <option value="sistema">Como el dispositivo</option>
                </select>
              </label>
              <span className="spacer" />
              <span>
                {name}
                {user?.email && <small className="muted"> {user.email}</small>}
              </span>
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => void logout()}
              >
                Cerrar sesión
              </button>
            </div>
          </section>
        )}
      </div>
    </Page>
  );
}
