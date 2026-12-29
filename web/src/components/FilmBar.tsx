import { dateOf } from "@/lib/film";
import { formatDate } from "@/lib/format";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

type Props = {
  from: number;
  to: number;
  day: number;
  playing: boolean;
  onPlay: () => void;
  onSeek: (day: number) => void;
  label: string;
  dark?: boolean;
  /** Drawn behind the handle, in a box 1000 wide and 100 high. */
  children: React.ReactNode;
};

/** Play button and time line of a film. */
export function FilmBar({ from, to, day, playing, onPlay, onSeek, label, dark, children }: Props) {
  const x = (d: number) => ((d - from) / (to - from)) * 100;
  const months = [];
  for (let d = from; d <= to; d++) {
    const date = dateOf(d);
    if (date.endsWith("-01")) months.push({ d, month: Number(date.slice(5, 7)), year: date.slice(0, 4) });
  }
  const soft = dark ? "text-milk/75" : "text-muted";
  return (
    <div className="flex items-start gap-4">
      <button
        type="button"
        onClick={onPlay}
        aria-label={playing ? "Pause" : "Play"}
        className={`grid size-14 shrink-0 cursor-pointer place-items-center rounded-full ${dark ? "bg-milk text-ink hover:bg-white" : "bg-lake text-white hover:bg-deep"}`}
      >
        <svg viewBox="0 0 24 24" className="size-6" fill="currentColor" aria-hidden="true">
          {playing ? <path d="M6 4h4v16H6zM14 4h4v16h-4z" /> : <path d="M7 3.5v17L21 12z" />}
        </svg>
      </button>
      <div className="min-w-0 flex-1">
        <div
          className={`relative h-14 rounded-md has-[input:focus-visible]:outline-3 has-[input:focus-visible]:outline-offset-4 ${dark ? "has-[input:focus-visible]:outline-milk" : "has-[input:focus-visible]:outline-lake"}`}
        >
          <svg
            viewBox="0 0 1000 100"
            preserveAspectRatio="none"
            className="absolute inset-0 h-full w-full"
            aria-hidden="true"
          >
            {children}
          </svg>
          <div
            className={`pointer-events-none absolute -inset-y-1 w-0.5 -translate-x-1/2 ${dark ? "bg-white" : "bg-ink"}`}
            style={{ left: `${x(day)}%` }}
          >
            <span
              className={`absolute -bottom-1 left-1/2 size-4 -translate-x-1/2 rounded-full ${dark ? "bg-white" : "bg-ink"}`}
            />
          </div>
          <input
            type="range"
            min={from}
            max={to}
            value={day}
            onChange={(e) => onSeek(Number(e.target.value))}
            aria-label={label}
            aria-valuetext={formatDate(dateOf(day))}
            className="absolute inset-0 h-full w-full cursor-ew-resize touch-pan-y opacity-0"
          />
        </div>
        <div className={`@container relative mt-2 h-5 text-sm ${soft}`} aria-hidden="true">
          {months.map(({ d, month, year }) => (
            <span
              key={d}
              className={`absolute -translate-x-1/2 whitespace-nowrap ${month % 6 === 1 ? "" : month === 2 ? "hidden" : month % 6 === 4 ? "@max-md:hidden" : "@max-2xl:hidden"}`}
              style={{ left: `${Math.min(Math.max(x(d), 2), 97)}%` }}
            >
              {month === 1 ? year : MONTHS[month - 1]}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
