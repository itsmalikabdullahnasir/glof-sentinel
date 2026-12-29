const KEY = "glof-valley-best";

export function loadBest(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}");
  } catch {
    return {}; // private windows may block storage
  }
}

export function saveBest(level: string, percent: number): Record<string, number> {
  const best = loadBest();
  best[level] = Math.max(best[level] ?? 0, percent);
  try {
    localStorage.setItem(KEY, JSON.stringify(best));
  } catch {
    // The score is still shown for this visit.
  }
  return best;
}
