import { PER_OZ, type Macros } from "./api";
import type { Entry } from "./db";

// Changing how much of a logged food you had. The diary keeps each entry's own numbers (not a link to the food),
// so the new calories and macros are the logged ones scaled by how much the amount changed.

// By serving, in the food's own unit (g, ml, or something counted like "slice"), or in ounces.
export type AmountMode = "serving" | "base" | "oz";
type Logged = Pick<Entry, "grams" | "unit" | "servings"> & Macros;

export const baseUnit = (unit: string) => (unit === "oz" ? "g" : unit === "fl oz" ? "ml" : unit);
export const ozUnit = (e: Logged) => (baseUnit(e.unit) === "ml" ? "fl oz" : "oz");
const inOz = (e: Logged) => e.unit === "oz" || e.unit === "fl oz";
const baseAmount = (e: Logged) => Number(e.grams) * (inOz(e) ? PER_OZ[baseUnit(e.unit)] : 1);
const round = (n: number, places: number) => Math.round(n * 10 ** places) / 10 ** places;

export const startMode = (e: Logged): AmountMode => (e.servings ? "serving" : inOz(e) ? "oz" : "base");
export const modesFor = (e: Logged): AmountMode[] =>
  [...(e.servings ? ["serving" as const] : []), "base", ...(PER_OZ[baseUnit(e.unit)] ? ["oz" as const] : [])];

// How many times the logged amount `qty` is. The same kind of amount compares directly (servings with servings, ounces
// with ounces), since a serving's weight was rounded when logged.
export const factor = (e: Logged, qty: number, mode: AmountMode) =>
  mode === "serving" ? qty / Number(e.servings) : mode === "oz" && inOz(e) ? qty / Number(e.grams) : (qty * (mode === "oz" ? PER_OZ[baseUnit(e.unit)] : 1)) / baseAmount(e);

// The logged amount times `f`, as a number to show in `mode`.
export function amountIn(e: Logged, mode: AmountMode, f = 1): number {
  if (mode === "serving") return Math.max(0.01, round(Number(e.servings) * f, 2));
  const base = baseAmount(e) * f;
  if (mode === "oz") return Math.max(0.1, round(base / PER_OZ[baseUnit(e.unit)], 1));
  return PER_OZ[baseUnit(e.unit)] ? Math.max(1, Math.round(base)) : Math.max(0.01, round(base, 2));
}

// The entry's new amount, calories and macros for `qty` in `mode`. `f` is the exact share of the logged amount, kept when
// only the unit was switched, so 1.5 servings shown as 83 g still counts as 1.5 servings.
export function withAmount(e: Logged, qty: number, mode: AmountMode, f = factor(e, qty, mode)): Logged {
  const base = baseAmount(e) * f;
  const amount = mode === "serving" ? { grams: Math.round(base) || Math.max(0.1, round(base, 1)), unit: baseUnit(e.unit), servings: qty }
    : mode === "oz" ? { grams: qty, unit: ozUnit(e), servings: null }
    : { grams: qty, unit: baseUnit(e.unit), servings: null };
  return { ...amount, kcal: Math.round(e.kcal * f), protein: round(e.protein * f, 1), carbs: round(e.carbs * f, 1), fat: round(e.fat * f, 1) };
}
