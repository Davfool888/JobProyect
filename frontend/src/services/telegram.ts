import { api } from "./api";

/** offers: avisa ofertas y permite postularse. info: solo consulta. */
export type TelegramBot = "offers" | "info";

export interface TelegramStatus {
  connected: boolean;
  username: string | null;
  linked_at: string | null;
  valid: boolean;
  error?: string;
  bot_username: string | null;
  has_bot: boolean;
}

export interface TelegramBotSave {
  has_bot: boolean;
  bot_username: string;
  webhook_ok: boolean;
  webhook_error?: string;
  manual_url?: string;
  manual_secret?: string;
}

export interface TelegramLinkStart {
  code: string;
  deep_link: string;
  bot_username: string;
  expires_in_minutes: number;
}

export async function fetchTelegramStatus(
  bot: TelegramBot,
): Promise<TelegramStatus> {
  const { data } = await api.get<TelegramStatus>("/telegram/status", {
    params: { bot },
  });
  return data;
}

export async function startTelegramLink(
  bot: TelegramBot,
): Promise<TelegramLinkStart> {
  const { data } = await api.post<TelegramLinkStart>(
    "/telegram/link/start",
    null,
    { params: { bot } },
  );
  return data;
}

export async function testTelegram(
  bot: TelegramBot,
): Promise<{ message_id: number | null }> {
  const { data } = await api.post("/telegram/test", null, {
    params: { bot },
  });
  return data;
}

export async function saveTelegramBot(
  bot: TelegramBot,
  token: string,
): Promise<TelegramBotSave> {
  const { data } = await api.post<TelegramBotSave>(
    "/telegram/bot",
    { token },
    { params: { bot } },
  );
  return data;
}

export async function removeTelegramBot(bot: TelegramBot): Promise<void> {
  await api.delete("/telegram/bot", { params: { bot } });
}

export async function unlinkTelegram(bot: TelegramBot): Promise<void> {
  await api.delete("/telegram", { params: { bot } });
}
