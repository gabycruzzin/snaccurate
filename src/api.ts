import { Capacitor } from "@capacitor/core";

export type Macros = { kcal: number; protein: number; carbs: number; fat: number };
// serving: one serving as the label prints it (e.g. "1 container (150 g)"), plus its weight or volume.
// count: a food you count (1 slice, 1 piece) with no known weight. Its amount is 1 and unit is what you count.
export type Serving = { amount: number; unit: string; label: string; count?: boolean };
// recent: a food rebuilt from your own diary rather than from the food database; custom: one you added yourself.
export type Food = {
  id: string; name: string; brand?: string; per100g: Macros; serving?: Serving; recent?: boolean;
  basic?: boolean; // an everyday food from the USDA list (basics.ts), not a packaged product
  measures?: Serving[]; // other serving sizes to choose from, e.g. 1 egg or 1 cup; the first is `serving`
  // A food you added yourself, with the numbers for one serving as you entered them (so it can be edited).
  custom?: CustomFoodValues;
};
export type CustomFoodValues = Macros & { name: string; servingLabel: string; servingAmount: number; servingUnit: "g" | "ml" | "serving" };

// Ounces per food unit: weight ounces for foods measured in grams, fluid ounces for drinks in ml.
export const PER_OZ: Record<string, number> = { g: 28.3495, ml: 29.5735 };

type OFFProduct = {
  code?: string;
  product_name?: string;
  brands?: string | string[];
  nutriments?: Record<string, number | string | undefined>;
  countries_tags?: string[];
  completeness?: number; // 0–1, how much of the product page has been filled in
};

type OFFServing = { code: string; quantity?: string; serving_size?: string; serving_quantity?: number | string; serving_quantity_unit?: string };

// In the iOS app, requests go straight to Open Food Facts through native networking (see capacitor.config.ts);
// in a browser they go through the dev server's proxy in vite.config.ts.
const native = Capacitor.isNativePlatform();
const SEARCH_URL = native ? "https://search.openfoodfacts.org/search" : "/api/off/search";
const BARCODE_URL = native ? "https://world.openfoodfacts.org/api/v2/product" : "/api/barcode";
// Open Food Facts asks apps to identify themselves; the proxy adds this header in the browser.
const HEADERS: HeadersInit | undefined = native ? { "User-Agent": "snaccurate/0.1 (food log)" } : undefined;

const num = (v: unknown) => Math.round((typeof v === "number" ? v : Number(v) || 0) * 10) / 10;

// Open Food Facts writes some brands with a language code and as web addresses do: "xx:food-lion", "xx:ben-s-original".
export function tidyBrand(raw?: string): string | undefined {
  const brand = raw?.replace(/^[a-z]{2,3}:/, "").trim();
  if (!brand || /^(unknown|none|no brand|n\/a)$/i.test(brand)) return undefined;
  if (brand !== brand.toLowerCase()) return brand; // already written properly, e.g. "Good & Gather"
  if (/^[a-z](-[a-z])+$/.test(brand)) return brand.toUpperCase(); // H-E-B
  return brand.replace(/-s(?=-|$)/g, "'s").replace(/-/g, " ").replace(/(^|\s)[a-z]/g, (c) => c.toUpperCase());
}

// Products without a name or calories can't be logged, so they're left out.
function toFood(p: OFFProduct): Food | null {
  if (!p.product_name || p.nutriments?.["energy-kcal_100g"] == null) return null;
  return {
    id: p.code ?? p.product_name,
    name: p.product_name,
    brand: tidyBrand(Array.isArray(p.brands) ? p.brands[0] : p.brands?.split(",")[0]),
    per100g: {
      kcal: num(p.nutriments["energy-kcal_100g"]),
      protein: num(p.nutriments["proteins_100g"]),
      carbs: num(p.nutriments["carbohydrates_100g"]),
      fat: num(p.nutriments["fat_100g"]),
    },
  };
}

