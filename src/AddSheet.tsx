import { useEffect, useState } from "react";
import { loadPastMeals, loadSavedMeals, type NewEntry, type PastMeal, type SavedMeal } from "./db";
import { matchesQuery } from "./api";
import FoodSearch, { ShowAll, sumMacros } from "./FoodSearch";

const SHORT = 2; // saved and recent meals shown before "show all", so search and recent foods stay in reach

type Props = {
  meal: string;
  date: string; // the diary day being added to (YYYY-MM-DD)
  customServings: Record<string, number>;
  onCustomServing: (foodId: string, grams: number, save: boolean) => void;
  onAdd: (entry: NewEntry) => void;
  // Copies a whole earlier meal into this day; resolves once it's saved.
  onCopy: (entries: NewEntry[]) => Promise<void>;
  onClose: () => void;
  onManageFoods: () => void;
  disabled?: boolean;
};

// A panel that slides up over the diary to search and add foods to one meal. It stays open so several foods
// can be added in a row; "done", the backdrop or Escape closes it. Recent days' versions of the meal are listed first
// so a repeat meal is one tap.
export default function AddSheet({ meal, date, customServings, onCustomServing, onAdd, onCopy, onClose, onManageFoods, disabled }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    // Keep the diary behind the sheet from scrolling.
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={`Add food to ${meal}`} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>add to {meal.toLowerCase()}</h2>
          <button className="link" onClick={onClose}>done</button>
        </div>
        <FoodSearch meal={meal} customServings={customServings} onCustomServing={onCustomServing} onAdd={onAdd} disabled={disabled} onManageFoods={onManageFoods}
          placeholder="Search foods" shortcuts={(query) => (
            <>
              <SavedMeals meal={meal} query={query} onCopy={onCopy} disabled={disabled} />
              <div hidden={!!query}><PastMeals meal={meal} date={date} onCopy={onCopy} disabled={disabled} /></div>
            </>
          )} />
      </div>
    </div>
  );
}

// Meals you saved from the diary ("save as a meal"), each added to this meal in one tap. Typing in the search box
// narrows them to the ones whose name or foods match.
function SavedMeals({ meal, query, onCopy, disabled }: { meal: string; query: string; onCopy: Props["onCopy"]; disabled?: boolean }) {
  const [saved, setSaved] = useState<SavedMeal[]>([]);
  const [added, setAdded] = useState<Record<string, "adding" | "done">>({});

  useEffect(() => {
    let current = true;
    loadSavedMeals().then((m) => current && setSaved(m));
    return () => { current = false; };
  }, []);

  const [all, setAll] = useState(false);
  const matches = query ? saved.filter((m) => [m.name, ...m.items.map((i) => i.name)].some((n) => matchesQuery(n, query))) : saved;
  if (!matches.length) return null;
  const add = (m: SavedMeal) => {
    setAdded((a) => ({ ...a, [m.id]: "adding" }));
    onCopy(m.items.map((item) => ({ ...item, meal })))
      .then(() => setAdded((a) => ({ ...a, [m.id]: "done" })))
      .catch(() => setAdded(({ [m.id]: _, ...rest }) => rest));
  };

  return (
    <section className="past-meals">
      <div className="list-head">
        <h3>your meals</h3>
        <ShowAll count={matches.length} short={SHORT} all={all} onToggle={() => setAll(!all)} what="saved meals" />
      </div>
      <ul className="results">
        {(all ? matches : matches.slice(0, SHORT)).map((m) => (
          <li key={m.id} className="past-meal">
            <div className="result-name">
              <b>{m.name} · {Math.round(sumMacros(m.items).kcal)} kcal</b>
              <small>{m.items.map((e) => e.name).join(", ")}</small>
            </div>
            <button className="ghost" disabled={disabled || !!added[m.id]} onClick={() => add(m)}>
              {added[m.id] === "done" ? "Added ✓" : added[m.id] === "adding" ? "Adding…" : "Add"}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

// "yesterday", or a short date like "Mon, Nov 9", relative to the day being viewed.
function dayLabel(day: string, viewing: string) {
  const d = new Date(`${day}T12:00:00`), v = new Date(`${viewing}T12:00:00`);
  if (Math.round((v.getTime() - d.getTime()) / 86400000) === 1) return "yesterday";
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

// Days with exactly the same foods and amounts are listed once, as the latest day.
function withoutRepeats(past: PastMeal[]) {
  const seen = new Set<string>();
  return past.filter((p) => {
    const key = p.entries.map((e) => `${e.name}|${e.grams}|${e.unit}|${e.kcal}`).sort().join("\n");
    return !seen.has(key) && !!seen.add(key);
  });
}

function PastMeals({ meal, date, onCopy, disabled }: { meal: string; date: string; onCopy: Props["onCopy"]; disabled?: boolean }) {
  const [past, setPast] = useState<PastMeal[]>([]);
  const [copied, setCopied] = useState<Record<string, "copying" | "done">>({});

  useEffect(() => {
    let current = true;
    loadPastMeals(meal, date).then((p) => current && setPast(withoutRepeats(p))).catch(console.error);
    return () => { current = false; };
  }, [meal, date]);

  const [all, setAll] = useState(false);
  if (!past.length) return null;
  const copy = (p: PastMeal) => {
    setCopied((c) => ({ ...c, [p.day]: "copying" }));
    onCopy(p.entries)
      .then(() => setCopied((c) => ({ ...c, [p.day]: "done" })))
      .catch(() => setCopied(({ [p.day]: _, ...rest }) => rest));
  };

  return (
    <section className="past-meals">
      <div className="list-head">
        <h3>copy a recent {meal.toLowerCase()}</h3>
        <ShowAll count={past.length} short={SHORT} all={all} onToggle={() => setAll(!all)} what={`recent ${meal.toLowerCase()} days`} />
      </div>
      <ul className="results">
        {(all ? past : past.slice(0, SHORT)).map((p) => (
          <li key={p.day} className="past-meal">
            <div className="result-name">
              <b>{dayLabel(p.day, date)} · {Math.round(sumMacros(p.entries).kcal)} kcal</b>
              <small>{p.entries.map((e) => e.name).join(", ")}</small>
            </div>
            <button className="ghost" disabled={disabled || !!copied[p.day]} onClick={() => copy(p)}>
              {copied[p.day] === "done" ? "Copied ✓" : copied[p.day] === "copying" ? "Copying…" : "Copy"}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
