/** Dinheiro em centavos inteiros. Não há ponto flutuante em valor. */

export const SCHEMA = 1;

const MESES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

export function createId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function todayISO(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function splitISO(iso) {
  const [year, month, day] = iso.split("-").map(Number);
  return { year, month, day };
}

export function periodOf(iso) {
  return iso.slice(0, 7);
}

export function monthPeriod(year, month) {
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function daysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}

export function lastDay(period) {
  const [year, month] = period.split("-").map(Number);
  return `${period}-${String(daysInMonth(year, month)).padStart(2, "0")}`;
}

export function clampDay(year, month, day) {
  const last = daysInMonth(year, month);
  const d = Math.min(Math.max(1, day), last);
  return `${monthPeriod(year, month)}-${String(d).padStart(2, "0")}`;
}

export function addMonths(iso, count) {
  const { year, month, day } = splitISO(iso);
  const base = (year * 12 + (month - 1)) + count;
  const y = Math.floor(base / 12);
  const m = (base % 12) + 1;
  return clampDay(y, m, day);
}

/** Dias que ainda restam no mês, incluindo hoje. No último dia vale 1. */
export function daysRemaining(iso) {
  const { year, month, day } = splitISO(iso);
  return Math.max(1, daysInMonth(year, month) - day + 1);
}

export function formatMoney(cents) {
  const value = Number(cents) || 0;
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(Math.trunc(value));
  const inteiro = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, "0");
  const grouped = String(inteiro).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${sign}R$ ${grouped},${frac}`;
}

export function formatDate(iso) {
  if (!iso || iso.length < 10) return "";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

export function formatMonth(period) {
  const [year, month] = period.split("-").map(Number);
  return `${MESES[month - 1]} de ${year}`;
}

export function monthName(period) {
  const month = Number(period.slice(5, 7));
  return MESES[month - 1];
}

/** Aceita 18,50, 18.50, 1.234,56 e R$ 18,50. Zero só quando permitido. */
export function parseMoney(text, { allowZero = false } = {}) {
  if (text == null) return null;
  let raw = String(text).trim().replace(/\s/g, "").replace(/^R\$/i, "");
  if (!raw) return null;
  if (raw.includes(",")) raw = raw.replace(/\./g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) return null;
  const [inteiro, frac = ""] = raw.split(".");
  const cents = Number(inteiro) * 100 + Number((frac + "00").slice(0, 2));
  if (!Number.isSafeInteger(cents)) return null;
  if (cents < 0) return null;
  if (cents === 0 && !allowZero) return null;
  return cents;
}

export function shiftPeriod(period, delta) {
  const [year, month] = period.split("-").map(Number);
  const base = year * 12 + (month - 1) + delta;
  const y = Math.floor(base / 12);
  const m = (base % 12) + 1;
  return monthPeriod(y, m);
}

export function compareISO(a, b) {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

export function startOfWeek(iso) {
  const { year, month, day } = splitISO(iso);
  const date = new Date(year, month - 1, day);
  const weekday = date.getDay();
  const mondayOffset = weekday === 0 ? -6 : 1 - weekday;
  date.setDate(date.getDate() + mondayOffset);
  return todayISO(date);
}

export function addDays(iso, count) {
  const { year, month, day } = splitISO(iso);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + count);
  return todayISO(date);
}

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
