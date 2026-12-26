// Builds src/data/basics.json, the app's list of everyday foods, from the USDA's free food data (FNDDS survey foods).
// Nothing is picked or typed by hand. To update it: download "FNDDS (JSON)" from https://fdc.nal.usda.gov/download-datasets,
// unzip it, then run: node scripts/build-basics.mjs path/to/surveyDownload.json
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const foods = JSON.parse(readFileSync(process.argv[2], "utf8")).SurveyFoods;
const NUTRIENTS = { kcal: 1008, protein: 1003, carbs: 1005, fat: 1004 };
// Survey wording that means "the person didn't say": "Rice, white, cooked, NS as to fat" is simply "Rice, white, cooked".
const tidyName = (s) => s.split(/,\s*/).filter((part) => !/^(NFS|NS as to\b.*)$/i.test(part)).join(", ").replace(/\s+NFS\b/g, "").trim();
const tidyMeasure = (s) => s.replace(/,?\s*(NFS|NS as to\b.*)$/i, "").replace(/\s*\((yield after|no ice|NFS)[^)]*\)/gi, "").trim();
const SKIP_MEASURE = /quantity not specified|guideline amount|cubic inch|surface inch|linear inch|school container|yields|\(with ice\)|before cooking|^1 oz\b/i;
const round1 = (n) => Math.round(n * 10) / 10;

const seen = new Set();
const out = [];
for (const f of foods) {
  const amount = (id) => f.foodNutrients.find((n) => n.nutrient.id === id)?.amount;
  const [kcal, protein, carbs, fat] = Object.values(NUTRIENTS).map(amount);
  const name = tidyName(f.description);
  if (kcal == null || !name || seen.has(name.toLowerCase())) continue;
  if (/^(baby|infant|human milk)|formula/i.test(f.wweiaFoodCategory?.wweiaFoodCategoryDescription ?? "")) continue;
  if (/as ingredient|for use (on|with|in)|industrial/i.test(name)) continue; // only used inside other foods
  seen.add(name.toLowerCase());
  const measures = new Map(); // label -> grams, in the USDA's order (most usual first)
  for (const p of [...f.foodPortions].sort((a, b) => a.sequenceNumber - b.sequenceNumber)) {
    const label = tidyMeasure(p.portionDescription ?? "");
    if (label && p.gramWeight > 0 && !SKIP_MEASURE.test(p.portionDescription) && !measures.has(label)) measures.set(label, round1(p.gramWeight));
  }
  // The amount the USDA assumes when someone doesn't say how much: whichever measure matches it goes first.
  const usual = f.foodPortions.find((p) => /quantity not specified/i.test(p.portionDescription ?? ""))?.gramWeight;
  if (usual && ![...measures.values()].includes(round1(usual))) measures.set("typical amount", round1(usual));
  const list = [...measures].sort((a, b) => Number(b[1] === round1(usual ?? 0)) - Number(a[1] === round1(usual ?? 0))).slice(0, 8);
  out.push([Number(f.foodCode), name, Math.round(kcal), round1(protein ?? 0), round1(carbs ?? 0), round1(fat ?? 0), ...list.flat()]);
}
mkdirSync("src/data", { recursive: true });
writeFileSync("src/data/basics.json", `[\n${out.map((r) => JSON.stringify(r)).join(",\n")}\n]\n`);
console.log(`${out.length} foods`);
