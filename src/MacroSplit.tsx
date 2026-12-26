import type { Macros } from "./api";

// Calories per gram, used to turn grams into each macro's share of the calories.
const KCAL_PER_GRAM = { protein: 4, carbs: 4, fat: 9 } as const;
export const PARTS: [keyof typeof KCAL_PER_GRAM, string][] = [["protein", "Protein"], ["carbs", "Carbs"], ["fat", "Fat"]];

// Where the calories came from, as one snack bar split into protein, carbs and fat, with shares and grams below.
export default function MacroSplit({ total }: { total: Macros }) {
  const kcal = PARTS.map(([k]) => total[k] * KCAL_PER_GRAM[k]);
  const sum = kcal.reduce((a, b) => a + b, 0);
  // Whole percents that always add up to 100: round down, then give the leftover points to the largest remainders.
  const exact = kcal.map((c) => (sum ? (c / sum) * 100 : 0));
  const pct = exact.map(Math.floor);
  const leftover = sum ? 100 - pct.reduce((a, b) => a + b, 0) : 0;
  exact.map((s, i) => [s - Math.floor(s), i]).sort((a, b) => b[0] - a[0]).slice(0, leftover).forEach(([, i]) => pct[i]++);

  return (
    <div className="macro-split">
      <div className="snack-bar" role="img"
        aria-label={sum ? `Calories by macro: ${PARTS.map(([, label], i) => `${label} ${pct[i]}%`).join(", ")}` : "No calories logged yet"}>
        {PARTS.map(([k], i) => kcal[i] > 0 && <i key={k} style={{ flexGrow: kcal[i], background: `var(--c-${k})` }} />)}
      </div>
      <div className="macro-cols">
        {PARTS.map(([k, label], i) => (
          <div key={k} className="macro-col" data-k={k}>
            <span className="macro-name">{label}</span>
            <span><b>{sum ? `${pct[i]}%` : "–"}</b> <small>{Math.round(total[k])} g</small></span>
          </div>
        ))}
      </div>
    </div>
  );
}
