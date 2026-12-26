/** El servidor guarda en UTC sin marcarlo: se interpreta como UTC. */
export function parseDate(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const zoned = /[zZ]|[+-]\d\d:?\d\d$/.test(iso) || iso.length <= 10;
  const date = new Date(zoned ? iso : `${iso}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function shortDate(iso: string | null | undefined): string {
  return (
    parseDate(iso)?.toLocaleDateString("es-CO", {
      day: "numeric",
      month: "short",
    }) ?? ""
  );
}

export function timeAgo(iso: string | null | undefined): string {
  const date = parseDate(iso);
  if (!date) return "";
  const minutes = Math.round((Date.now() - date.getTime()) / 60000);
  if (minutes < 1) return "ahora mismo";
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;
  const days = Math.round(hours / 24);
  if (days === 1) return "ayer";
  if (days < 30) return `hace ${days} días`;
  return shortDate(iso);
}

export function timeUntil(iso: string | null | undefined): string {
  const date = parseDate(iso);
  if (!date) return "";
  const minutes = Math.round((date.getTime() - Date.now()) / 60000);
  if (minutes <= 1) return "en un momento";
  if (minutes < 60) return `en ${minutes} min`;
  const hours = Math.round(minutes / 60);
  return hours < 24 ? `en ${hours} h` : `en ${Math.round(hours / 24)} días`;
}

/** 90 -> "cada 90 minutos"; 120 -> "cada 2 horas". */
export function everyText(minutes: number): string {
  const [n, one, many] =
    minutes % 1440 === 0
      ? [minutes / 1440, "día", "días"]
      : minutes % 60 === 0
        ? [minutes / 60, "hora", "horas"]
        : [minutes, "minuto", "minutos"];
  return n === 1 ? `cada ${one}` : `cada ${n} ${many}`;
}

export const plural = (n: number, one: string, many: string): string =>
  `${n.toLocaleString("es-CO")} ${n === 1 ? one : many}`;