// Restaurant items in Open Food Facts mostly come from an old import that filled in "100 g" for the weight, with the numbers
// for the whole item: a 45-calorie sauce packet is listed as 45 per 100 g. They're marked "1 serving(s)" and have made-up
// barcodes longer than any real one. Their weight isn't known, so they're logged by the serving and never in g or oz.
const AS_SOLD: Serving = { amount: 1, unit: "serving", label: "1 item as sold (no weight listed)", count: true };
const isAsSold = (p: OFFServing) => /^1 serving\(s\)$/i.test(p.quantity?.trim() ?? "") && Number(p.serving_quantity) === 100;
const madeUpCode = (code?: string) => (code?.length ?? 0) > 14;
// Items from that import with a real weight are wrong another way: the calories for 100 g were saved as the whole item's (a
// 249 g Whopper at 205 kcal). They can't be corrected reliably, so they're left out.
const wrongNumbers = (p: OFFProduct & Partial<OFFServing>) => madeUpCode(p.code) && !isAsSold(p as OFFServing);
// Adds the serving. For an item as sold, the listed numbers are for one serving, not for 100 of anything.
function withServing(f: Food, serving?: Serving): Food {
  if (!serving?.count) return { ...f, serving };
  const { kcal, protein, carbs, fat } = f.per100g;
  return { ...f, serving, per100g: { kcal: kcal * 100, protein: protein * 100, carbs: carbs * 100, fat: fat * 100 } };
}
// Numbers no food can have: per 100 g, or for one restaurant item (some were entered as 38,000 kcal).
const impossible = ({ kcal, protein, carbs, fat }: Macros) => kcal > 900 || protein + carbs + fat > 102;
const impossibleItem = ({ kcal, protein, carbs, fat }: Macros) => kcal > 3000 || protein + carbs + fat > 700;

const toServing = (p: OFFServing): Serving | null => {
  if (isAsSold(p)) return AS_SOLD;
  const amount = Math.round(Number(p.serving_quantity) || 0);
  // Without a listed unit, "1 bottle (355 ml)" still says it's a drink.
  const unit = p.serving_quantity_unit || (/\d\s*(ml|cl|fl\.?\s*oz)\b/i.test(p.serving_size ?? "") && !/\d\s*g\b/i.test(p.serving_size ?? "") ? "ml" : "g");
  return amount > 0 ? { amount, unit, label: p.serving_size?.replace(/\d+\.\d{4,}/g, (n) => String(Math.round(Number(n) * 10) / 10)) || `${amount} ${unit}` } : null;
};

// What a barcode lookup found: the food, a product with no nutrition facts listed, or nothing.
export type BarcodeResult = { food: Food } | { missing: "nutrition" | "product" };

// Looks up a scanned barcode (the number under it) in Open Food Facts. US labels print 12 digits (UPC-A)
// where the database may store 13 (EAN-13, a leading 0), so both are tried.
export async function lookupBarcode(code: string, signal?: AbortSignal): Promise<BarcodeResult> {
  const fields = "code,product_name,brands,nutriments,quantity,serving_size,serving_quantity,serving_quantity_unit";
  const tries = code.length === 12 ? [code, `0${code}`] : [code];
  let named = false;
  for (const c of tries) {
    const res = await fetch(`${BARCODE_URL}/${c}?fields=${fields}`, { signal, headers: HEADERS });
    if (res.status === 404) continue;
    if (!res.ok) throw new Error(`Barcode lookup failed (${res.status})`);
    const data = (await res.json()) as { status?: number; product?: OFFProduct & OFFServing };
    if (!data.product || data.status === 0) continue;
    const food = toFood({ ...data.product, code: data.product.code ?? c });
    if (!food) { named = true; continue; }
    return { food: withServing(food, toServing(data.product) ?? undefined) };
  }
  return { missing: named ? "nutrition" : "product" };
}

// Open Food Facts is crowd-sourced, so the same food can appear many times with very different numbers (turkey
// bacon ranges from 30 to 233 kcal per 100 g). Results are re-ranked so the likely-right ones come first.
export const words = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").match(/[a-z0-9]+/g) ?? [];
export const sameWord = (a: string, b: string) => a === b || a === `${b}s` || b === `${a}s` || a === `${b}es` || b === `${a}es`;
export const matchesQuery = (name: string, query: string) => {
  const n = words(name);
  return words(query).every((w) => n.some((x) => sameWord(x, w) || x.startsWith(w)));
};

