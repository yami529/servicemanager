import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatStatusOneWord(status?: string | null, fallback = "UNKNOWN") {
  if (!status) return fallback
  const normalized = String(status).replace(/_/g, " ").trim()
  if (!normalized) return fallback
  const first = normalized.split(/\s+/)[0]
  return first.toUpperCase()
}

export function translateStatusOneWord(
  status: string | null | undefined,
  translate: (key: string) => string,
  fallback = "UNKNOWN",
) {
  const oneWord = formatStatusOneWord(status, fallback)
  const key = `common.status.${oneWord.toLowerCase()}`
  const translated = translate(key)
  const label = translated === key ? oneWord : translated
  return label.toUpperCase()
}

export function formatLocalDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getCurrentMonthRange(): { from: string; to: string } {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  return { from: formatLocalDate(start), to: formatLocalDate(end) };
}

