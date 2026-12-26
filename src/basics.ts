import { matchesQuery, sameWord, words, type Food } from "./api";

// Everyday foods without a brand (an egg, a banana, cooked rice), from the USDA's free food data. The whole list ships
// with the app, so it's instant and works offline. src/data/basics.json is made by scripts/build-basics.mjs.

type Row = [code: number, name: string, kcal: number, protein: number, carbs: number, fat: number, ...measures: (string | number)[]];
type Basic = { food: Food; name: string; words: string[]; parts: string[][] };

let list: Promise<Basic[]> | undefined;
// Loaded the first time it's needed. A failed load is tried again next time.
export const loadBasics = () => (list ??= import("./data/basics.json").then((m) => (m.default as Row[]).map(toBasic)).catch((e) => { list = undefined; throw e; }));

function toBasic([code, name, kcal, protein, carbs, fat, ...rest]: Row): Basic {
  const measures = [];
  for (let i = 0; i < rest.length; i += 2) {
    const amount = rest[i + 1] as number;
    measures.push({ amount, unit: "g", label: `${rest[i]} (${amount} g)` });
  }
  return {
    name, words: words(name), parts: name.split(",").map(words), // "Rice" / "white" / "cooked"
    food: { id: `usda:${code}`, name, basic: true, per100g: { kcal, protein, carbs, fat }, serving: measures[0], measures: measures.length > 1 ? measures : undefined },
  };
}

// Words for the plain way to have a food, and for things added to it or made from it.
const PLAIN = new Set(["raw", "cooked", "whole", "plain", "brewed", "white", "regular", "baked", "boiled", "grilled", "roasted", "poached", "scrambled", "or"]);
const EXTRA = new Set(["with", "and", "made", "from", "added", "breaded", "coated", "canned", "frozen", "flavored", "flavor", "dried", "restaurant",
  "fast", "school", "sauce", "imitation", "substitute", "chips", "powder", "powdered", "dehydrated", "dry", "mix", "yolk", "only", "pickled", "candied", "nectar", "low", "reduced", "diet", "light", "creamed"]);

// How well a food fits what was typed. USDA names start with the food itself ("Egg, whole, raw"), so a name that starts
// with your words, and has the least added to it, is the plain version you most likely mean.
function fit(b: Basic, q: string[]): number {
  const has = (w: string) => q.some((x) => sameWord(x, w));
  const exact = q.filter((w) => b.words.some((x) => sameWord(x, w))).length / q.length; // whole words over beginnings of words
  let s = 3 * exact;
  const isQuery = (part: string[] = []) => part.length === q.length && q.every((w) => part.some((x) => sameWord(x, w)));
  if (isQuery(b.parts[0])) s += 5;
  else if (isQuery(b.parts[1])) s += 4.5; // "Fish, salmon", "Cheese, Cheddar"
  else if (b.words[0] && has(b.words[0])) s += 3;
  for (const w of b.words) if (!has(w)) s -= EXTRA.has(w) ? 1 : PLAIN.has(w) ? 0.1 : 0.45;
  return s;
}

export async function searchBasics(query: string, limit: number): Promise<Food[]> {
  const q = words(query);
  if (!q.length) return [];
  return (await loadBasics()).filter((b) => matchesQuery(b.name, query))
    .map((b, i) => ({ b, i, s: fit(b, q) })).sort((x, y) => y.s - x.s || x.i - y.i).slice(0, limit).map((x) => x.b.food);
}
