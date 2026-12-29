import type { Ref } from "react";
import { current, type Game, STORY_MINUTES, until } from "@/game/rules";

type Props = {
  ref: Ref<HTMLButtonElement>;
  game: Game;
  index: number;
  chosen: boolean;
  flat: boolean;
  onClick: () => void;
};

export const minutes = (seconds: number) => Math.max(Math.ceil(seconds * STORY_MINUTES), 0);

/** Name tag of a village, with a ring that fills as people reach high ground. */
export function Marker({ ref, game, index, chosen, flat, onClick }: Props) {
  const v = game.level.villages[index];
  const s = game.villages[index];
  const done = s.up >= 0.995;
  const left = until(game, v.arrival);
  const alarm = current(game);
  const calling = game.radio?.to === index;
  const status = s.cut
    ? done
      ? "all up"
      : "water is here"
    : !alarm
      ? "quiet"
      : done
        ? "all up"
        : `${minutes(left)} min`;
  const urgent = alarm && !s.warned && !s.cut && left < 26;
  const tone = s.cut && !done ? "text-white/60" : done ? "text-[#7fdcd6]" : s.warned ? "text-white" : "text-signal";
  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      aria-pressed={chosen}
      aria-label={`${v.name}: ${status}, ${Math.round(s.up * 100)} percent on high ground`}
      className={`absolute top-0 left-0 cursor-pointer text-left ${chosen ? "z-10" : ""}`}
      style={flat ? { left: "8%", top: `${22 + index * 7}%` } : undefined}
    >
      <span className={`block ${flat ? "" : `lg:-translate-x-1/2 lg:-translate-y-full ${v.side > 0 ? "max-lg:-translate-x-[calc(100%+1.4rem)]" : "max-lg:translate-x-[1.4rem]"} max-lg:-translate-y-1/3`}`}>
        <span
          className={`flex min-h-11 items-center gap-2 rounded-md py-1 pr-2.5 pl-1.5 leading-tight whitespace-nowrap shadow-lg ${
            chosen ? "bg-ink ring-2 ring-white" : "bg-ink/85 hover:bg-ink"
          }`}
        >
          <svg viewBox="0 0 36 36" className={`size-8 -rotate-90 ${tone}`} aria-hidden="true">
            <circle cx="18" cy="18" r="14" fill="none" stroke="currentColor" strokeOpacity="0.28" strokeWidth="5" />
            <circle
              cx="18"
              cy="18"
              r="14"
              fill="none"
              stroke="currentColor"
              strokeWidth="5"
              pathLength={100}
              strokeDasharray={`${s.up * 100} 100`}
            />
            {(calling || urgent) && (
              <circle cx="18" cy="18" r="6" fill="currentColor" className="motion-safe:animate-pulse" />
            )}
          </svg>
          <span>
            <span className="block text-[0.9rem] font-semibold">{v.name}</span>
            <span className={`block text-[0.82rem] tabular-nums ${tone}`}>{calling ? "calling" : status}</span>
          </span>
        </span>
        {!flat && <span className={`mx-auto block h-3 w-0.5 max-lg:hidden ${chosen ? "bg-white" : "bg-ink/85"}`} />}
      </span>
    </button>
  );
}
