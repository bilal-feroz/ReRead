"use client";

/** Every reading the record ever had, with a handle for the day of the report. */

import { useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { Play } from "lucide-react";

import { readingOn, type Period } from "@/genome/history";
import { BAND_LABEL, shortReading } from "@/genome/reading";
import { daysBetween, onDay, shortMonth } from "@/genome/say";

import styles from "./timeline.module.css";
import { useWidth } from "./useWidth";
import { addDays } from "./useReplay";

export interface TimelineProps {
  periods: readonly Period[];
  start: string;
  today: string;
  day: string;
  /** The reader was not sure of the date, so the day is one ReRead picked. */
  guessed: boolean;
  playing: boolean;
  marker: RefObject<HTMLDivElement | null>;
  /** While the handle moves. */
  onMove: (day: string) => void;
  /** When it is let go. */
  onSettle: (day: string) => void;
  onReplay: () => void;
}

export function Timeline({ periods, start, today, day, guessed, playing, marker, onMove, onSettle, onReplay }: TimelineProps) {
  const track = useRef<HTMLDivElement>(null);
  const width = useWidth(track);
  const [held, setHeld] = useState(false);
  const total = Math.max(1, daysBetween(start, today));
  const share = (value: string) => Math.min(100, Math.max(0, (100 * daysBetween(start, value)) / total));

  const dayAt = (event: PointerEvent) => {
    const box = track.current!.getBoundingClientRect();
    const fraction = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    return addDays(start, fraction * total);
  };
  const down = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setHeld(true);
    onMove(dayAt(event));
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (held) onMove(dayAt(event));
  };
  const up = (event: PointerEvent<HTMLDivElement>) => {
    if (!held) return;
    setHeld(false);
    onSettle(dayAt(event));
  };
  const press = (event: KeyboardEvent) => {
    const by: Record<string, number> = { ArrowLeft: -30, ArrowDown: -30, ArrowRight: 30, ArrowUp: 30, PageDown: -365, PageUp: 365 };
    const next =
      event.key === "Home" ? start : event.key === "End" ? today : by[event.key] ? addDays(day, by[event.key]!) : null;
    if (!next) return;
    event.preventDefault();
    onSettle(next < start ? start : next > today ? today : next);
  };

  const reading = readingOn(periods, day);
  const spoken = `${onDay(day)}: ${reading ? shortReading(reading.description) : "not in ClinVar yet"}`;
  const at = share(day);
  const years = yearsBetween(start, today);
  const room = width / Math.max(1, years.length);
  // The flag above the marker is about 150 wide, and Replay has to clear it.
  const late = width > 0 && (1 - at / 100) * width < 160;
  const every = room > 44 ? 1 : room > 24 ? 2 : 4;

  return (
    <section className={styles.timeline} data-late={late || undefined} aria-label="Readings over time">
      <div className={styles.head}>
        <button type="button" className={styles.replay} onClick={onReplay} disabled={playing}>
          <Play size={14} strokeWidth={1.75} aria-hidden />
          Replay
        </button>
      </div>
      <div ref={track} className={styles.track} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setHeld(false)}>
        {periods.map((period) => {
          const from = share(period.from);
          const to = share(period.to ?? today);
          const wide = ((to - from) / 100) * width;
          const name = BAND_LABEL[period.band];
          return (
            <div
              key={period.from}
              className={styles.period}
              data-band={period.band}
              data-beside={Math.abs(((from - at) / 100) * width) < 4 || undefined}
              style={{ left: `${from}%`, width: `max(3px, calc(${to - from}% - 2px))` }}
              title={`${shortReading(period.description)}, ${onDay(period.from)} to ${period.to ? onDay(period.to) : "today"}`}
            >
              {wide > name.length * 8 + 8 && <span>{name}</span>}
            </div>
          );
        })}
        {years
          .filter((year) => Number(year) % every === 0)
          .map((year) => (
            <span key={year} className={styles.year} style={{ left: `${share(`${year}-01-01`)}%` }}>
              {year}
            </span>
          ))}
        <div ref={marker} className={styles.marker} data-on={playing || undefined} />
        <div
          className={styles.handle}
          data-held={held || undefined}
          data-side={at > 78 ? "end" : at < 22 ? "start" : undefined}
          style={{ left: `${at}%` }}
          role="slider"
          tabIndex={0}
          aria-label={guessed ? "Day to compare with" : "Date of your report"}
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={Math.max(0, daysBetween(start, day))}
          aria-valuetext={spoken}
          onKeyDown={press}
        >
          <span className={styles.tab}>
            {guessed ? "Compared with" : "Your report,"} <b>{shortMonth(day)}</b>
          </span>
        </div>
      </div>
    </section>
  );
}

function yearsBetween(start: string, end: string): string[] {
  const years: string[] = [];
  for (let year = Number(start.slice(0, 4)) + 1; year <= Number(end.slice(0, 4)); year += 1) years.push(String(year));
  return years;
}
