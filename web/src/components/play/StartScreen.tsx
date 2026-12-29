import { LEVELS } from "@/game/levels";
import { Icon } from "./icons";

type Props = {
  chosen: number;
  best: Record<string, number>;
  light: boolean;
  loud: boolean;
  onChoose: (index: number) => void;
  onStart: () => void;
  onSound: () => void;
};

export const shortName = (lake: string) => lake.replace(" Glacier lake", "").replace("Lake near ", "");
const WHEN = { day: "Day", dusk: "Evening", night: "Night" };

export function StartScreen({ chosen, best, loud, onChoose, onStart, onSound }: Props) {
  const level = LEVELS[chosen];
  return (
    <div className="absolute inset-x-0 bottom-0 bg-ink/92 px-4 pt-3 pb-4 sm:p-6 lg:inset-y-0 lg:right-auto lg:flex lg:w-[29rem] lg:flex-col lg:justify-center lg:p-10">
      <h1 className="text-3xl font-bold sm:text-5xl">The valley below</h1>
      <p className="mt-2 text-milk max-sm:text-[0.95rem] max-sm:leading-snug">
        A glacier lake breaks its dam. You have a radio, a few calls and some minutes. Get every
        village to high ground before the water comes.
      </p>
      <div role="group" aria-label="Choose a valley" className="mt-3 grid grid-cols-3 gap-2 lg:mt-7 lg:grid-cols-1">
        {LEVELS.map((l, i) => (
          <button
            key={l.id}
            type="button"
            aria-pressed={i === chosen}
            onClick={() => onChoose(i)}
            className="min-h-16 cursor-pointer rounded-md border border-white/25 px-3 py-2 text-left leading-tight hover:border-white focus-visible:outline-white aria-pressed:border-amber aria-pressed:bg-white/10"
          >
            <span className="flex flex-wrap justify-between gap-x-3">
              <span className="font-semibold max-lg:text-[0.95rem]">{shortName(l.lake)}</span>
              <span className="text-[0.88rem] text-milk/80">{WHEN[l.light]}</span>
            </span>
            <span className="mt-0.5 block text-[0.9rem] text-milk/80 max-lg:hidden">{l.title}</span>
            {best[l.id] !== undefined && (
              <span className="mt-0.5 block text-[0.85rem] text-amber">Best: {best[l.id]}% reached</span>
            )}
          </button>
        ))}
      </div>
      <p className="mt-2.5 min-h-[3.9rem] max-sm:text-[0.9rem] text-[0.95rem] leading-snug text-milk/85 lg:mt-5">{level.about}</p>
      <div className="mt-2 flex gap-2 lg:mt-5">
        <button
          type="button"
          onClick={onStart}
          className="min-h-13 flex-1 cursor-pointer rounded-md bg-amber px-6 py-3 font-display text-lg font-bold text-umber hover:bg-white focus-visible:outline-white"
        >
          Turn on the radio
        </button>
        <button
          type="button"
          onClick={onSound}
          aria-pressed={loud}
          aria-label="Sound"
          className="grid w-13 cursor-pointer place-items-center rounded-md border border-white/25 hover:border-white focus-visible:outline-white aria-pressed:bg-lake"
        >
          <Icon name={loud ? "sound" : "silent"} />
        </button>
      </div>
      <p className="mt-2.5 text-[0.82rem] leading-snug text-milk/75">
        Simplified for play. Village names and river distances are real. The number of people, the
        times and the shape of the valley are made up.
      </p>
    </div>
  );
}
