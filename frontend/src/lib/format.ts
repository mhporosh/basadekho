import i18n from "../i18n";

const locale = () => (i18n.language === "en" ? "en-BD" : "bn-BD");

export function num(n: number | string | null | undefined): string {
  if (n === null || n === undefined || n === "") return "";
  return new Intl.NumberFormat(locale(), { maximumFractionDigits: 2 }).format(Number(n));
}

/** ৳ ২২,০০০ */
export function taka(n: number | string | null | undefined): string {
  return `৳ ${num(n)}`;
}

export function date(d: string | null | undefined): string {
  if (!d) return "";
  return new Intl.DateTimeFormat(locale(), { day: "numeric", month: "long", year: "numeric" }).format(new Date(d));
}

export function dateTime(d: string | null | undefined): string {
  if (!d) return "";
  return new Intl.DateTimeFormat(locale(), { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(d));
}

export function time(d: string): string {
  return new Intl.DateTimeFormat(locale(), { hour: "numeric", minute: "2-digit" }).format(new Date(d));
}

/** "2026-12" or "2026-12-01" → ডিসেম্বর ২০২৬ */
export function monthLabel(m: string): string {
  const [y, mo] = m.split("-").map(Number);
  return new Intl.DateTimeFormat(locale(), { month: "long", year: "numeric" }).format(new Date(y, mo - 1, 1));
}

export function thisMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function shiftMonth(m: string, by: number): string {
  const [y, mo] = m.split("-").map(Number);
  const d = new Date(y, mo - 1 + by, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function ago(d: string): string {
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(locale(), { numeric: "auto" });
  if (s < 60) return rtf.format(0, "second");
  if (s < 3600) return rtf.format(-Math.floor(s / 60), "minute");
  if (s < 86400) return rtf.format(-Math.floor(s / 3600), "hour");
  if (s < 86400 * 7) return rtf.format(-Math.floor(s / 86400), "day");
  return date(d);
}

export function areaText(path: { name_bn: string; name_en: string }[], depth = 2): string {
  const key = i18n.language === "en" ? "name_en" : "name_bn";
  return path
    .slice(-depth)
    .reverse()
    .map((a) => a[key])
    .join(", ");
}
