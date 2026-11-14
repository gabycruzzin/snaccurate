import { useState, type FormEvent } from "react";
import { PER_OZ, type Food } from "./api";
import { saveCustomFood, updateCustomFood } from "./db";
import type { LabelValues } from "./labelParse";

type Props = {
  name?: string;
  // Numbers read from a photo of the label; fields it couldn't read start empty and are marked.
  scanned?: LabelValues;
  // One of your foods to change, instead of adding a new one.
  editing?: Food;
  // When editing, offers "delete this food" (asks first). Resolves once it's deleted; throws if it couldn't be.
  onDelete?: () => Promise<void>;
  onSaved: (food: Food) => void;
  onCancel: () => void;
};

const text = (n?: number) => (n == null ? "" : String(n));

// Ounces are entered as such but saved as grams (fl oz as ml), so the food can be logged in either.
type FormUnit = "g" | "ml" | "oz" | "fl oz" | "serving";
const SAVED_AS = { oz: "g", "fl oz": "ml" } as const;
const UNIT_NAME: Record<FormUnit, string> = { g: "grams", ml: "ml", oz: "ounces", "fl oz": "fluid ounces", serving: "" };
// A food saved from ounces ("4 oz", 113.4 g) opens for editing in ounces again.
function inOunces(v?: { servingLabel: string; servingAmount: number; servingUnit: string }) {
  const m = v && /^(\d+(?:\.\d+)?)\s*(fl\.?\s*oz|oz)$/i.exec(v.servingLabel.trim());
  if (!v || !m) return null;
  const unit = /fl/i.test(m[2]) ? "fl oz" : "oz";
  return SAVED_AS[unit] === v.servingUnit && Math.abs(Number(m[1]) * PER_OZ[SAVED_AS[unit]] - v.servingAmount) < 0.6
    ? { unit, amount: m[1] } as const : null;
}

