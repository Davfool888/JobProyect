import { useEffect, useEffectEvent, useState } from "react";
import { FileUp } from "lucide-react";
import { ErrorState, LoadingState } from "../components/jobs/States";
import { ProfileSteps } from "../components/profile/ProfileSteps";
import { StructuredProfileManager } from "../components/profile/StructuredProfileManager";
import { Page, Tabs } from "../components/ui";
import { dropData, useData } from "../hooks/useData";
import { useToast } from "../hooks/useToast";
import { errorText } from "../services/api";
import {
  fetchCatalogs,
  fetchFullProfile,
  fetchProfile,
  importPdfApply,
  importPdfPreview,
  saveBothProfiles,
  saveOnLeave,
  type PdfImportResult,
} from "../services/profile";
import type { Profile, RichProfile } from "../types/profile";
import { COLOMBIAN_CITIES } from "../utils/cities";
import { plural } from "../utils/format";
import { TITLES } from "../utils/titles";

const PERSONAL = [
  "full_name",
  "title",
  "location",
  "email",
  "secondary_email",
  "phone",
  "secondary_phone",
  "linkedin",
  "github",
  "portfolio",
] as const;

interface Loaded {
  flat: Profile;
  rich: RichProfile;
}

const loadProfile = async (): Promise<Loaded> => {
  const [flat, rich] = await Promise.all([fetchProfile(), fetchFullProfile()]);
  // Lo que se leyó de la hoja de vida puede estar solo en el detalle.
  const known = Object.fromEntries(
    PERSONAL.map((k) => [k, flat[k] || rich.personal?.[k] || ""]),
  );
  return {
    flat: { ...flat, ...known },
    rich: {
      ...rich,
      experience: withIds(rich.experience),
      education: withIds(rich.education),
      languages: withIds(rich.languages),
      technical_skills: allSkills(rich),
    },
  };
};

/** Lo leído de un PDF puede venir sin id y las tarjetas lo necesitan. */
const withIds = <T extends { id?: string }>(items: T[] | undefined): T[] =>
  (items ?? []).map((item, i) => (item.id ? item : { ...item, id: `e${i}` }));

const lower = (text: string) => text.trim().toLowerCase();

/** Las agrupadas (Bases de datos, BI…) y las sueltas, en una sola lista. */
function allSkills(rich: RichProfile): string[] {
  const all = [
    ...Object.values(rich.skills ?? {}).flat(),
    ...(rich.technical_skills ?? []),
  ];
  return [...new Map(all.map((s) => [lower(s), s] as const)).values()];
}

/** De vuelta: cada una conserva su grupo y las nuevas quedan sueltas. */
function splitSkills(rich: RichProfile) {
  const keep = new Set(rich.technical_skills.map(lower));
  const skills = Object.fromEntries(
    Object.entries(rich.skills ?? {}).map(([group, items]) => [
      group,
      items.filter((s) => keep.has(lower(s))),
    ]),
  );
  const grouped = new Set(Object.values(skills).flat().map(lower));
  return {
    skills,
    technical_skills: rich.technical_skills.filter(
      (s) => !grouped.has(lower(s)),
    ),
  };
}

// El nombre y el cargo los iguala el servidor; el contacto va explícito
// para que un dato borrado también salga de la hoja de vida.
const CONTACT = PERSONAL.slice(3);

