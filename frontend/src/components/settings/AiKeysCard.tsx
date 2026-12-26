import { useState } from "react";
import {
  aiStatusLabel,
  deleteAiKey,
  fetchAiStatus,
  saveAiKey,
} from "../../services/aiKeys";
import { useData } from "../../hooks/useData";
import { errorText } from "../../services/api";

function badgeColor(status: string): string {
  if (status === "disponible") return "var(--success)";
  if (status === "cuota_agotada" || status === "no_configurado") return "var(--text-muted)";
  return "var(--danger)";
}

/** Keys propias por proveedor (cuota del usuario, nunca global).
 * Jamas muestra valores de keys: solo estado + guardar/borrar.
 */
export function AiKeysCard() {
  const { data: rows, error: loadError, reload } = useData("ai-keys", fetchAiStatus);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const save = async (provider: string) => {
    const key = (inputs[provider] ?? "").trim();
    if (!key) {
      setError("Pega primero la clave.");
      return;
    }
    setBusy(provider);
    setError(null);
    setOk(null);
    try {
      await saveAiKey(provider, key);
      setInputs((m) => ({ ...m, [provider]: "" }));
      reload();
      setOk("Clave guardada y verificada.");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const remove = async (provider: string) => {
    if (!confirm("¿Borrar esta clave?")) return;
    setBusy(provider);
    setError(null);
    setOk(null);
    try {
      await deleteAiKey(provider);
      reload();
      setOk("Clave eliminada.");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="card">
      <h2 className="card-title">Inteligencia artificial (opcional)</h2>
      <p className="card-sub">
        Sin esto la app ya adapta tu hoja de vida. Si agregas la clave de un
        proveedor, además mejora la redacción del resumen. La clave se guarda
        cifrada y solo la usa tu cuenta.
      </p>
      {(error ?? loadError) && (
        <p style={{ color: "var(--danger)", fontSize: 13 }}>{error ?? loadError}</p>
      )}
      {ok && (
        <p style={{ color: "var(--success)", fontSize: 13 }}>{ok}</p>
      )}
      {!rows ? (
        <p className="card-sub">Cargando proveedores…</p>
      ) : (
        rows.map((r) => (
          <div
            key={r.id}
            style={{
              border: "1px solid var(--border)",
              borderRadius: 8,
              padding: 10,
              marginBottom: 8,
              opacity:
                r.configured && r.status !== "disponible" ? 0.75 : 1,
            }}
          >
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <strong>{r.label}</strong>
              <span className="card-sub">· {r.model}</span>
              <span style={{ color: badgeColor(r.status), fontSize: 12.5 }}>
                ● {r.configured ? aiStatusLabel(r.status) : "sin configurar"}
              </span>
              {r.configured && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ marginLeft: "auto" }}
                  disabled={busy === r.id}
                  onClick={() => void remove(r.id)}
                >
                  Borrar clave
                </button>
              )}
            </div>
            <p className="card-sub" style={{ margin: "6px 0" }}>
              {r.key_help}
              {r.configured && r.detail ? ` — ${r.detail}` : ""}
            </p>
            <div style={{ display: "flex", gap: 6 }}>
              <input
                className="input"
                type="password"
                style={{ flex: 1 }}
                value={inputs[r.id] ?? ""}
                disabled={busy === r.id}
                onChange={(e) =>
                  setInputs((m) => ({ ...m, [r.id]: e.target.value }))
                }
                placeholder={
                  r.configured
                    ? "Pega otra clave para reemplazarla"
                    : "Pega aquí tu clave"
                }
                autoComplete="off"
              />
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={busy === r.id}
                onClick={() => void save(r.id)}
              >
                {busy === r.id ? "Verificando…" : "Guardar"}
              </button>
            </div>
          </div>
        ))
      )}
    </div>
  );
}
