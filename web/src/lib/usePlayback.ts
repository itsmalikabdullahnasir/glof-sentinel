"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * A film clock that runs from `from` to `to` and starts again. It stops while the tab is hidden or
 * the film is off the screen, and does not start by itself for people who asked for less motion.
 */
export function usePlayback(options: {
  from: number;
  to: number;
  start: number;
  perSecond: number;
  autoplay: boolean;
  draw: (at: number) => void;
}) {
  const { from, to, start, perSecond, autoplay, draw } = options;
  const at = useRef(start);
  const stage = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [whole, setWhole] = useState(Math.round(start));

  const show = useCallback(
    (value: number) => {
      at.current = value;
      setWhole(Math.round(value));
      draw(value);
    },
    [draw],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- only the browser knows this setting
    if (autoplay && !calm()) setPlaying(true);
  }, [autoplay]);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let last = 0;
    let seen = true;
    const watch = new IntersectionObserver(([entry]) => (seen = entry.isIntersecting));
    if (stage.current) watch.observe(stage.current);
    const tick = (now: number) => {
      const passed = last ? Math.min(now - last, 100) / 1000 : 0;
      last = now;
      if (seen && !document.hidden) {
        const next = at.current + passed * perSecond;
        show(next > to ? from : next);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
    };
  }, [playing, from, to, perSecond, show]);

  const seek = (value: number) => {
    setPlaying(false);
    show(value);
  };
  return { at, stage, playing, setPlaying, whole, seek };
}