function BasicProfile({
  loaded,
  step,
  onStep,
  onSaved,
}: {
  loaded: Loaded;
  step: number;
  onStep: (step: number) => void;
  onSaved: () => Promise<void>;
}) {
  const toast = useToast();
  const catalogs = useData("catalogs", fetchCatalogs).data;
  const [flat, setFlat] = useState(loaded.flat);
  const [rich, setRich] = useState(loaded.rich);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const patchRich = (patch: Partial<RichProfile>) => {
    setRich((r) => ({ ...r, ...patch }));
    setDirty(true);
  };

  const save = () =>
    saveBothProfiles(
      flat,
      Object.fromEntries(CONTACT.map((k) => [k, flat[k] ?? ""])),
      {
        experience: rich.experience,
        education: rich.education,
        languages: rich.languages,
        ...splitSkills(rich),
        years_experience: rich.years_experience,
        professional_summary: rich.professional_summary,
      },
    );

  // Salir a otra página guarda lo que quedó a medias.
  const leave = useEffectEvent(() => {
    if (!dirty) return;
    const work = save();
    saveOnLeave(work);
    dropData("profile");
    work.then(
      () => toast("Guardamos los cambios de tu perfil."),
      () =>
        toast("No pudimos guardar los últimos cambios de tu perfil.", {
          tone: "error",
        }),
    );
  });
  useEffect(() => () => leave(), []);

  // Cerrar la pestaña no da tiempo de guardar: el navegador pregunta.
  useEffect(() => {
    if (!dirty) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [dirty]);

  const submit = async () => {
    setSaving(true);
    setError(null);
    try {
      await save();
      setDirty(false);
      toast("Perfil guardado.");
      await onSaved();
      return true;
    } catch (e) {
      setError(errorText(e));
      setSaving(false);
      return false;
    }
  };

  return (
    <ProfileSteps
      step={step}
      onStep={onStep}
      current={flat}
      set={(patch) => {
        setFlat((f) => ({ ...f, ...patch }));
        setDirty(true);
      }}
      rich={{
        technical_skills: rich.technical_skills ?? [],
        years_experience: rich.years_experience ?? null,
        professional_summary: rich.professional_summary ?? "",
      }}
      setRich={patchRich}
      submit={submit}
      saveError={error}
      saving={saving}
      dirty={dirty}
      titleOptions={catalogs?.professional_titles.map((t) => t.label) ?? TITLES}
      cityOptions={catalogs?.cities.map((c) => c.label) ?? COLOMBIAN_CITIES}
      experiences={rich.experience ?? []}
      setExperiences={(experience) => patchRich({ experience })}
      education={rich.education ?? []}
      setEducation={(education) => patchRich({ education })}
      languages={rich.languages ?? []}
      setLanguages={(languages) => patchRich({ languages })}
    />
  );
}

function ImportCv({ onApplied }: { onApplied: () => Promise<void> }) {
  const toast = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<PdfImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const attempt = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const found = preview?.profile;
  return (
    <section className="card import">
      <div>
        <h2 className="card-title">Llénalo desde tu hoja de vida</h2>
        <p className="card-sub">
          Sube tu PDF y revisa lo que leímos antes de aplicarlo. Lo que tu PDF
          no traiga se queda como está.
        </p>
      </div>
      <label className={`btn btn-ghost${busy ? " disabled" : ""}`}>
        {busy ? <span className="spinner" /> : <FileUp />}
        {busy ? "Leyendo…" : "Subir PDF"}
        <input
          type="file"
          accept="application/pdf,.pdf"
          className="sr-only"
          disabled={busy}
          onChange={(e) => {
            const picked = e.target.files?.[0];
            e.target.value = "";
            if (!picked) return;
            setFile(picked);
            setPreview(null);
            void attempt(async () =>
              setPreview(await importPdfPreview(picked)),
            );
          }}
        />
      </label>
      {error && <ErrorState message={error} />}
      {found && file && (
        <div className="import-result">
          <p>
            En <strong>{file.name}</strong> encontramos{" "}
            {[
              plural(
                found.experience?.length ?? 0,
                "experiencia",
                "experiencias",
              ),
              plural(found.education?.length ?? 0, "estudio", "estudios"),
              plural(found.certifications?.length ?? 0, "curso", "cursos"),
              plural(found.projects?.length ?? 0, "proyecto", "proyectos"),
              plural(found.languages?.length ?? 0, "idioma", "idiomas"),
            ].join(", ")}
            .
          </p>
          {preview.warnings.length > 0 && (
            <ul>
              {preview.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
          <button
            className="btn btn-primary btn-sm"
            disabled={busy}
            onClick={() =>
              void attempt(async () => {
                await importPdfApply(file);
                setPreview(null);
                toast("Perfil actualizado con tu hoja de vida.");
                await onApplied();
              })
            }
          >
            Aplicar a mi perfil
          </button>
        </div>
      )}
    </section>
  );
}

export default function ProfilePage() {
  const profile = useData("profile", loadProfile);
  const [tab, setTab] = useState<"basic" | "detail">("basic");
  const [step, setStep] = useState(0);
  const [revision, setRevision] = useState(0);
  const refresh = async () => {
    profile.setData(await loadProfile());
    setRevision((r) => r + 1);
  };

  return (
    <Page
      title="Mi perfil"
      subtitle="Lo que pongas aquí define tu coincidencia y llena cada hoja de vida."
    >
      <ImportCv onApplied={refresh} />
      <Tabs
        label="Nivel de detalle"
        value={tab}
        onChange={setTab}
        options={[
          { id: "basic", label: "Paso a paso" },
          { id: "detail", label: "Detalle, proyectos y cursos" },
        ]}
      />
      {profile.error && (
        <ErrorState message={profile.error} onRetry={profile.reload} />
      )}
      {profile.loading && <LoadingState label="Cargando tu perfil…" />}
      {profile.data &&
        (tab === "basic" ? (
          <BasicProfile
            key={revision}
            loaded={profile.data}
            step={step}
            onStep={setStep}
            onSaved={refresh}
          />
        ) : (
          <StructuredProfileManager
            key={revision}
            onSaved={() => void refresh()}
          />
        ))}
    </Page>
  );
}
