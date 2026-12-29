import * as rules from "@/game/rules";
import { Icon, type IconName } from "./icons";
import { minutes } from "./Marker";

export type Pick = number | "bridge";

type ActionProps = {
  icon: IconName;
  label: string;
  detail: string;
  block: rules.Block;
  /** From 0 to 1 while the action runs. */
  progress?: number;
  strong?: boolean;
  onClick: () => void;
};

function Action({ icon, label, detail, block, progress, strong, onClick }: ActionProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={block !== null}
      className={`relative flex min-h-16 flex-1 cursor-pointer flex-col items-start justify-center overflow-hidden rounded-md px-3 py-2 text-left leading-tight focus-visible:outline-white disabled:cursor-default ${
        block === null ? (strong ? "bg-amber text-umber hover:bg-white" : "bg-lake hover:bg-[#12909c]") : "bg-white/10 text-white/55"
      }`}
    >
      {progress !== undefined && (
        <span className="absolute inset-y-0 left-0 bg-white/20" style={{ width: `${progress * 100}%` }} aria-hidden="true" />
      )}
      <span className="relative flex items-center gap-2 font-semibold">
        <Icon name={icon} className="size-5 max-[26rem]:size-4" />
        {label}
      </span>
      <span className="relative mt-0.5 text-[0.82rem] opacity-85">{block ?? detail}</span>
    </button>
  );
}

const SHORT: Record<string, string> = {
  surge: "Rising fast",
  spike: "One jump, then normal",
  lost: "Gone silent",
  full: "Lake was very full",
  low: "Lake was small",
  hidden: "Only cloud",
};

function Check({ icon, label, cost, left, length, answer, onClick, block }: {
  icon: IconName;
  label: string;
  cost: string;
  left: number | undefined;
  length: number;
  answer: string;
  onClick: () => void;
  block: rules.Block;
}) {
  const running = left !== undefined && left > 0;
  const done = left === 0;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={block !== null || left !== undefined}
      className={`relative min-h-16 flex-1 cursor-pointer overflow-hidden rounded-md border px-2.5 py-2 text-left leading-tight focus-visible:outline-white disabled:cursor-default ${block && !done && !running ? "opacity-50" : ""} ${
        done ? "border-milk bg-milk text-ink" : "border-white/30 bg-white/5 enabled:hover:border-white"
      }`}
    >
      {running && (
        <span className="absolute inset-y-0 left-0 bg-white/20" style={{ width: `${(1 - left / length) * 100}%` }} aria-hidden="true" />
      )}
      <span className="relative flex items-center gap-1.5 text-[0.92rem] font-semibold">
        <Icon name={icon} className="size-4.5" />
        {label}
      </span>
      <span className={`relative mt-0.5 block text-[0.82rem] ${done ? "font-semibold" : "text-white/75"}`}>
        {done ? answer : running ? "Waiting" : cost}
      </span>
    </button>
  );
}

function hint(g: rules.Game): string {
  const alarm = rules.current(g);
  const { level } = g;
  if (!alarm) return g.falseWarnings || g.alarms[0].at ? "Quiet for now. Keep the radio close." : "All quiet. The radio is on.";
  if (!g.known && level.falseFirst > 0 && !Object.keys(alarm.checks).length) {
    return "It may be false. Checking takes time, and so does walking uphill.";
  }
  const next = level.villages.findIndex(
    (_, i) => !g.villages[i].warned && !g.villages[i].cut && g.runner.to !== i && g.radio?.to !== i,
  );
  if (next >= 0 && level.falseFirst === 0) {
    const v = level.villages[next];
    if (v.noSignal && g.runner.to === null) return `Phones do not work in ${v.name}. Send the runner early.`;
    if (v.siren) return `${v.name} has a siren. It costs no call.`;
    return `${v.name} has had no warning yet.`;
  }
  const over = level.villages.findIndex((v, i) => v.overBridge && g.villages[i].up < 1 && !g.villages[i].cut);
  if (level.bridge && !g.bridge.closed && !g.bridge.cut) {
    return over >= 0
      ? `${level.villages[over].name} must cross the bridge to get up. Close it after them.`
      : "The bridge is still open, with cars on it.";
  }
  if (level.villages.some((_, i) => g.villages[i].warned === "siren" && g.villages[i].up < 1 && !g.villages[i].cut)) {
    return "After a siren many people wait. A call gets them moving.";
  }
  return g.known ? "The water is on its way." : "Is it true?";
}

type Props = {
  game: rules.Game;
  act: (choice: (now: rules.Game) => void) => void;
  pick: Pick;
  waiting: boolean;
  paused: boolean;
  fast: boolean;
  onFast: () => void;
};

