import { type Game, type Result, result, STORY_MINUTES } from "@/game/rules";
import { minutes } from "./Marker";

type Props = {
  game: Game;
  best: number;
  onAgain: () => void;
  onNext?: () => void;
  onLeave: () => void;
};

const BY = { call: "by phone", siren: "by siren", runner: "by the runner" };

type Lesson = { text: string; link: string; source: string };
const LESSONS: Record<"phone" | "siren" | "bridge" | "wide", Lesson> = {
  phone: {
    text: "On 22 August 2025 a shepherd near a glacier in Ghizer saw a flood start at about three in the morning and phoned the villages below. Hundreds of homes were damaged. No deaths were reported.",
    link: "https://www.dawn.com/news/1935018",
    source: "Dawn",
  },
  siren: {
    text: "Sirens can fail. In two outburst floods in Lunana, Bhutan, in 2019 and 2023, the sirens did not sound. People were warned by the roar of the river, the shaking ground and calls from friends and family.",
    link: "https://preparecenter.org/resource/public-warning-and-evacuation-experiences-during-recent-glof-events-2019-and-2023-and-recommendations-for-future-preparedness-insights-from-lunana-bhutan/",
    source: "study summary, Prepare Center",
  },
  bridge: {
    text: "On 7 May 2022 a flood from the lake at Shisper Glacier swept away the Hassanabad bridge on the Karakoram Highway and cut the road between central and upper Hunza.",
    link: "https://www.dawn.com/news/1688567",
    source: "Dawn",
  },
  wide: {
    text: "Hassanabad, below Shisper Glacier, now has a camera on the river and trained volunteers. People there have had to leave their homes just in time more than once.",
    link: "https://www.rferl.org/a/pakistan-mountain-villages-floods-melting-glaciers/32696883.html",
    source: "RFE/RL",
  },
};

function lessonFor(g: Game, r: Result): Lesson {
  if (r.road && r.road.reached === 0) return LESSONS.bridge;
  if (r.villages.some((v) => v.by === "siren")) return LESSONS.siren;
  return g.level.id === "shisper" ? LESSONS.wide : LESSONS.phone;
}

function headline(r: Result): string {
  if (r.percent === 100) return "Everyone reached high ground";
  if (r.percent >= 95) return "Nearly everyone reached high ground";
  if (r.percent >= 75) return "Most people reached high ground";
  if (r.percent > 0) return "The water was faster than the warning";
  return "No warning reached the valley";
}

/** Words for one village: what happened, never a count of the lost. */
function story(v: Result["villages"][number]): string {
  if (v.warnedAt === null) return "No warning before the water";
  const start = `Warned ${BY[v.by ?? "call"]}, ${minutes(Math.max(v.arrival - v.warnedAt, 0))} min before the water`;
  return v.reached === v.people ? start : `${start}. Not enough time for all`;
}

export function EndScreen({ game, best, onAgain, onNext, onLeave }: Props) {
  const r = result(game);
  const lesson = lessonFor(game, r);
  const longest = Math.max(...r.villages.map((v) => v.arrival));
  return (
    <div className="absolute inset-0 overflow-y-auto bg-ink/70 lg:right-auto lg:w-[34rem] lg:bg-transparent">
      <div className="min-h-full bg-ink/95 p-5 sm:p-8" role="region" aria-label="How the round ended">
        <p className="text-milk/80">{game.level.lake}</p>
        <h1 ref={(el) => el?.focus({ preventScroll: true })} tabIndex={-1} className="mt-1 text-3xl font-bold sm:text-4xl" style={{ outline: "none" }}>
          {headline(r)}
        </h1>
        <p className="mt-4 flex items-baseline gap-3">
          <span className="font-display text-5xl font-bold text-[#7fdcd6] tabular-nums">{r.reached}</span>
          <span className="text-milk">
            of {r.people} people were safe in time
            <span className="block text-[0.9rem] text-milk/75">Your best here: {best}%</span>
          </span>
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onAgain}
            className="min-h-12 cursor-pointer rounded-md bg-amber px-5 py-2.5 font-semibold text-umber hover:bg-white focus-visible:outline-white"
          >
            Play again
          </button>
          {onNext && (
            <button
              type="button"
              onClick={onNext}
              className="min-h-12 cursor-pointer rounded-md bg-lake px-5 py-2.5 font-semibold hover:bg-[#12909c] focus-visible:outline-white"
            >
              Next valley
            </button>
          )}
          <button
            type="button"
            onClick={onLeave}
            className="min-h-12 cursor-pointer rounded-md border border-white/30 px-5 py-2.5 hover:border-white focus-visible:outline-white"
          >
            All valleys
          </button>
        </div>

        <h2 className="mt-7 text-lg font-bold">What happened</h2>
        <ol className="mt-2">
          {r.villages.map((v) => (
            <li key={v.name} className="border-t border-white/15 py-2.5">
              <span className="flex items-baseline justify-between gap-3">
                <span className="font-semibold">{v.name}</span>
                <span className={`tabular-nums ${v.reached === v.people ? "text-[#7fdcd6]" : "text-signal"}`}>
                  {v.reached} of {v.people} up
                </span>
              </span>
              <span className="relative mt-1.5 block h-2 rounded-full bg-white/10" aria-hidden="true">
                <span
                  className="absolute inset-y-0 rounded-full bg-[#2aa7b1]"
                  style={{
                    left: `${(Math.min(v.warnedAt ?? v.arrival, v.arrival) / longest) * 100}%`,
                    right: `${100 - (v.arrival / longest) * 100}%`,
                  }}
                />
                <span
                  className="absolute -inset-y-1 w-1 -translate-x-1/2 rounded-full bg-[#b08c62]"
                  style={{ left: `${(v.arrival / longest) * 100}%` }}
                />
              </span>
              <span className="mt-1 block text-[0.9rem] text-milk/80">{story(v)}</span>
            </li>
          ))}
          {r.road && (
            <li className="border-t border-white/15 py-2.5">
              <span className="flex items-baseline justify-between gap-3">
                <span className="font-semibold">The bridge</span>
                <span className={r.road.reached ? "text-[#7fdcd6]" : "text-signal"}>
                  {r.road.reached ? "Closed in time" : "Not closed"}
                </span>
              </span>
              <span className="mt-0.5 block text-[0.9rem] text-milk/80">
                {r.road.reached
                  ? `The ${r.road.people} people on the road were stopped on safe ground.`
                  : `The ${r.road.people} people on the road had no warning.`}
              </span>
            </li>
          )}
        </ol>
        <p className="text-[0.85rem] text-milk/75">
          Blue is the time between the warning and the water, over {Math.round(longest * STORY_MINUTES)} minutes.
        </p>
        {r.falseWarnings > 0 && (
          <p className="mt-4 rounded-md bg-white/10 p-3 text-[0.95rem]">
            {r.falseWarnings === 1 ? "One village" : `${r.falseWarnings} villages`} walked up for the false
            alarm, and moved more slowly for the real one. A false alarm has a price too.
          </p>
        )}
        <div className="mt-6 border-l-4 border-amber pl-4">
          <h2 className="text-lg font-bold">In real life</h2>
          <p className="mt-1 text-[0.98rem] text-milk">
            {lesson.text}{" "}
            <a href={lesson.link} className="text-white underline underline-offset-3" target="_blank" rel="noreferrer">
              {lesson.source}
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}