// Your country, from the phone's region setting, to favor products sold where you shop.
const COUNTRIES: Record<string, string> = {
  US: "united-states", CA: "canada", MX: "mexico", GB: "united-kingdom", IE: "ireland", AU: "australia", NZ: "new-zealand",
  FR: "france", DE: "germany", ES: "spain", IT: "italy", NL: "netherlands", BE: "belgium", CH: "switzerland",
};
const myCountry = `en:${COUNTRIES[(navigator.language.split("-")[1] ?? "US").toUpperCase()] ?? "united-states"}`;

function score(p: OFFProduct, f: Food, query: string): number {
  const name = words(f.name), brand = words(f.brand ?? "");
  const inName = (w: string) => name.some((x) => sameWord(x, w) || x.startsWith(w));
  // Words that are the brand ("galbani" in "galbani string cheese") count as found, and the rest should be the name.
  const typed = words(query), rest = typed.filter((w) => inName(w) || !brand.some((x) => sameWord(x, w)));
  const q = rest.length ? rest : typed;
  const { kcal, protein, carbs, fat } = f.per100g;
  let s = 0;
  // Name: all the words you typed, and not much else ("turkey bacon" over "turkey bacon cheddar wrap").
  s += (3 * q.filter(inName).length) / Math.max(1, q.length);
  s -= Math.min(2, 0.4 * Math.max(0, name.length - q.length));
  if (name.length === q.length && q.every((w) => name.some((x) => sameWord(x, w)))) s += 2; // exactly what you typed
  if (p.countries_tags?.includes(myCountry)) s += 1.5;
  if (f.brand) s += 1;
  s += 1.5 * (p.completeness ?? 0);
  // Protein and carbs are ~4 kcal/g and fat ~9, so the macros should roughly add up to the calories.
  // When they don't, the entry was probably typed in wrong (often per-serving numbers entered as per 100 g).
  const est = 4 * protein + 4 * carbs + 9 * fat;
  const off = Math.abs(est - kcal) / Math.max(kcal, est, 1);
  if (Math.max(kcal, est) >= 20) s -= off > 0.35 ? 4 : off > 0.2 ? 1.5 : 0;
  if (kcal === 0 && protein + carbs + fat === 0) s -= 1; // nothing filled in at all
  return s;
}

// Some products have a plain name but are something else: chocolate eggs called just "Eggs", banana chips called "Banana".
// Among products named exactly what you typed, the ones whose calories few of the others share are marked down.
function oddOnesOut(hits: OFFProduct[], query: string): Set<OFFProduct> {
  const q = words(query);
  const same = hits.flatMap((p) => {
    const f = toFood(p), name = words(f?.name ?? "");
    return f && f.per100g.kcal > 0 && name.length === q.length && q.every((w) => name.some((x) => sameWord(x, w))) ? [{ p, kcal: f.per100g.kcal }] : [];
  });
  if (same.length < 6) return new Set(); // too few to say what's usual
  const alike = (a: number, b: number) => Math.abs(a - b) <= 0.3 * Math.max(a, b);
  return new Set(same.filter((x) => same.filter((y) => alike(x.kcal, y.kcal)).length < 0.2 * same.length).map((x) => x.p));
}