export function Controls({ game: g, act, pick, waiting, paused, fast, onFast }: Props) {
  const { level } = g;
  const alarm = rules.current(g);
  const radio = g.radio;
  const dialled = (to: Pick) =>
    radio && radio.to === to ? 1 - radio.left / radio.length : undefined;
  // Nothing left for the player to do but watch.
  const settled =
    g.known &&
    !radio &&
    g.runner.to === null &&
    (!level.bridge || g.bridge.closed || g.bridge.cut) &&
    g.villages.every((x) => x.cut || x.up >= 1 || (x.warned && x.warned !== "siren"));
  const v = typeof pick === "number" ? level.villages[pick] : null;
  const s = typeof pick === "number" ? g.villages[pick] : null;
  return (
    <div className="absolute inset-x-0 bottom-0 bg-ink/92 px-3 pt-2.5 pb-3 sm:px-4" inert={paused}>
      <div className="mx-auto mb-2 flex max-w-6xl items-center justify-between gap-4">
        <p className="text-[0.95rem] text-milk">{settled ? "Everyone who can be warned is warned." : hint(g)}</p>
        {settled && (
          <button
            type="button"
            onClick={onFast}
            aria-pressed={fast}
            className="-my-1 min-h-11 shrink-0 cursor-pointer rounded-md bg-amber px-4 font-semibold text-umber hover:bg-white focus-visible:outline-white"
          >
            {fast ? "Normal speed" : "Let time run"}
          </button>
        )}
      </div>
      <div className="mx-auto grid max-w-6xl gap-x-6 gap-y-3 lg:grid-cols-[5fr_7fr]">
        <div>
          <div className="mb-1.5 flex min-h-8 items-center justify-between gap-3">
            <h2 className="font-display text-base font-bold">
              {waiting ? "No alarm" : g.known ? "The alarm is real" : "Is the alarm true?"}
            </h2>
            {!waiting && !g.known && level.falseFirst > 0 && (
              <button
                type="button"
                onClick={() => act((now) => rules.standDown(now))}
                className="-my-1.5 min-h-11 cursor-pointer px-2 text-[0.92rem] text-milk underline underline-offset-3 hover:text-white"
              >
                It is false, call it off
              </button>
            )}
          </div>
          <div className="flex gap-2">
            <Check
              icon="gauge"
              label="Gauge"
              cost="Quick, free"
              left={alarm?.checks.gauge}
              length={rules.GAUGE_TIME}
              answer={alarm ? SHORT[alarm.gauge] : ""}
              block={alarm && !g.known ? null : "No alarm"}
              onClick={() => act((now) => rules.readGauge(now))}
            />
            <Check
              icon="sky"
              label="Satellite"
              cost="Slow, free"
              left={alarm?.checks.sky}
              length={rules.SATELLITE_TIME}
              answer={alarm ? SHORT[alarm.sky] : ""}
              block={alarm && !g.known ? null : "No alarm"}
              onClick={() => act((now) => rules.askSatellite(now))}
            />
            <Check
              icon="lookout"
              label="Shepherd"
              cost={g.calls < 1 ? "No calls left" : "Sure, 1 call"}
              left={alarm?.checks.lookout}
              length={rules.LOOKOUT_TIME}
              answer="The dam is gone"
              block={g.known ? "Known" : rules.whyNotLookout(g)}
              onClick={() => act((now) => rules.askLookout(now))}
            />
          </div>
        </div>
        <div>
          <div className="mb-1.5 flex min-h-8 items-center justify-between gap-3">
            <h2 className="font-display text-base font-bold">{v ? v.name : "The bridge"}</h2>
            <p className="text-[0.88rem] text-milk/85 tabular-nums">
              {v && s
                ? `${v.km} km down the river, ${Math.round(s.up * v.people)} of ${v.people} people up`
                : g.bridge.cut
                  ? "Carried away"
                  : `${level.bridge?.travellers} people on the road`}
            </p>
          </div>
          <div className="flex gap-2">
            {typeof pick === "number" ? (
              <>
                <Action
                  icon="call"
                  label="Call"
                  detail="Costs 1 call"
                  strong
                  block={rules.whyNotCall(g, pick)}
                  progress={dialled(pick)}
                  onClick={() => act((now) => rules.call(now, pick))}
                />
                <Action
                  icon="siren"
                  label="Siren"
                  detail="At once, some wait"
                  block={rules.whyNotSiren(g, pick)}
                  onClick={() => act((now) => rules.siren(now, pick))}
                />
                <Action
                  icon="runner"
                  label="Runner"
                  detail={`There in ${minutes(rules.runnerTime(g, pick))} min`}
                  block={rules.whyNotRunner(g, pick)}
                  onClick={() => act((now) => rules.sendRunner(now, pick))}
                />
              </>
            ) : (
              <Action
                icon="bridge"
                label="Close the bridge"
                detail="Costs 1 call"
                strong
                block={rules.whyNotBridge(g)}
                progress={dialled("bridge")}
                onClick={() => act((now) => rules.closeBridge(now))}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
