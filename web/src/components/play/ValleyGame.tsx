"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LEVELS } from "@/game/levels";
import * as rules from "@/game/rules";
import { Scene } from "@/game/scene";
import { Sound } from "@/game/sound";
import { Controls, type Pick } from "./Controls";
import { EndScreen } from "./EndScreen";
import { Icon } from "./icons";
import { Marker } from "./Marker";
import { loadBest, saveBest } from "./best";
import { shortName, StartScreen } from "./StartScreen";

type Phase = "start" | "play" | "end";
const calmNow = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Free space around the valley, in pixels, for each screen. */
function margins(width: number, phase: Phase): [number, number, number, number] {
  if (width >= 1024) {
    if (phase === "start") return [70, 30, -20, 490];
    if (phase === "end") return [70, 30, -20, 570];
    return [120, 50, 165, 50];
  }
  return phase === "play" ? [150, 30, 318, 30] : [20, 24, 372, 24];
}

export function ValleyGame() {
  const stage = useRef<HTMLDivElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const scene = useRef<Scene | null>(null);
  const game = useRef<rules.Game | null>(null);
  const sound = useRef<Sound | null>(null);
  const pins = useRef<(HTMLButtonElement | null)[]>([]);
  const bridgePin = useRef<HTMLButtonElement>(null);
  const live = useRef({ paused: false, slow: false, fast: false, phase: "start" as Phase, seen: 0, hud: 0, sharp: 1, slowness: 0 });

  const [levelIndex, setLevelIndex] = useState(0);
  const [phase, setPhase] = useState<Phase>("start");
  const [pick, setPick] = useState<Pick>(0);
  const [paused, setPaused] = useState(false);
  const [slow, setSlow] = useState(false);
  const [fast, setFast] = useState(false);
  const [loud, setLoud] = useState(false);
  const [round, setRound] = useState(0);
  const [flat, setFlat] = useState(false);
  const [news, setNews] = useState<rules.Event[]>([]);
  const [best, setBest] = useState<Record<string, number>>({});
  // The game itself lives in `game` and changes sixty times a second. The panels show a copy.
  const [g, setShown] = useState<rules.Game | null>(null);
  const level = LEVELS[levelIndex];

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- saved scores exist only in the browser
    setBest(loadBest());
  }, []);
  useEffect(() => {
    live.current.paused = paused;
    live.current.slow = slow;
    live.current.fast = fast;
    live.current.phase = phase;
  }, [paused, slow, fast, phase]);

  const size = useCallback(() => {
    const box = stage.current;
    if (!box) return;
    const ratio = Math.min(window.devicePixelRatio || 1, box.clientWidth < 700 ? 1.75 : 1.5) * live.current.sharp;
    scene.current?.resize(box.clientWidth, box.clientHeight, ratio, margins(box.clientWidth, live.current.phase));
  }, []);

  // One scene for each valley and each round.
  useEffect(() => {
    const canvas = document.createElement("canvas");
    canvas.className = "h-full w-full";
    holder.current?.replaceChildren(canvas);
    let made: Scene | null = null;
    try {
      made = new Scene(canvas, LEVELS[levelIndex], calmNow());
    } catch (problem) {
      console.warn("The valley cannot be drawn here.", problem);
    }
    scene.current = made;
    size();
    const watch = new ResizeObserver(size);
    if (stage.current) watch.observe(stage.current);
    return () => {
      watch.disconnect();
      made?.dispose();
      scene.current = null;
    };
  }, [levelIndex, round, size]);
  useEffect(size, [phase, size]);

  // The clock.
  useEffect(() => {
    let frame = 0;
    let last = 0;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const real = last ? Math.min((now - last) / 1000, 0.1) : 0;
      last = now;
      if (document.hidden) return;
      const s = live.current;
      // On a slow graphics card, draw fewer pixels rather than fewer pictures.
      s.slowness = s.slowness * 0.95 + (real > 0.03 ? 0.05 : 0);
      if (s.slowness > 0.7 && s.sharp > 0.4) {
        s.sharp *= 0.75;
        s.slowness = 0;
        size();
      }
      const g = game.current;
      const view = scene.current;
      const passed = s.paused && s.phase === "play" ? 0 : real * (s.fast ? 4 : s.slow ? 0.5 : 1);
      if (g && s.phase === "play" && passed > 0) {
        for (let left = passed; left > 0; left -= 1 / 60) rules.step(g, Math.min(left, 1 / 60));
        if (g.events.length > s.seen) {
          const fresh = g.events.slice(s.seen);
          s.seen = g.events.length;
          for (const e of fresh) {
            sound.current?.play(e.kind);
            if (e.village !== undefined && ["call", "siren", "runner"].includes(e.kind)) view?.ring(e.village);
          }
          setNews((old) => [...old, ...fresh].slice(-3));
        }
        if (g.over) {
          const r = rules.result(g);
          setBest(saveBest(g.level.id, r.percent));
          setPhase("end");
        }
      }
      if (view) {
        const hide = s.phase === "play" && !(g?.known && rules.current(g)?.real);
        const goal = hide ? 0 : 1;
        view.reveal += Math.sign(goal - view.reveal) * Math.min(Math.abs(goal - view.reveal), real * (goal ? 0.45 : 1.2));
        view.render(s.paused && s.phase === "play" ? 0 : passed, g);
        pins.current.forEach((pin, i) => {
          if (!pin) return;
          const p = view.pin(i);
          // On a phone the names stand beside the river, and must not run off the screen.
          const room = pin.offsetWidth + 27;
          const wide = view.size.width;
          const x = wide >= 1024 ? p.x : g?.level.villages[i].side === 1 ? Math.max(p.x, room) : Math.min(p.x, wide - room);
          pin.style.transform = `translate(${x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
        });
        const b = view.pinBridge();
        if (b && bridgePin.current) {
          bridgePin.current.style.transform = `translate(${b.x.toFixed(1)}px, ${b.y.toFixed(1)}px)`;
        }
        sound.current?.roar(s.phase === "play" ? view.roar : 0);
      }
      if (now - s.hud > 110) {
        s.hud = now;
        setShown(g && { ...g });
        setFlat(!view);
      }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [size]);
  useEffect(
    () => () => {
      sound.current?.close();
      sound.current = null;
    },
    [],
  );

  function begin(index = levelIndex) {
    setLevelIndex(index);
    // A new number each time, so that the alarms are not the same twice.
    game.current = rules.newGame(LEVELS[index], (Date.now() % 1e9) + round);
    setShown({ ...game.current });
    live.current.seen = 0;
    setRound(round + 1);
    setNews([]);
    setPick(0);
    setPaused(false);
    setFast(false);
    setPhase("play");
    stage.current?.scrollIntoView({ block: "start", behavior: "instant" });
    stage.current?.focus({ preventScroll: true });
  }
  function leave() {
    game.current = null;
    setPhase("start");
    setRound(round + 1);
  }
  function choose(index: number) {
    game.current = null;
    setLevelIndex(index);
  }
  function toggleSound() {
    const next = !loud;
    if (next && !sound.current) sound.current = new Sound();
    sound.current?.mute(!next);
    setLoud(next);
  }

  /** Runs a choice of the player on the real game, and shows the result at once. */
  function act(choice: (now: rules.Game) => void) {
    if (!game.current) return;
    choice(game.current);
    setShown({ ...game.current });
  }

  const playing = phase === "play" && g !== null;

  useEffect(() => {
    if (!playing) return;
    const onKey = (e: KeyboardEvent) => {
      const now = game.current;
      if (!now || e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key.toLowerCase();
      const n = Number(key);
      if (key === "p") setPaused((p) => !p);
      else if (n >= 1 && n <= now.level.villages.length) setPick(n - 1);
      else if (live.current.paused) return;
      else if (key === "g") rules.readGauge(now);
      else if (key === "l") rules.askSatellite(now);
      else if (key === "a") rules.askLookout(now);
      else if (key === "b") rules.closeBridge(now);
      else if (typeof pick === "number" && key === "c") rules.call(now, pick);
      else if (typeof pick === "number" && key === "s") rules.siren(now, pick);
      else if (typeof pick === "number" && key === "r") rules.sendRunner(now, pick);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [playing, pick]);

  // Dragging sideways turns the valley a little.
  const drag = useRef<number | null>(null);
  const alarm = g ? rules.current(g) : null;
  const clock = g ? Math.floor(g.time * rules.STORY_MINUTES) : 0;
  const start = { day: 11 * 60, dusk: 17 * 60 + 40, night: 2 * 60 + 10 }[level.light] + clock;
  const time = `${String(Math.floor(start / 60) % 24).padStart(2, "0")}:${String(start % 60).padStart(2, "0")}`;
  const light = level.light === "day";

  return (
    <section
      ref={stage}
      tabIndex={-1}
      aria-label="The valley below, a game"
      className={`relative min-h-[40rem] ${phase === "start" ? "h-[calc(100svh-10.3rem)] sm:h-[calc(100svh-6.8rem)]" : "h-[100svh]"} overflow-hidden bg-ink text-white outline-none select-none`}
    >
      <div
        ref={holder}
        className="absolute inset-0 touch-pan-y"
        aria-hidden="true"
        onPointerDown={(e) => {
          drag.current = e.clientX;
        }}
        onPointerMove={(e) => {
          if (drag.current === null || !scene.current) return;
          const turn = scene.current.turn - (e.clientX - drag.current) * 0.0022;
          scene.current.turn = Math.min(Math.max(turn, -0.4), 0.4);
          drag.current = e.clientX;
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
        onPointerLeave={() => {
          drag.current = null;
        }}
      />

      {playing && (
        <>
          <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-3 sm:p-4">
            <div className="flex items-stretch gap-2">
              <p className="rounded-md bg-ink/85 px-3 py-1.5">
                <span className="block font-display text-2xl leading-none font-bold tabular-nums">{time}</span>
                <span className="text-xs whitespace-nowrap text-milk/80">{shortName(level.lake)}</span>
              </p>
              <p className="rounded-md bg-ink/85 px-3 py-1.5" aria-label={`${g.calls} calls left`}>
                <span className="flex h-6 items-center gap-1.5" aria-hidden="true">
                  {Array.from({ length: level.calls }, (_, i) => (
                    <Icon key={i} name="call" className={`size-4 ${i < g.calls ? "text-signal" : "text-white/25"}`} />
                  ))}
                </span>
                <span className="text-xs text-milk/80" aria-hidden="true">
                  {g.radio ? "Radio in use" : "Calls left"}
                </span>
              </p>
            </div>
            <div className="flex gap-1.5">
              <button type="button" className={round_} onClick={() => setSlow(!slow)} aria-pressed={slow} aria-label="Half speed">
                <span className="text-sm font-semibold">{slow ? "½×" : "1×"}</span>
              </button>
              <button type="button" className={round_} onClick={toggleSound} aria-pressed={loud} aria-label="Sound">
                <Icon name={loud ? "sound" : "silent"} />
              </button>
              <button type="button" className={round_} onClick={() => setPaused(!paused)} aria-label={paused ? "Go on" : "Pause"}>
                <Icon name={paused ? "play" : "pause"} />
              </button>
            </div>
          </div>

          <div className="pointer-events-none absolute inset-x-3 top-[5.3rem] sm:left-4 sm:max-w-md" role="log" aria-live="polite">
            {news.slice(-2).map((e, i, all) => (
              <p
                key={`${e.at}${e.kind}${e.village}`}
                className={`mb-1 w-fit rounded-md px-3 py-1.5 text-[0.95rem] leading-snug ${
                  i < all.length - 1
                    ? "bg-ink/60 text-white/70"
                    : e.kind === "alarm" || e.kind === "wrong" || e.kind === "real"
                      ? "bg-amber font-semibold text-umber"
                      : "bg-ink/90"
                }`}
              >
                {e.text}
              </p>
            ))}
          </div>

          {level.villages.map((v, i) => (
            <Marker
              key={v.id}
              ref={(el) => {
                pins.current[i] = el;
              }}
              game={g}
              index={i}
              chosen={pick === i}
              flat={flat}
              onClick={() => setPick(i)}
            />
          ))}
          {level.bridge && (
            <button
              ref={bridgePin}
              type="button"
              onClick={() => setPick("bridge")}
              aria-pressed={pick === "bridge"}
              aria-label={`Bridge, ${g.bridge.cut ? "gone" : g.bridge.closed ? "closed" : "open"}`}
              className={`absolute top-0 left-0 cursor-pointer ${flat ? "" : "-mt-11 -ml-[22px]"}`}
              style={flat ? { left: "60%", top: "30%" } : undefined}
            >
              <span
                className={`grid size-11 place-items-center rounded-full border-2 ${
                  g.bridge.cut
                    ? "border-white/30 bg-ink/80 text-white/40"
                    : g.bridge.closed
                      ? "border-milk bg-lake"
                      : "border-signal bg-ink/90 text-signal"
                } ${pick === "bridge" ? "ring-3 ring-white" : ""}`}
              >
                <Icon name="bridge" />
              </span>
            </button>
          )}

          <Controls game={g} act={act} pick={pick} waiting={!alarm} paused={paused} fast={fast} onFast={() => setFast(!fast)} />
          {paused && (
            <div className="absolute inset-0 grid place-items-center bg-ink/60">
              <div className="rounded-lg bg-card p-7 text-center text-ink shadow-2xl">
                <p className="font-display text-2xl font-bold">Paused</p>
                <div className="mt-5 flex gap-3">
                  <button type="button" autoFocus className={main} onClick={() => setPaused(false)}>
                    Go on
                  </button>
                  <button type="button" className={plain} onClick={leave}>
                    Leave
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {phase === "start" && (
        <StartScreen
          chosen={levelIndex}
          best={best}
          light={light}
          loud={loud}
          onChoose={choose}
          onStart={() => begin()}
          onSound={toggleSound}
        />
      )}
      {phase === "end" && g && (
        <EndScreen
          game={g}
          best={best[level.id] ?? 0}
          onAgain={() => begin()}
          onNext={levelIndex < LEVELS.length - 1 ? () => begin(levelIndex + 1) : undefined}
          onLeave={leave}
        />
      )}
      {flat && phase !== "end" && (
        <p className="absolute top-40 right-4 max-w-56 rounded-md bg-ink/80 p-3 text-sm">
          This browser cannot draw the valley. You can still play with the buttons.
        </p>
      )}
    </section>
  );
}

const round_ =
  "grid size-11 cursor-pointer place-items-center rounded-md bg-ink/85 hover:bg-deep aria-pressed:bg-lake focus-visible:outline-white";
const main = "min-h-11 cursor-pointer rounded-md bg-lake px-5 py-2.5 font-semibold text-white hover:bg-deep";
const plain = "min-h-11 cursor-pointer rounded-md border border-line px-5 py-2.5 hover:border-lake";
