import { useState } from "react";
import { updateEntry, type Entry } from "./db";
import { amountIn, baseUnit, factor, modesFor, ozUnit, startMode, withAmount, type AmountMode } from "./entryAmount";
import { countOf, MacroText, MEALS, NumberField } from "./FoodSearch";
import Sheet from "./Sheet";

const STEP = { serving: 0.5, oz: 0.5 };

// Change how much of a logged food you had, or which meal it's in.
export default function EntrySheet({ entry, onSaved, onRemove, onClose }: {
  entry: Entry; onSaved: (e: Entry) => void; onRemove: () => void; onClose: () => void;
}) {
  const [mode, setMode] = useState<AmountMode>(() => startMode(entry));
  const [qty, setQty] = useState(() => amountIn(entry, startMode(entry)));
  const [share, setShare] = useState(1); // how much of the logged amount that is; switching units keeps it exact
  const [changed, setChanged] = useState(false); // the amount, so opening and saving never re-rounds the numbers
  const [meal, setMeal] = useState(entry.meal);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const modes = modesFor(entry);
  const weighed = modes.includes("oz"); // in g or ml; anything else is counted, e.g. slices
  const step = mode === "base" ? (weighed ? 10 : 0.5) : STEP[mode];
  const min = mode === "oz" ? 0.1 : mode === "base" && weighed ? 1 : 0.25;
  const change = (n: number) => { setQty(n); setShare(factor(entry, n, mode)); setChanged(true); };
  const switchTo = (m: AmountMode) => { setMode(m); setQty(amountIn(entry, m, share)); setChanged(true); };
  const unitName = (m: AmountMode) => (m === "serving" ? (qty === 1 ? "serving" : "servings") : m === "oz" ? ozUnit(entry) : countOf(baseUnit(entry.unit), qty));
  const next = changed ? withAmount(entry, qty, mode, share) : entry;

  const save = async () => {
    if (!changed && meal === entry.meal) return onClose();
    setSaving(true);
    setError("");
    try {
      onSaved(await updateEntry(entry.id, { meal, ...(changed ? withAmount(entry, qty, mode, share) : {}) }));
      onClose();
    } catch {
      setError("Couldn't save that change. Check your connection and try again.");
      setSaving(false);
    }
  };

  return (
    <Sheet title="edit food" closeLabel="cancel" onClose={onClose} className="edit-entry">
      <div className="edit-card">
        <b className="edit-name">{entry.name}</b>
        {entry.servings && <small className="note">1 serving = {amountIn(entry, "base", factor(entry, 1, "serving"))} {baseUnit(entry.unit)}</small>}
        <div className="controls edit-amount">
          <div className="stepper">
            <button type="button" className="ghost" onClick={() => change(Math.max(min, Math.ceil(qty / step - 1) * step))} disabled={qty <= min} aria-label="Less">−</button>
            <NumberField inputMode="decimal" min={0} step="any" value={qty} onValue={change} aria-label={`Amount in ${unitName(mode)}`} />
            <button type="button" className="ghost" onClick={() => change(Math.floor(qty / step + 1) * step)} aria-label="More">+</button>
          </div>
          {modes.length > 1 ? (
            <select value={mode} aria-label="Unit" onChange={(e) => switchTo(e.target.value as AmountMode)}>
              {modes.map((m) => <option key={m} value={m}>{unitName(m)}</option>)}
            </select>
          ) : <span className="note">{unitName(mode)}</span>}
        </div>
        <label className="edit-meal">Meal
          <select value={meal} onChange={(e) => setMeal(e.target.value)}>{MEALS.map((m) => <option key={m}>{m}</option>)}</select>
        </label>
        <p className="edit-total"><MacroText m={next} /></p>
        {error && <p className="note error" role="alert">{error}</p>}
        <button type="button" className="edit-save" onClick={save} disabled={saving || !(qty > 0)}>{saving ? "Saving…" : "Save changes"}</button>
        <button type="button" className="link edit-remove" onClick={() => { onRemove(); onClose(); }} disabled={saving}>remove from diary</button>
      </div>
    </Sheet>
  );
}
