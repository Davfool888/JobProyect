import { useEffect, useState, type ReactNode } from "react";
import { useData } from "../../hooks/useData";
import { errorText } from "../../services/api";
import {
  fetchTelegramStatus,
  removeTelegramBot,
  saveTelegramBot,
  startTelegramLink,
  testTelegram,
  unlinkTelegram,
  type TelegramBot,
  type TelegramLinkStart,
} from "../../services/telegram";

const BOTS: { id: TelegramBot; title: string; text: string }[] = [
  {
    id: "offers",
    title: "Bot de ofertas",
    text: "Te avisa lo que encuentran tus búsquedas automáticas. Al tocar Postularme te manda la hoja de vida adaptada, las respuestas y el enlace; el envío final lo haces en el portal.",
  },
  {
    id: "info",
    title: "Bot de consulta",
    text: "Responde con tus postulaciones, su estado y tus estadísticas. No cambia nada.",
  },
];

/** Los dos bots de cada persona: crear, conectar, probar y quitar. */
export function TelegramCard() {
  return (
    <div className="card">
      <h2 className="card-title">Tus bots de Telegram</h2>
      <p className="card-sub">
        Funcionan aunque cierres esta página. Crea cada uno en{" "}
        <a href="https://t.me/BotFather" target="_blank" rel="noreferrer">
          @BotFather
        </a>{" "}
        con el comando <code>/newbot</code> y pega aquí el token que te da. Se
        guarda cifrado: no lo compartas ni lo subas a GitHub.
      </p>
      {BOTS.map((bot) => (
        <BotBox key={bot.id} {...bot} />
      ))}
    </div>
  );
}

function BotBox({ id, title, text }: (typeof BOTS)[number]) {
  const {
    data: status,
    error: loadError,
    reload,
  } = useData(`telegram-${id}`, () => fetchTelegramStatus(id));
  const [link, setLink] = useState<TelegramLinkStart | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [token, setToken] = useState("");
  const [manual, setManual] = useState<{ url: string; secret: string } | null>(
    null,
  );
  const waiting = Boolean(link && status && !status.connected);

  // Mientras la persona toca "Iniciar" en Telegram, se revisa solo.
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(reload, 4000);
    return () => clearInterval(timer);
  }, [waiting, reload]);

  const run = async (action: () => Promise<string | null>) => {
    setBusy(true);
    setError(null);
    setOk(null);
    try {
      setOk(await action());
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const save = () =>
    run(async () => {
      setManual(null);
      const saved = await saveTelegramBot(id, token.trim());
      setToken("");
      reload();
      if (saved.webhook_ok) {
        setLink(await startTelegramLink(id));
        return null;
      }
      if (saved.manual_url && saved.manual_secret) {
        setManual({ url: saved.manual_url, secret: saved.manual_secret });
        return `@${saved.bot_username} quedó guardado. Solo responde cuando la app está publicada.`;
      }
      throw new Error(
        `@${saved.bot_username} quedó guardado, pero Telegram no aceptó la conexión: ${saved.webhook_error ?? "inténtalo de nuevo"}`,
      );
    });

  const connect = () =>
    run(async () => {
      setLink(await startTelegramLink(id));
      return null;
    });

  const test = () =>
    run(async () => {
      await testTelegram(id);
      return "Revisa tu Telegram: debió llegarte un mensaje de prueba.";
    });

  const forget = (question: string, action: () => Promise<void>) => {
    if (!confirm(question)) return;
    void run(async () => {
      await action();
      setLink(null);
      setManual(null);
      reload();
      return null;
    });
  };

  const button = (label: string, onClick: () => void, main = false) => (
    <button
      type="button"
      className={`btn btn-sm ${main ? "btn-primary" : "btn-ghost"}`}
      disabled={busy}
      onClick={onClick}
    >
      {label}
    </button>
  );
  const removeBot = button("Quitar bot", () =>
    forget("¿Quitar este bot? Se borra su token y deja de responder.", () =>
      removeTelegramBot(id),
    ),
  );

  let body: ReactNode;
  if (!status) {
    body = !loadError && <p className="card-sub">Cargando estado…</p>;
  } else if (!status.has_bot) {
    body = (
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <input
          type="password"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder="Pega aquí el token de BotFather"
          className="input"
          aria-label={`Token del ${title.toLowerCase()}`}
          autoComplete="off"
          style={{ flex: "1 1 220px", minWidth: 0 }}
        />
        <button
          type="submit"
          className="btn btn-primary btn-sm"
          disabled={busy || !token.trim()}
        >
          {busy ? "Comprobando…" : "Guardar bot"}
        </button>
      </form>
    );
  } else if (!status.connected) {
    body = (
      <>
        <p>
          <strong>@{status.bot_username}</strong> está guardado.{" "}
          {link
            ? `Ábrelo y toca Iniciar. El enlace vence en ${link.expires_in_minutes} minutos y esta página se actualiza sola.`
            : "Falta conectarlo con tu chat."}
        </p>
        <div className="row">
          {link ? (
            <a
              className="btn btn-primary btn-sm"
              href={link.deep_link}
              target="_blank"
              rel="noreferrer"
            >
              Abrir bot en Telegram
            </a>
          ) : (
            button("Conectar Telegram", () => void connect(), true)
          )}
          {removeBot}
        </div>
      </>
    );
  } else {
    body = (
      <>
        <p>
          <strong>@{status.bot_username}</strong>{" "}
          {status.valid ? (
            <span style={{ color: "var(--success)" }}>conectado</span>
          ) : (
            <span style={{ color: "var(--danger)" }}>
              no puede escribirte. Si lo bloqueaste, desbloquéalo y vuelve a
              conectarlo.
            </span>
          )}
        </p>
        <div className="row">
          {button("Probar", () => void test())}
          {button("Desconectar chat", () =>
            forget("¿Desconectar este chat? El bot dejará de escribirte.", () =>
              unlinkTelegram(id),
            ),
          )}
          {removeBot}
        </div>
      </>
    );
  }

  return (
    <section
      style={{
        borderTop: "1px solid var(--border)",
        paddingTop: 16,
        marginTop: 16,
      }}
    >
      <h3>{title}</h3>
      <p className="card-sub">{text}</p>
      {(error ?? loadError) && (
        <p role="alert" style={{ color: "var(--danger)" }}>
          {error ?? loadError}
        </p>
      )}
      {ok && (
        <p role="status" style={{ color: "var(--success)" }}>
          {ok}
        </p>
      )}
      {body}
      {manual && (
        <p className="card-sub" style={{ overflowWrap: "anywhere" }}>
          Este servidor no tiene dirección pública. Para probarlo así, registra
          el webhook a mano: <code>{manual.url}</code> con el secreto{" "}
          <code>{manual.secret}</code>
        </p>
      )}
    </section>
  );
}
