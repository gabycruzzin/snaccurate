// The app used to be called Xochiwell, and saved its settings on the device under that name. This moves them to the new
// name once, so a choice like dark mode isn't lost. A setting already saved under the new name wins.
const RENAMED = ["appearance", "amount-unit", "collapsed-meals"];

export function renameSettings() {
  try {
    for (const name of RENAMED) {
      const old = localStorage.getItem(`xochiwell-${name}`);
      if (old === null) continue;
      if (localStorage.getItem(`snaccurate-${name}`) === null) localStorage.setItem(`snaccurate-${name}`, old);
      localStorage.removeItem(`xochiwell-${name}`);
    }
  } catch { /* no saved settings to move, e.g. in a private window */ }
}
