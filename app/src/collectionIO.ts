// Експорт колекції в CSV / JSON (страховка, перепродаж, перенесення) і імпорт назад з такого ж файлу.
// Ціни — у USD, як їх зберігає бекенд; у файлі це видно з назв колонок.
import * as DocumentPicker from "expo-document-picker";
import * as Sharing from "expo-sharing";
import { File, Paths } from "expo-file-system";
import { Platform } from "react-native";

import { importPortfolioItem, type ImportRow, type RawCondition } from "./api";
import type { Category, PortfolioItem } from "./types";

export type Format = "csv" | "json";

const COLUMNS = [
  "card_id",
  "category",
  "name",
  "set_name",
  "quantity",
  "condition",
  "grade_company",
  "grade",
  "variant",
  "raw_condition",
  "acquired_on",
  "note",
  "purchase_price_usd",
  "value_usd",
  "added_at",
] as const;
const CATEGORIES: Category[] = ["pokemon", "onepiece", "magic", "yugioh", "lorcana", "sports"];
const RAW_CONDITIONS: RawCondition[] = ["NM", "LP", "MP", "HP", "DMG"];
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const CARD_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
export const MAX_IMPORT = 2000;

type Row = Record<(typeof COLUMNS)[number], string | number | null>;

function toRow(i: PortfolioItem): Row {
  return {
    card_id: i.card_id,
    category: i.category ?? "pokemon",
    name: i.name,
    set_name: i.set_name,
    quantity: i.quantity,
    condition: i.condition,
    grade_company: i.grade_company,
    grade: i.grade,
    variant: i.variant,
    raw_condition: i.raw_condition ?? null,
    acquired_on: i.acquired_on ?? null,
    note: i.note ?? null,
    purchase_price_usd: i.purchase_price,
    value_usd: i.unit_value,
    added_at: i.added_at,
  };
}

export function toCsv(items: PortfolioItem[]): string {
  const cell = (v: string | number | null) => {
    const s = v == null ? "" : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [COLUMNS.join(","), ...items.map((i) => COLUMNS.map((c) => cell(toRow(i)[c])).join(","))];
  return lines.join("\r\n") + "\r\n";
}

export function toJson(items: PortfolioItem[]): string {
  return JSON.stringify({ app: "Mintbinder", version: 1, exported_at: new Date().toISOString(), items: items.map(toRow) }, null, 2);
}

/** Рядки CSV з лапками й переносами всередині лапок (як їх пише Excel / Google Sheets). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === "," || ch === ";") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((c) => c.trim())) rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim())) rows.push(row);
  return rows;
}

function num(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/[$€\s]/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

function str(v: unknown): string | null {
  const s = v == null ? "" : String(v).trim();
  return s ? s : null;
}

/** Один запис файлу → що відправити в POST /portfolio; null — рядок без коректного card_id. */
export function toImportRow(r: Record<string, unknown>): ImportRow | null {
  const cardId = str(r.card_id ?? r.id);
  if (!cardId || !CARD_ID.test(cardId)) return null;
  const category = str(r.category)?.toLowerCase() as Category | undefined;
  const company = str(r.grade_company);
  const grade = str(r.grade);
  const graded = str(r.condition)?.toLowerCase() === "graded" || !!(company && grade);
  const qty = Math.round(num(r.quantity) ?? 1);
  const price = num(r.purchase_price_usd ?? r.purchase_price);
  const rawCond = str(r.raw_condition)?.toUpperCase() as RawCondition | undefined;
  const acquired = str(r.acquired_on)?.slice(0, 10);
  const isGraded = graded && !!company && !!grade;
  return {
    card_id: cardId,
    category: category && CATEGORIES.includes(category) ? category : "pokemon",
    quantity: Math.min(10_000, Math.max(1, qty)),
    condition: graded && company && grade ? "graded" : "raw",
    grade_company: graded && company && grade ? company.slice(0, 20) : null,
    grade: graded && company && grade ? grade.slice(0, 10) : null,
    variant: str(r.variant)?.slice(0, 50) ?? null,
    purchase_price: price != null && price >= 0 ? price : null,
    // Стан NM…DMG — лише для карток без грейду (так перевіряє бекенд).
    raw_condition: !isGraded && rawCond && RAW_CONDITIONS.includes(rawCond) ? rawCond : null,
    acquired_on: acquired && ISO_DATE.test(acquired) && acquired >= "1996-01-01" && acquired <= new Date().toISOString().slice(0, 10) ? acquired : null,
    note: str(r.note)?.slice(0, 280) ?? null,
  };
}

/** Розбір файлу будь-якого з двох форматів. invalid — скільки записів пропустили. */
export function parseImport(text: string): { rows: ImportRow[]; invalid: number } {
  const trimmed = text.trim();
  let records: Record<string, unknown>[];
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    const data: unknown = JSON.parse(trimmed);
    const list = Array.isArray(data) ? data : (data as { items?: unknown })?.items;
    if (!Array.isArray(list)) throw new Error("no items");
    records = list.filter((x): x is Record<string, unknown> => !!x && typeof x === "object");
  } else {
    const [head, ...body] = parseCsv(trimmed);
    const keys = (head ?? []).map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
    if (!keys.includes("card_id")) throw new Error("no card_id column");
    records = body.map((cells) => Object.fromEntries(keys.map((k, i) => [k, cells[i] ?? ""])));
  }
  const rows = records.map(toImportRow);
  const ok = rows.filter((r): r is ImportRow => r !== null);
  return { rows: ok, invalid: rows.length - ok.length };
}

