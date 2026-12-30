import { useEffect, useRef, useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from "react";
import { Capacitor } from "@capacitor/core";
import { lookupBarcode, matchesQuery, PER_OZ, searchFoods, type Food, type Macros, type Serving } from "./api";
import { searchBasics } from "./basics";
import { deleteCustomFood, loadCustomFoods, loadRecentFoods, recentFromEntry, type NewEntry } from "./db";
import FoodForm from "./FoodForm";
import type { LabelValues } from "./labelParse";
import { scanErrorText, scanNutritionLabel } from "./labelReader";

// The barcode scanner uses the phone's camera, so it's offered in the iOS app only.
const canScan = Capacitor.isNativePlatform();

export const MEALS = ["Breakfast", "Lunch", "Dinner", "Snacks"];
const RECENT_SHORT = 4; // recent foods shown before "show all", so "Can't find it?" stays in reach
const SERVING_STEP = 0.5;
const roundToStep = (n: number) => Math.max(SERVING_STEP, Math.round(n / SERVING_STEP) * SERVING_STEP);
// How you enter an amount: in servings, in the food's own unit (g or ml), or in ounces (fl oz for drinks).
type Mode = "serving" | "base" | "oz";
const STEP: Record<Mode, number> = { serving: SERVING_STEP, base: 10, oz: 0.5 };
const MODE_KEY = "snaccurate-amount-unit";
const loadMode = (): Mode => {
  try { const m = localStorage.getItem(MODE_KEY); return m === "base" || m === "oz" ? m : "serving"; } catch { return "serving"; }
};
const round1 = (n: number) => Math.round(n * 10) / 10;
export const servingLabel = (n: number) => `${n} serving${n === 1 ? "" : "s"}`;
// Measuring units stay as they are ("2 g"); things you count get a plural ("2 slices").
const MEASURES = new Set(["g", "kg", "mg", "ml", "l", "cl", "dl", "oz", "fl oz", "lb"]);
export const countOf = (unit: string, n: number) => {
  if (n === 1 || MEASURES.has(unit.toLowerCase()) || !/[a-z]$/i.test(unit)) return unit;
  if (/(s|x|z|ch|sh)$/i.test(unit)) return `${unit}es`;
  if (/[^aeiou]y$/i.test(unit)) return `${unit.slice(0, -1)}ies`;
  return `${unit}s`;
};
// How a logged amount reads in the diary, e.g. "150 g", "3 oz" or "2 slices".
export const amountText = (amount: number, unit: string) => `${amount} ${countOf(unit, amount)}`;
// Foods without a listed serving size use the size you set for them (remembered by food), or 100 g.
const servingOf = (f: Food, custom: Record<string, number>): Serving => {
  if (f.serving) return f.serving;
  const amount = custom[f.id] ?? 100;
  return { amount, unit: "g", label: `${amount} g` };
};

// The serving size as one short line for the results list, so calories can be compared at a glance: "5 pieces (142 g)".
// Labels are typed in by many people, so "1 5 PIECES (142g)", "170.0g" and "1 portion (212 g)" are tidied up.
export function sizeText(f: Food, s: Serving): string {
  if (s.count) return s.unit === "serving" ? "1 item" : s.label;
  if (!f.serving && !f.measures && s.amount === 100) return "per 100 g";
  let t = s.label.replace(/(\d+)\.0+(?!\d)/g, "$1").replace(/(\d)(g|ml|oz)\b/gi, "$1 $2").replace(/\s+/g, " ").trim();
  if (t === t.toUpperCase()) t = t.toLowerCase();
  t = t.replace(/[A-Z]{3,}/g, (w) => w.toLowerCase()).replace(/\b(G|ML|Ml|OZ|Oz)\b/g, (w) => w.toLowerCase());
  t = t.replace(/^1 (?=\d)/, "").replace(/^(?:1 )?(?:serving|portion)s? \(([^()]+)\)$/i, "$1");
  return /\d ?(g|ml)\b/i.test(t) ? t : `${t} (${s.amount} ${s.unit})`;
}

export const scale = (m: Macros, grams: number): Macros => ({
  kcal: Math.round((m.kcal * grams) / 100),
  protein: Math.round((m.protein * grams) / 10) / 10,
  carbs: Math.round((m.carbs * grams) / 10) / 10,
  fat: Math.round((m.fat * grams) / 10) / 10,
});

export const sumMacros = (items: Macros[]): Macros => items.reduce<Macros>(
  (a, e) => ({ kcal: a.kcal + e.kcal, protein: a.protein + e.protein, carbs: a.carbs + e.carbs, fat: a.fat + e.fat }),
  { kcal: 0, protein: 0, carbs: 0, fat: 0 },
);

// Macro numbers in each nutrient's color, e.g. "90 kcal, 16p 6c 0f".
export const MacroText = ({ m, kcalLabel = "kcal" }: { m: Macros; kcalLabel?: string }) => (
  <>
    <span className="m-kcal">{Math.round(m.kcal)} {kcalLabel}</span>,{" "}
    <span className="m-protein">{Math.round(m.protein * 10) / 10}p</span> <span className="m-carbs">{Math.round(m.carbs * 10) / 10}c</span> <span className="m-fat">{Math.round(m.fat * 10) / 10}f</span>
  </>
);

// "show all 5" / "show fewer" next to a list's heading, when there's more than the short version shows.
export function ShowAll({ count, short, all, onToggle, what }: { count: number; short: number; all: boolean; onToggle: () => void; what: string }) {
  if (count <= short) return null;
  return (
    <button type="button" className="link" onClick={onToggle} aria-expanded={all} aria-label={all ? `Show fewer ${what}` : `Show all ${count} ${what}`}>
      {all ? "show fewer" : `show all ${count}`}
    </button>
  );
}

type Props = {
  customServings: Record<string, number>;
  onCustomServing: (foodId: string, grams: number, save: boolean) => void;
  onAdd: (entry: NewEntry) => void;
  // When set, foods go to this meal; otherwise a meal picker shows next to the servings.
  meal?: string;
  disabled?: boolean;
  placeholder?: string;
  autoFocus?: boolean;
  // Opens the page listing all your own foods; the link shows once you have any.
  onManageFoods?: () => void;
  // Shown between the search box and your recent foods (the add sheet's meals), given what's typed so far.
  // Tucked away, but kept, while search results or the food form are showing.
  shortcuts?: (query: string) => ReactNode;
};

// Search box with compact results: tap a food to see its serving size, pick servings and add it.
// Used by the diary's add sheet and by setup's typical day.
export default function FoodSearch({
  customServings, onCustomServing, onAdd, meal: fixedMeal, disabled, placeholder = "Search foods, e.g. greek yogurt", autoFocus, onManageFoods, shortcuts,
}: Props) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Food[]>([]);
  const [status, setStatus] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [prefMode, setPrefMode] = useState<Mode>(loadMode);
  const [recents, setRecents] = useState<Food[]>([]);
  const [customs, setCustoms] = useState<Food[]>([]);
  useEffect(() => {
    loadRecentFoods().then(setRecents).catch(() => {});
    loadCustomFoods().then(setCustoms).catch(() => {});
  }, []);
  // Your own foods, then foods you've logged before (a logged custom food is listed once, as yours).
  const customNames = new Set(customs.map((f) => f.name.trim().toLowerCase()));
  const mine = [...customs, ...recents.filter((f) => !customNames.has(f.name.trim().toLowerCase()))];
  // The ones whose names match what you've typed so far.
  const recentMatches = query.trim() ? mine.filter((f) => matchesQuery(f.name, query)) : mine;
  // Everyday foods matching what's typed so far, shown right away (no search needed, and it works offline).
  const [basics, setBasics] = useState<Food[]>([]);
  useEffect(() => {
    let current = true;
    const q = query.trim();
    (q.length < 2 ? Promise.resolve([]) : searchBasics(q, 6)).then((f) => current && setBasics(f)).catch(() => {});
    return () => { current = false; };
  }, [query]);
  const notMine = (list: Food[], mineShown: Food[]) => {
    const names = new Set(mineShown.map((f) => f.name.trim().toLowerCase()));
    return list.filter((f) => !names.has(f.name.trim().toLowerCase()));
  };
  // Before you type, a few recent foods with "show all"; while you type, matches from yours and the everyday foods.
  const [allRecent, setAllRecent] = useState(false);
  const recentShown = query.trim() ? [...recentMatches.slice(0, 4), ...notMine(basics, recentMatches.slice(0, 4))] : allRecent ? recentMatches : recentMatches.slice(0, RECENT_SHORT);
  // The add-your-own-food form, with what a label photo showed if it came from one, or one of your foods to edit.
  const [creating, setCreating] = useState<{ scanned?: LabelValues; editing?: Food } | null>(null);
  // Your food waiting for "yes, delete it", and whether that's in progress.
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [pickedMeal, setPickedMeal] = useState(MEALS[0]);
  const searchCtrl = useRef<AbortController>();
  const meal = fixedMeal ?? pickedMeal;

  const runSearch = async (e: FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (q.length < 2) return setStatus("Type at least 2 letters to search.");
    (document.activeElement as HTMLElement | null)?.blur(); // close the phone keyboard so the results are visible
    searchCtrl.current?.abort();
    const ctrl = (searchCtrl.current = new AbortController());
    setSelected(null);
    // Yours first (you know they're right), then everyday foods, then packaged products once they arrive.
    const yours = mine.filter((f) => matchesQuery(f.name, q)).slice(0, 3);
    const plain = notMine(await searchBasics(q, 6).catch(() => []), yours);
    if (ctrl.signal.aborted) return;
    const first = [...yours, ...plain];
    setResults(first);
    setStatus(first.length ? "Looking up brands…" : "Searching…");
    try {
      const foods = await searchFoods(q, ctrl.signal);
      if (ctrl.signal.aborted) return; // a newer search started (the app's native networking ignores aborts)
      setResults([...first, ...foods]);
      setStatus(first.length || foods.length ? "" : "No foods found. Try a simpler name.");
    } catch (e) {
      if (ctrl.signal.aborted || (e as Error).name === "AbortError") return;
      setStatus(first.length ? "Couldn't load packaged brands. Check your connection to see those too." : "Search failed. Check your connection and try again.");
    }
  };

  // Opens the camera; a recognized barcode shows that one food, opened and ready to add.
  const scan = async () => {
    searchCtrl.current?.abort();
    const ctrl = (searchCtrl.current = new AbortController());
    let code: string;
    try {
      // Loaded on first use, since the scanner library is only needed here.
      const { CapacitorBarcodeScanner, CapacitorBarcodeScannerTypeHintALLOption } = await import("@capacitor/barcode-scanner");
      const { ScanResult } = await CapacitorBarcodeScanner.scanBarcode({
        hint: CapacitorBarcodeScannerTypeHintALLOption.ALL,
        scanInstructions: "Point the camera at the barcode",
      });
      code = ScanResult.trim();
    } catch (e) {
      const err = e as { code?: string; message?: string };
      if (err.code === "OS-PLUG-BARC-0006") return; // closed the scanner
      setStatus(err.code === "OS-PLUG-BARC-0007"
        ? "Snaccurate needs camera access to scan. Turn it on in Settings → Snaccurate → Camera."
        : "Couldn't scan that. Try again, or search by name.");
      return;
    }
    if (!/^\d{6,14}$/.test(code)) return setStatus("That doesn't look like a food barcode. Try again, or search by name.");
    setStatus("Looking up barcode…");
    setSelected(null);
    try {
      const found = await lookupBarcode(code, ctrl.signal);
      if (ctrl.signal.aborted) return;
      if ("food" in found) {
        setResults([found.food]);
        open(found.food);
        setStatus("");
      } else {
        setResults([]);
        setStatus(found.missing === "nutrition"
          ? "Found that product, but it has no nutrition facts listed. Try searching by name."
          : "That barcode isn't in the food database yet. Try searching by name.");
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") setStatus("Lookup failed. Check your connection and try again.");
    }
  };

  // Takes or picks a photo of a nutrition label and opens the add-your-own-food form with what it read.
  const scanLabel = async () => {
    searchCtrl.current?.abort();
    setStatus("");
    const scan = await scanNutritionLabel();
    if ("values" in scan) return setCreating({ scanned: scan.values });
    setStatus(scanErrorText(scan.error));
  };
  const saved = (f: Food) => {
    const edited = creating?.editing;
    setCreating(null);
    if (edited) {
      setCustoms((c) => c.map((x) => (x.id === f.id ? f : x)));
      setResults((r) => (r.length ? r.map((x) => (x.id === f.id ? f : x)) : r));
      open(f);
      setStatus(`Updated ${f.name}.`);
    } else {
      setCustoms((c) => [f, ...c]);
      setResults([f]);
      open(f);
      setStatus(`Saved ${f.name}. Pick an amount to add it.`);
    }
  };
  const remove = async (f: Food) => {
    setDeleting(true);
    try {
      await deleteCustomFood(f.id);
      setCustoms((c) => c.filter((x) => x.id !== f.id));
      setResults((r) => r.filter((x) => x.id !== f.id));
      setSelected(null);
      setStatus(`Deleted ${f.name}. Anything you've already logged stays in your diary.`);
    } catch {
      setStatus(`Couldn't delete ${f.name}. Check your connection and try again.`);
    }
    setConfirmDelete(null);
    setDeleting(false);
  };

  // Everyday foods come with a few sizes (1 egg, 1 cup); this is the one picked for each.
  const [measure, setMeasure] = useState<Record<string, number>>({});
  const servingFor = (f: Food): Serving => f.measures?.[measure[f.id] ?? 0] ?? servingOf(f, customServings);
  const pickMeasure = (f: Food, i: number) => {
    const s = f.measures![i];
    setMeasure((m) => ({ ...m, [f.id]: i }));
    setQty(fromBase(s.amount, modeFor(s), s));
  };

  // Ounces only make sense for foods measured in g or ml; anything else is entered in servings.
  const modeFor = (s: Serving): Mode => (prefMode === "serving" || PER_OZ[s.unit] ? prefMode : "serving");
  const unitLabel = (mode: Mode, s: Serving, n: number) =>
    s.count ? countOf(s.unit, n) : mode === "serving" ? (n === 1 ? "serving" : "servings") : mode === "base" ? s.unit : s.unit === "ml" ? "fl oz" : "oz";
  // The amount in the food's own unit (g or ml), which is what nutrition is scaled by.
  const toBase = (n: number, mode: Mode, s: Serving) => (mode === "serving" ? n * s.amount : mode === "base" ? n : n * PER_OZ[s.unit]);
  const fromBase = (b: number, mode: Mode, s: Serving) =>
    mode === "serving" ? Math.max(SERVING_STEP, Math.round(b / s.amount / SERVING_STEP) * SERVING_STEP) : mode === "base" ? Math.max(1, Math.round(b)) : Math.max(0.1, round1(b / PER_OZ[s.unit]));

  const open = (f: Food) => {
    const s = servingFor(f);
    setSelected(f.id);
    setConfirmDelete(null);
    setQty(fromBase(s.amount, modeFor(s), s)); // starts at one serving, in whichever unit you last used
  };
  const toggle = (f: Food) => (selected === f.id ? setSelected(null) : open(f));
  const switchMode = (next: Mode, s: Serving) => {
    setQty(fromBase(toBase(qty, modeFor(s), s), next, s));
    setPrefMode(next);
    try { localStorage.setItem(MODE_KEY, next); } catch { /* remembered for this visit only */ }
  };

  const add = (f: Food) => {
    const s = servingFor(f);
    const mode = modeFor(s);
    const base = toBase(qty, mode, s);
    // Servings keep the serving count; g/ml and oz entries are logged in the unit you typed, e.g. "3 oz";
    // counted foods are logged as how many, e.g. "2 slice" (shown as "2 slices").
    const logged = s.count ? { grams: qty, unit: s.unit, servings: null }
      : mode === "serving" ? { grams: Math.round(base), unit: s.unit, servings: qty }
      : mode === "base" ? { grams: Math.round(qty), unit: s.unit, servings: null }
      : { grams: round1(qty), unit: unitLabel("oz", s, qty), servings: null };
    const entry = { name: f.name, ...logged, meal, ...scale(f.per100g, base) };
    onAdd(entry);
    const recent = recentFromEntry(entry);
    if (recent) setRecents((r) => [recent, ...r.filter((x) => x.id !== recent.id)]);
    setSelected(null);
    setStatus(`Added ${f.name} to ${meal.toLowerCase()}.`);
  };

  return (
    <>
      <form className="controls" onSubmit={runSearch} role="search">
        <input placeholder={placeholder} value={query} aria-label="Search foods"
          onChange={(e) => {
            setQuery(e.target.value);
            if (!e.target.value) { searchCtrl.current?.abort(); setResults([]); setStatus(""); } // cleared: back to your meals and recent foods
          }}
          autoFocus={autoFocus} enterKeyHint="search" />
        <button type="submit">Search</button>
        {canScan && <button type="button" className="ghost scan" onClick={scan} aria-label="Scan a barcode">Scan</button>}
      </form>
      {status && <p className="note" role="status">{status}</p>}
      {shortcuts && <div className="shortcuts" hidden={!!creating || results.length > 0}>{shortcuts(query.trim())}</div>}
      {creating ? (
        <FoodForm key={creating.editing?.id ?? "new"} name={query.trim()} scanned={creating.scanned} editing={creating.editing}
          onSaved={saved} onCancel={() => setCreating(null)} />
      ) : (<>
      {!results.length && recentShown.length > 0 && (
        <div className="list-head recent-head">
          <h3>{query.trim() ? "suggestions" : "your recent foods"}</h3>
          {!query.trim() && <ShowAll count={recentMatches.length} short={RECENT_SHORT} all={allRecent} onToggle={() => setAllRecent(!allRecent)} what="recent foods" />}
        </div>
      )}
      <ul className="results">
        {(results.length ? results : recentShown).map((f) => {
          const s = servingFor(f);
          const per = scale(f.per100g, s.amount);
          const isOpen = selected === f.id;
          const mode = modeFor(s);
          const step = STEP[mode];
          const base = toBase(qty, mode, s);
          return (
            <li key={f.id} className={isOpen ? "open" : ""}>
              <button type="button" className="result" onClick={() => toggle(f)} aria-expanded={isOpen}>
                <span className="result-name"><b>{f.name}</b>
                  <small>{f.recent || f.custom ? <span className="recent-tag">{f.custom ? "your food" : "you've logged this"}</span> : f.basic ? "everyday food" : f.brand}{(f.recent || f.custom || f.basic || f.brand) && " · "}<span className="size">{sizeText(f, s)}</span></small>
                </span>
                <span className="result-kcal">{per.kcal} kcal</span>
              </button>
              {isOpen && (
                <div className="result-detail">
                  {f.measures ? (
                    <label className="measure">1 serving =
                      <select value={measure[f.id] ?? 0} onChange={(e) => pickMeasure(f, Number(e.target.value))} aria-label={`Serving size for ${f.name}`}>
                        {f.measures.map((m, i) => <option key={m.label} value={i}>{m.label}</option>)}
                      </select>
                    </label>
                  ) : f.serving ? (
                    <small className="serving">1 serving = {s.label}</small>
                  ) : (
                    <small className="serving">
                      1 serving ={" "}
                      <NumberField className="inline" min={1} value={s.amount} aria-label={`Serving size in grams for ${f.name}`}
                        onValue={(n) => onCustomServing(f.id, Math.round(n), false)}
                        onDone={(n) => onCustomServing(f.id, Math.round(n), true)} />{" "}
                      g <span className="hint">(none listed, set your own)</span>
                    </small>
                  )}
                  <small><MacroText m={per} kcalLabel="kcal per serving" /></small>
                  <div className="controls amount">
                    <div className="stepper">
                      <button type="button" className="ghost" onClick={() => setQty(Math.max(step, Math.ceil(qty / step - 1) * step))} disabled={qty <= step} aria-label="Less">−</button>
                      <NumberField inputMode="decimal" min={mode === "oz" ? 0.1 : mode === "base" ? 1 : SERVING_STEP} step="any" value={qty}
                        onValue={setQty}
                        onDone={(n) => setQty(mode === "serving" ? roundToStep(n) : fromBase(toBase(n, mode, s), mode, s))} aria-label={`Amount in ${unitLabel(mode, s, 2)}`} />
                      <button type="button" className="ghost" onClick={() => setQty(Math.floor(qty / step + 1) * step)} aria-label="More">+</button>
                    </div>
                    {PER_OZ[s.unit] ? (
                      <select className="amount-unit" value={mode} onChange={(e) => switchMode(e.target.value as Mode, s)} aria-label="Unit">
                        <option value="serving">{unitLabel("serving", s, qty)}</option>
                        <option value="base">{s.unit}</option>
                        <option value="oz">{unitLabel("oz", s, qty)}</option>
                      </select>
                    ) : <span>{unitLabel("serving", s, qty)}</span>}
                    {!fixedMeal && (
                      <select value={pickedMeal} onChange={(e) => setPickedMeal(e.target.value)} aria-label="Meal">
                        {MEALS.map((m) => <option key={m}>{m}</option>)}
                      </select>
                    )}
                  </div>
                  <button className="add" onClick={() => add(f)} disabled={disabled || !(qty > 0)}>
                    Add {s.count ? `${qty} ${unitLabel(mode, s, qty)}` : mode === "serving" ? `${qty} (${Math.round(base)} ${s.unit})` : `${round1(qty)} ${unitLabel(mode, s, qty)}`} · {scale(f.per100g, base).kcal} kcal
                  </button>
                  {f.custom && (confirmDelete === f.id ? (
                    <div className="confirm-delete">
                      <p>Delete {f.name} from your foods? It won't show up in search anymore. Anything you've already logged stays in your diary.</p>
                      <div className="form-actions">
                        <button type="button" className="link" onClick={() => setConfirmDelete(null)} disabled={deleting}>keep it</button>
                        <button type="button" className="danger" onClick={() => remove(f)} disabled={deleting}>{deleting ? "Deleting…" : "Delete food"}</button>
                      </div>
                    </div>
                  ) : (
                    <div className="own-food-actions">
                      <button type="button" className="link" onClick={() => { setStatus(""); setCreating({ editing: f }); }}>edit this food</button>
                      <button type="button" className="link" onClick={() => setConfirmDelete(f.id)}>delete</button>
                    </div>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <p className="create-food">
        Can't find it?{" "}
        {canScan && <><button type="button" className="link" onClick={scanLabel}>Scan the nutrition label</button> or{" "}</>}
        <button type="button" className="link" onClick={() => setCreating({})}>{canScan ? "enter it yourself" : "Add it yourself"}</button>
      </p>
      {onManageFoods && customs.length > 0 && (
        <p className="create-food"><button type="button" className="link" onClick={onManageFoods}>manage your foods</button></p>
      )}
      </>)}
    </>
  );
}

// A number box you can clear and retype freely. While you're typing, only real positive numbers are passed on
// (so an empty box doesn't snap back to 1). Leaving it empty puts back the number it had before you started.
export function NumberField({ value, onValue, onDone, ...rest }: {
  value: number; onValue: (n: number) => void; onDone?: (final: number) => void;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type">) {
  const [text, setText] = useState<string | null>(null); // null when not being edited
  const before = useRef(value);
  return (
    <input {...rest} type="number" value={text ?? String(value)}
      onFocus={(e) => { before.current = value; setText(String(value)); rest.onFocus?.(e); }}
      onChange={(e) => {
        setText(e.target.value);
        const n = Number(e.target.value);
        if (e.target.value.trim() !== "" && n > 0) onValue(n);
      }}
      onBlur={(e) => {
        const final = Number(text) > 0 ? Number(text) : before.current;
        if (final !== Number(text)) onValue(final);
        setText(null);
        onDone?.(final);
        rest.onBlur?.(e);
      }} />
  );
}
