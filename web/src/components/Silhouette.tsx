import type { View } from "@/lib/types";

/** Both years' outlines of one lake: the later one filled, the earlier one as a line. */
export function Silhouette({ before, after }: { before: View; after: View }) {
  const numbers = (before.path + after.path).match(/-?\d+/g)?.map(Number) ?? [];
  if (numbers.length === 0) {
    return <span className="text-sm text-muted">No lake</span>;
  }
  const xs = numbers.filter((_, i) => i % 2 === 0);
  const ys = numbers.filter((_, i) => i % 2 === 1);
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  const [width, height] = [Math.max(...xs) - x, Math.max(...ys) - y];
  const pad = Math.max(width, height) * 0.04;
  return (
    <svg
      viewBox={`${x - pad} ${y - pad} ${width + 2 * pad} ${height + 2 * pad}`}
      className="h-12 w-20"
      aria-hidden="true"
    >
      <path d={after.path} fillRule="evenodd" className="fill-lake/35" />
      <path
        d={before.path}
        fill="none"
        className="stroke-ink"
        strokeWidth={1}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
