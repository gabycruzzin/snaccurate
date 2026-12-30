import type { Macros } from "./api";

// One short, friendly line for today, picked for the time of day. It mentions only protein and calories.
// Rules: say what would help and never "you're behind"; being above a target is normal; suggest dinner only from mid-afternoon
// to early evening and only if it isn't logged yet; never suggest eating more late at night, or eating less to make up for a day.
const LUNCH = 11, AFTERNOON = 15, NIGHT = 20; // hours when the message changes

export function greeting(entries: { meal: string }[], total: Macros, goals: Macros, targetsOn: boolean, hour: number): string {
  const hello = hour < 12 ? "Morning!" : hour < 18 ? "Hi there!" : "Evening!";
  if (!entries.length) return `${hello} Log something whenever it suits you.`;
  if (!targetsOn) return `Nice, ${entries.length} ${entries.length === 1 ? "thing" : "things"} logged today.`;
  if (goals.kcal > 0 && total.kcal > goals.kcal) return "You're a bit above today's target. Totally normal, it's the week that matters.";

  const protein = Math.round(total.protein), goal = goals.protein;
  if (goal > 0 && protein >= goal) return "That's your protein goal for today. Nice!";
  const share = goal > 0 ? total.protein / goal : 1;

  if (hour < LUNCH) return goal > 0 && protein >= 10 ? `Good start, ${protein} g of protein already.` : "Good start to the day.";
  if (hour < AFTERNOON) {
    if (goal <= 0 || protein < 10) return "Nice going so far.";
    return share >= 0.25 ? `You're right on track, with ${protein} g of protein so far.` : `Nice going, ${protein} g of protein so far.`;
  }
  if (hour >= NIGHT || entries.some((e) => e.meal === "Dinner")) {
    return goal > 0 && share >= 0.5 ? `${protein} g of protein today. Nice work.` : "Nice work logging today.";
  }

  // Mid-afternoon to early evening, with dinner still to come.
  const left = goals.kcal - total.kcal, room = goals.kcal > 0 ? left / goals.kcal : 0.4;
  if (goals.kcal > 0 && left < 200) return "You're close to today's calories. Still enjoy your dinner, it's the week that matters.";
  const tight = room < 0.25, about = (Math.round(left / 50) * 50).toLocaleString("en-US");
  if (share < 0.5) {
    return tight ? `About ${about} calories left. Something lean with protein would fit nicely.`
      : `${Math.round(goal) - protein} g of protein to go. A dinner with plenty of protein would help.`;
  }
  if (tight) return `About ${about} calories left for dinner. Something light would fit nicely.`;
  if (room > 0.5) return `About ${about} calories left, so there's plenty of room for a good dinner.`;
  return goal > 0 ? `You're right on track, with ${protein} g of protein so far.` : "You're right on track today.";
}