const keyOf = (r: { card_id: string; condition: string; grade_company: string | null; grade: string | null; variant: string | null }) =>
  [r.card_id, r.condition, r.grade_company ?? "", r.grade ?? "", r.variant ?? ""].join("|").toLowerCase();

export type ImportResult = { added: number; skipped: number; failed: number; invalid: number };

/** Додає рядки, яких ще немає в колекції (той самий card_id, стан, грейд і варіант = дубль): повторний імпорт нічого не подвоює. */
export async function importRows(rows: ImportRow[], existing: PortfolioItem[], invalid: number): Promise<ImportResult> {
  const have = new Set(existing.map(keyOf));
  const fresh: ImportRow[] = [];
  for (const r of rows) {
    const k = keyOf(r);
    if (have.has(k)) continue;
    have.add(k);
    fresh.push(r);
  }
  let added = 0;
  let failed = 0;
  // По 4 запити одночасно: швидко, але не душимо безкоштовний сервер.
  for (let i = 0; i < fresh.length; i += 4) {
    const res = await Promise.allSettled(fresh.slice(i, i + 4).map(importPortfolioItem));
    res.forEach((r) => (r.status === "fulfilled" ? added++ : failed++));
  }
  return { added, failed, skipped: rows.length - fresh.length, invalid };
}

export function fileName(format: Format): string {
  return `mintbinder-collection-${new Date().toISOString().slice(0, 10)}.${format}`;
}

/** Вебі — завантаження файлу; на телефоні — системне меню «Поділитися» (зберегти у Файли, надіслати собі). */
export async function saveExport(items: PortfolioItem[], format: Format, dialogTitle: string): Promise<boolean> {
  const content = format === "csv" ? toCsv(items) : toJson(items);
  const mime = format === "csv" ? "text/csv" : "application/json";
  const name = fileName(format);
  if (Platform.OS === "web") {
    // BOM — щоб Excel відкрив кирилицю й японські назви в UTF-8.
    const blob = new Blob([format === "csv" ? "﻿" + content : content], { type: `${mime};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  }
  if (!(await Sharing.isAvailableAsync())) return false;
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  file.write(content);
  await Sharing.shareAsync(file.uri, { mimeType: mime, UTI: format === "csv" ? "public.comma-separated-values-text" : "public.json", dialogTitle });
  return true;
}

/** Текст вибраного файлу; null — користувач закрив вибір. */
export async function pickImportFile(): Promise<string | null> {
  if (Platform.OS === "web") {
    return new Promise((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".csv,.json,text/csv,application/json";
      input.onchange = () => {
        const f = input.files?.[0];
        if (!f) return resolve(null);
        f.text().then(resolve, () => resolve(null));
      };
      input.oncancel = () => resolve(null);
      input.click();
    });
  }
  // DocumentPicker, а не File.pickFileAsync: у Expo Go на iOS той не показував вікно і проміс висів назавжди.
  const picked = await DocumentPicker.getDocumentAsync({
    type: ["text/csv", "text/comma-separated-values", "application/json", "text/plain", "public.comma-separated-values-text"],
    copyToCacheDirectory: true,
  });
  if (picked.canceled || !picked.assets?.[0]) return null;
  return new File(picked.assets[0].uri).text();
}
