"use client";

/** Runs time forward from the day of the report to today, so the change can be seen happening. */

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

import { readingOn, type Period } from "@/genome/history";
import { daysBetween } from "@/genome/say";

export interface Replay {
  /** The day the molecule shows, or null for today. */
  shown: string | null;
  playing: boolean;
  /** Placed along the timeline while time runs. */
  marker: RefObject<HTMLDivElement | null>;
  play: (from: string) => void;
  hold: (day: string) => void;
}

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + Math.round(days));
  return date.toISOString().slice(0, 10);
}

export function useReplay(periods: readonly Period[], start: string, today: string): Replay {
  const [shown, setShown] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const marker = useRef<HTMLDivElement>(null);
  const frame = useRef(0);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const hold = useCallback((day: string) => {
    cancelAnimationFrame(frame.current);
    setPlaying(false);
    setShown(day);
  }, []);

  const play = useCallback(
    (from: string) => {
      cancelAnimationFrame(frame.current);
      const span = daysBetween(from, today);
      const total = Math.max(1, daysBetween(start, today));
      if (span <= 0 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        setPlaying(false);
        setShown(null);
        return;
      }
      const duration = 900 + 1300 * Math.min(1, span / (6 * 365));
      // A moment on the old reading first, so that there is something to compare with.
      const begin = performance.now() + 520;
      let period = readingOn(periods, from);
      setPlaying(true);
      setShown(from);
      const step = (now: number) => {
        const t = Math.min(1, Math.max(0, (now - begin) / duration));
        const day = addDays(from, ease(t) * span);
        if (marker.current) marker.current.style.left = `${(100 * daysBetween(start, day)) / total}%`;
        const here = readingOn(periods, day);
        if (here !== period) {
          period = here;
          setShown(day);
        }
        if (t < 1) frame.current = requestAnimationFrame(step);
        else {
          setPlaying(false);
          setShown(null);
        }
      };
      frame.current = requestAnimationFrame(step);
    },
    [periods, start, today],
  );

  return { shown, playing, marker, play, hold };
}