export function rankFoods(hits: OFFProduct[], query: string, limit = 20): Food[] {
  const scored: { f: Food; s: number }[] = [];
  const odd = oddOnesOut(hits, query);
  for (const p of hits) {
    const f = toFood(p);
    if (!f) continue;
    if ((isAsSold(p as OFFServing) ? impossibleItem : impossible)(f.per100g)) continue;
    scored.push({ f, s: score(p, f, query) - (odd.has(p) ? 5 : 0) });
  }
  scored.sort((a, b) => b.s - a.s);
  // The same product is often entered several times; keep the best-scored copy.
  const seen = new Set<string>();
  const out: Food[] = [];
  for (const { f } of scored) {
    const key = `${words(f.name).join(" ")}|${(f.brand ?? "").toLowerCase()}|${Math.round(f.per100g.kcal / 10)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(f);
    if (out.length === limit) break;
  }
  return out;
}

// "~1" lets a word be one letter off ("chik" finds Chick, "starbuks" Starbucks). Short words and numbers have to match.
const nearly = (w: string) => (/^[a-z]{4,}$/.test(w) ? `${w}~1` : w);

// The search only looks at product names, so "galbani string cheese" misses a product named "String Cheese" with the brand
// Galbani. This asks for the same words with the first or last few taken as the brand. Brands have to match exactly, and are
// stored either like a web address ("xx:trader-joe-s") or as written ("xx:Trader Joe's"). Null if there's nothing to split.
export function brandQuery(query: string, typos = false): string | null {
  const typed = query.replace(/[\u2018\u2019]/g, "'").replace(/[^\p{L}\p{N}\s'&.-]/gu, " ").trim().split(/\s+/);
  if (typed.length < 2 || typed.length > 6) return null;
  const either = (nameWords: string[], brandWords: string[]) => {
    const name = words(nameWords.join(" ")), slug = words(brandWords.join(" ")).join("-");
    if (!name.length || !slug) return [];
    const brands = [slug, slug.replace(/([a-z]{2,})s$/, "$1-s"), brandWords.map((w) => w[0].toUpperCase() + w.slice(1)).join(" ")];
    const names = typos ? name.map(nearly) : name;
    return [`(${names.join(" AND ")} AND (${[...new Set(brands)].map((b) => `brands:"xx:${b}"${typos && slug.length > 3 ? "~1" : ""}`).join(" OR ")}))`];
  };
  const parts: string[] = [];
  for (let i = 1; i < typed.length; i++) parts.push(...either(typed.slice(i), typed.slice(0, i)), ...either(typed.slice(0, i), typed.slice(i)));
  return parts.length ? parts.join(" OR ") : null;
}

// Open Food Facts search API (free, no key). Fetches extra results so there's room to re-rank.
async function searchProducts(q: string, signal?: AbortSignal): Promise<(OFFProduct & Partial<OFFServing>)[]> {
  const params = new URLSearchParams({
    q,
    page_size: "50",
    fields: "code,product_name,brands,nutriments,countries_tags,completeness,quantity,serving_size,serving_quantity,serving_quantity_unit",
  });
  const res = await fetch(`${SEARCH_URL}?${params}`, { signal, headers: HEADERS });
  if (!res.ok) throw new Error(`Food search failed (${res.status})`);
  const { hits = [] } = (await res.json()) as { hits?: (OFFProduct & Partial<OFFServing>)[] };
  return hits.filter((p) => !wrongNumbers(p));
}

export async function searchFoods(query: string, signal?: AbortSignal): Promise<Food[]> {
  const byBrand = brandQuery(query);
  const [named, branded] = await Promise.all([
    searchProducts(query.replace(/["()[\]{}:\\/^~*?!+|<>=]/g, " ").trim() || query, signal), // these mean something to the search, and can make it fail
    byBrand ? searchProducts(byBrand, signal).catch(() => []) : [], // an extra, so the search still works without it
  ]);
  let found = [...named, ...branded];
  let foods = rankFoods(found, query);
  if (!foods.length) {
    // Nothing at all: try again allowing a small typo in each word, in the name or the brand.
    const close = words(query).map(nearly).join(" AND "), closeBrand = brandQuery(query, true);
    if (close.includes("~")) {
      found = await searchProducts(closeBrand ? `(${close}) OR ${closeBrand}` : close, signal).catch(() => []);
      foods = rankFoods(found, query);
    }
  }
  const servings = new Map<string, Serving>();
  for (const p of found) { const s = p.code && toServing(p as OFFServing); if (s) servings.set(p.code!, s); }
  return foods.map((f) => withServing(f, servings.get(f.id)));
}
