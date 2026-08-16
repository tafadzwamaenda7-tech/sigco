export function fmtPrice(v: number, digits: number): string {
  return Number.isFinite(v) ? v.toFixed(digits) : "—";
}

export function pad(n: number): string {
  return String(n).padStart(2, "0");
}

export function fmtClock(t: number): string {
  const d = new Date(t);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

export function fmtSignalTime(t: number): string {
  const d = new Date(t);
  return `${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:00`;
}

export function fmtAxis(t: number, style: "hour" | "minute" | "day" = "hour"): string {
  const d = new Date(t);
  const date = `${pad(d.getUTCMonth() + 1)}/${pad(d.getUTCDate())}`;
  if (style === "day") return date;
  if (style === "minute") return `${date} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
  return `${date} ${pad(d.getUTCHours())}:00`;
}

export function changeSince(quote: number, series: { c: number }[]): number {
  const prevClose = series[series.length - 2]?.c ?? 0;
  return quote > 0 && prevClose > 0 ? quote - prevClose : 0;
}