// Add a food that isn't in the database, with the numbers for one serving as the label prints them,
// or change one you added before.
export default function FoodForm({ name: initialName = "", scanned, editing, onDelete, onSaved, onCancel }: Props) {
  const start = editing?.custom ?? scanned;
  const oz = inOunces(editing?.custom);
  const [name, setName] = useState(editing?.custom?.name ?? initialName);
  const [servingLabel, setServingLabel] = useState(oz ? "" : start?.servingLabel ?? "");
  const [amount, setAmount] = useState(oz ? oz.amount : text(start?.servingAmount));
  const [unit, setUnit] = useState<FormUnit>(oz ? oz.unit : start?.servingUnit ?? "g");
  const counted = unit === "serving"; // no weight: one serving is one of something, e.g. a slice
  const [kcal, setKcal] = useState(text(start?.kcal));
  const [protein, setProtein] = useState(text(start?.protein));
  const [carbs, setCarbs] = useState(text(start?.carbs));
  const [fat, setFat] = useState(text(start?.fat));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const remove = async () => {
    setSaving(true);
    try { await onDelete!(); } catch {
      setError("Couldn't delete this food. Check your connection and try again.");
      setSaving(false);
      setConfirmDelete(false);
    }
  };

  const readAnything = scanned && [scanned.kcal, scanned.protein, scanned.carbs, scanned.fat, scanned.servingAmount].some((v) => v != null);
  // After a scan, a field the photo didn't give a number for is highlighted until it's filled in.
  const missing = (v: string) => (scanned && v.trim() === "" ? "missing" : undefined);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const n = (v: string) => (v.trim() === "" ? 0 : Number(v));
    const values = { kcal: n(kcal), protein: n(protein), carbs: n(carbs), fat: n(fat) };
    // "1 slice" or "a slice" → "slice", since a counted food is always counted one at a time.
    const thing = servingLabel.trim().replace(/^(1|one|a|an)\s+/i, "");
    if (!name.trim()) return setError("Give the food a name.");
    if (counted && !thing) return setError("Say what one serving is, like slice or piece.");
    if (!counted && !(Number(amount) > 0)) return setError(`Enter how many ${UNIT_NAME[unit]} one serving is. It's usually in brackets after the serving size.`);
    if (kcal.trim() === "" || Object.values(values).some((v) => !(v >= 0))) return setError("Enter the calories, and numbers only for protein, carbs and fat.");
    setError("");
    setSaving(true);
    try {
      const size = Number(amount);
      const food = counted
        ? { name, servingLabel: thing, servingAmount: 1, servingUnit: unit, ...values }
        : unit === "oz" || unit === "fl oz"
        ? { name, servingLabel: servingLabel.trim() || `${size} ${unit}`, servingAmount: Math.round(size * PER_OZ[SAVED_AS[unit]] * 10) / 10, servingUnit: SAVED_AS[unit], ...values }
        : { name, servingLabel, servingAmount: size, servingUnit: unit, ...values };
      onSaved(await (editing ? updateCustomFood(editing.id, food) : saveCustomFood(food)));
    } catch {
      setError("Couldn't save this food. Check your connection and try again.");
      setSaving(false);
    }
  };

  return (
    <form className="food-form" onSubmit={save}>
      <h3>{editing ? "edit your food" : "add your own food"}</h3>
      {editing && <p className="note">Changes apply from now on. Anything you've already logged keeps its numbers.</p>}
      {scanned && (
        <p className="note">
          {readAnything
            ? "Here's what the photo showed. Add a name, check the numbers against the label, and fill in anything highlighted."
            : "Couldn't read numbers from that photo. Type them in, or try another photo taken closer, flat and in good light."}
        </p>
      )}
      <label>name
        <input value={name} onChange={(e) => setName(e.target.value)} autoFocus={!initialName && !editing} placeholder="e.g. Grandma's tamales" autoCapitalize="sentences" />
      </label>
      <fieldset>
        <legend>one serving</legend>
        <div className={`serving-row${counted ? " counted" : ""}`}>
          <input value={servingLabel} onChange={(e) => setServingLabel(e.target.value)}
            placeholder={counted ? "e.g. slice, piece, cookie" : "e.g. 2/3 cup (optional)"}
            aria-label={counted ? "What one serving is, e.g. slice" : "Serving size as the label words it"} />
          {!counted && (
            <input type="number" inputMode="decimal" min={0} step="any" value={amount} onChange={(e) => setAmount(e.target.value)}
              className={missing(amount)} placeholder={unit === "oz" || unit === "fl oz" ? "4" : "55"} aria-label={`Serving size in ${UNIT_NAME[unit]}`} />
          )}
          <select value={unit} onChange={(e) => setUnit(e.target.value as FormUnit)} aria-label="Serving unit">
            <option value="g">g</option>
            <option value="ml">ml</option>
            <option value="oz">oz</option>
            <option value="fl oz">fl oz</option>
            <option value="serving">no weight</option>
          </select>
        </div>
        {counted && <p className="hint">You'll log it by count (1 slice, 2 slices). Enter the numbers for one.</p>}
      </fieldset>
      <div className="macro-fields">
        {([["calories", kcal, setKcal, "m-kcal"], ["protein (g)", protein, setProtein, "m-protein"], ["carbs (g)", carbs, setCarbs, "m-carbs"], ["fat (g)", fat, setFat, "m-fat"]] as const).map(([label, value, set, cls]) => (
          <label key={label}><span className={cls}>{label}</span>
            <input type="number" inputMode="decimal" min={0} step="any" value={value} onChange={(e) => set(e.target.value)} className={missing(value)} />
          </label>
        ))}
      </div>
      {error && <p className="note error" role="alert">{error}</p>}
      {confirmDelete ? (
        <div className="confirm-delete" role="alert">
          <p>Delete {editing?.name} from your foods? It won't show up in search anymore. Anything you've already logged stays in your diary.</p>
          <div className="form-actions">
            <button type="button" className="link" onClick={() => setConfirmDelete(false)} disabled={saving}>keep it</button>
            <button type="button" className="danger" onClick={remove} disabled={saving}>{saving ? "Deleting…" : "Delete food"}</button>
          </div>
        </div>
      ) : (
      <div className="form-actions">
        {editing && onDelete && <button type="button" className="link delete-food" onClick={() => setConfirmDelete(true)}>delete this food</button>}
        <button type="button" className="link" onClick={onCancel}>cancel</button>
        <button type="submit" disabled={saving}>{saving ? "Saving…" : editing ? "Save changes" : "Save food"}</button>
      </div>
      )}
    </form>
  );
}
