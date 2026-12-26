import { useId } from "react";

// The day's calories as a cookie that gets eaten: a whole cookie in the morning, crumbs once the target is reached.
// The bites sweep across from one side. They're placed so the cookie left over has the same share of its area as
// there are calories left, so it's a real chart and not only a decoration.

const R = 44; // cookie radius, centered on 0,0
const BITE = 9;
const BITES = [-52, -39.5, -27, -14, -1, 12, 25.5, 38, 51]; // along the bitten edge
const NUDGE = [0, 1.5, -1, 1, -1.5, 1.5, -0.5, 1, 0]; // uneven, like real bites
const CHIPS = [[-25, -18, 4], [-6, -29, 3.2], [-30, 8, 3], [-10, 2, 4.2], [-19, 27, 3.4], [6, 20, 3.6], [15, -14, 3.8], [4, 37, 2.6], [27, 9, 3], [21, 30, 3], [22, -32, 2.8], [-38, -5, 2.2]];

const eatenAt = (x: number, y: number, edge: number) =>
  x > edge || BITES.some((by, i) => (x - edge - NUDGE[i]) ** 2 + (y - by) ** 2 < BITE ** 2);

// Evenly spaced points on the cookie, for measuring how much of it is eaten.
const POINTS: [number, number][] = [];
for (let x = -R; x <= R; x += 2) for (let y = -R; y <= R; y += 2) if (x * x + y * y <= R * R) POINTS.push([x, y]);
export const eatenShare = (edge: number) => POINTS.filter(([x, y]) => eatenAt(x, y, edge)).length / POINTS.length;

// Where the bitten edge has to be for `share` of the cookie to be gone.
export function edgeFor(share: number) {
  let low = -R - BITE - 2, high = R + BITE + 2;
  for (let i = 0; i < 12; i++) {
    const mid = (low + high) / 2;
    if (eatenShare(mid) > share) low = mid; else high = mid;
  }
  return (low + high) / 2;
}

export default function CalorieCookie({ share, size = 112 }: { share: number; size?: number }) {
  const id = useId().replace(/:/g, "");
  const eaten = Math.min(1, Math.max(0, share || 0));
  const edge = eaten > 0 && eaten < 1 ? edgeFor(eaten) : 0;
  const left = Math.round((1 - eaten) * 100);
  return (
    <svg className="calorie-cookie" width={size} height={size} viewBox="-50 -50 100 100" role="img"
      aria-label={eaten >= 1 ? "The cookie is all eaten: you've reached today's calories" : `${left}% of the cookie left, for the calories left today`}>
      <defs>
        <linearGradient id={`${id}g`} x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor="#e08a66" /><stop offset="1" stopColor="#f4c78f" /></linearGradient>
        {eaten > 0 && eaten < 1 && (
          <mask id={`${id}m`} maskUnits="userSpaceOnUse" x="-70" y="-70" width="140" height="140">
            <rect x="-70" y="-70" width="140" height="140" fill="#fff" />
            <rect x={edge} y="-70" width="140" height="140" />
            {BITES.map((y, i) => <circle key={y} cx={edge + NUDGE[i]} cy={y} r={BITE} />)}
          </mask>
        )}
      </defs>
      <circle r={R} className="cookie-plate" />
      {eaten < 1 ? (
        <g transform="rotate(-32)">
          <g mask={eaten > 0 ? `url(#${id}m)` : undefined}>
            <circle r={R} fill={`url(#${id}g)`} />
            {CHIPS.map(([x, y, r]) => <circle key={`${x},${y}`} cx={x} cy={y} r={r} fill="#8a4a2c" />)}
          </g>
        </g>
      ) : (
        <g fill="#e5a077">{/* crumbs */}
          <path d="M-14 6l5-3 4 4-3 5-6-1z" /><path d="M8-9l4-1 2 4-4 2z" /><path d="M12 13l5 1-1 4-5-1z" /><circle cx="-5" cy="-13" r="1.8" /><circle cx="1" cy="17" r="1.6" /><circle cx="-20" cy="-4" r="1.4" /><circle cx="21" cy="3" r="1.5" />
        </g>
      )}
    </svg>
  );
}
