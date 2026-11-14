import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import type { Food } from "./api";
import { deleteCustomFood, deleteSavedMeal, loadCustomFoods, loadSavedMeals, type SavedMeal } from "./db";
import FoodForm from "./FoodForm";
import { MacroText, sumMacros } from "./FoodSearch";
import type { LabelValues } from "./labelParse";
import { scanErrorText, scanNutritionLabel } from "./labelReader";
import Sheet from "./Sheet";

const canScan = Capacitor.isNativePlatform();
const FILTER_FROM = 10; // a filter box shows once you have this many foods
const byName = (a: Food, b: Food) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" });

type Form = { editing?: Food; scanned?: LabelValues };

// Every food you've added yourself, A to Z, to add more, change or delete. Logging stays in the diary's "+ add".
export default function YourFoods({ onClose }: { onClose: () => void }) {
  const [foods, setFoods] = useState<Food[] | null>(null);
  const [filter, setFilter] = useState("");
  const [form, setForm] = useState<Form | null>(null);
  const [status, setStatus] = useState("");

  const [meals, setMeals] = useState<SavedMeal[] | null>(null);
  const [confirmMeal, setConfirmMeal] = useState<string | null>(null);
  const [deletingMeal, setDeletingMeal] = useState(false);
  useEffect(() => {
    loadCustomFoods().then((f) => setFoods(f.sort(byName)));
    loadSavedMeals().then(setMeals);
  }, []);
  const removeMeal = async (m: SavedMeal) => {
    setDeletingMeal(true);
    try {
      await deleteSavedMeal(m.id);
      setMeals((list) => (list ?? []).filter((x) => x.id !== m.id));
      setStatus(`Deleted ${m.name}. Anything you've already logged stays in your diary.`);
    } catch {
      setStatus(`Couldn't delete ${m.name}. Check your connection and try again.`);
    }
    setConfirmMeal(null);
    setDeletingMeal(false);
  };

  const scan = async () => {
    setStatus("");
    const result = await scanNutritionLabel();
    if ("values" in result) setForm({ scanned: result.values });
    else setStatus(scanErrorText(result.error));
  };
  const saved = (f: Food) => {
    setFoods((list) => [...(list ?? []).filter((x) => x.id !== f.id), f].sort(byName));
    setStatus(`${form?.editing ? "Updated" : "Saved"} ${f.name}.`);
    setForm(null);
  };
  const remove = (f: Food) => async () => {
    await deleteCustomFood(f.id);
    setFoods((list) => (list ?? []).filter((x) => x.id !== f.id));
    setStatus(`Deleted ${f.name}. Anything you've already logged stays in your diary.`);
    setForm(null);
  };

  const q = filter.trim().toLowerCase();
  const shown = (foods ?? []).filter((f) => !q || f.name.toLowerCase().includes(q));

  return (
    <Sheet title="your foods &amp; meals" onClose={onClose} className="your-foods">
      {form ? (
        <FoodForm key={form.editing?.id ?? "new"} editing={form.editing} scanned={form.scanned}
          onDelete={form.editing ? remove(form.editing) : undefined} onSaved={saved} onCancel={() => setForm(null)} />
      ) : (<>
        <div className="your-foods-actions">
          <button type="button" onClick={() => { setStatus(""); setForm({}); }}>+ Add a food</button>
          {canScan && <button type="button" className="ghost" onClick={scan}>Scan a label</button>}
        </div>
        {status && <p className="note" role="status">{status}</p>}
        {foods === null ? (
          <p className="note">Loading your foods…</p>
        ) : foods.length === 0 ? (
          <p className="note">
            Foods you add yourself show up here, like a family recipe or something from a local bakery. Add one here,
            or from "Can't find it?" when a search comes up empty.
          </p>
        ) : (<>
          {foods.length >= FILTER_FROM && (
            <input className="your-foods-filter" type="search" value={filter} onChange={(e) => setFilter(e.target.value)}
              placeholder="Find one of your foods" aria-label="Find one of your foods" />
          )}
          <ul className="results">
            {shown.map((f) => (
              <li key={f.id}>
                <button type="button" className="result" onClick={() => { setStatus(""); setForm({ editing: f }); }} aria-label={`Edit ${f.name}`}>
                  <span className="result-name">
                    <b>{f.name}</b>
                    <small>{f.serving?.label}: {f.custom && <MacroText m={f.custom} />}</small>
                  </span>
                  <span className="result-kcal">edit</span>
                </button>
              </li>
            ))}
          </ul>
          {shown.length === 0 && <p className="note">None of your foods match "{filter.trim()}".</p>}
          <p className="note your-foods-count">{foods.length} {foods.length === 1 ? "food" : "foods"}</p>
        </>)}
        <h3 className="your-meals-head">your meals</h3>
        {meals === null ? null : meals.length === 0 ? (
          <p className="note">
            Meals you save show up here. In the diary, open a meal like Breakfast and tap "save as a meal". Then it's one tap
            to log it again from "+ Add".
          </p>
        ) : (
          <ul className="results">
            {meals.map((m) => (
              <li key={m.id} className="your-meal">
                <div className="result-name">
                  <b>{m.name}</b>
                  <small>{m.items.map((e) => e.name).join(", ")}</small>
                  <small><MacroText m={sumMacros(m.items)} /></small>
                </div>
                {confirmMeal === m.id ? (
                  <div className="confirm-delete">
                    <p>Delete {m.name}? Anything you've already logged stays in your diary.</p>
                    <div className="form-actions">
                      <button type="button" className="link" onClick={() => setConfirmMeal(null)} disabled={deletingMeal}>keep it</button>
                      <button type="button" className="danger" onClick={() => removeMeal(m)} disabled={deletingMeal}>{deletingMeal ? "Deleting…" : "Delete meal"}</button>
                    </div>
                  </div>
                ) : (
                  <button type="button" className="link" onClick={() => setConfirmMeal(m.id)} aria-label={`Delete ${m.name}`}>delete</button>
                )}
              </li>
            ))}
          </ul>
        )}
      </>)}
    </Sheet>
  );
}
