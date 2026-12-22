"use client";

/** The story of one letter, written on the molecule itself: what it was called, struck out, and what it is called today. */

import { useRef } from "react";

import type { Band } from "@/genome/reading";

import styles from "./callout.module.css";
import { Chip, Struck } from "./marks";
import { useStageFrame } from "./Molecule";

export interface Told {
  band: Band;
  words: string;
  when: string;
}

export interface CalloutProps {
  middle: number;
  /** What this change is, such as "One letter in BRCA1". */
  title: string;
  /** Missing for a change somebody is still typing. */
  story: { then: Told; now: Told } | null;
  /** Whether the story has reached today. */
  settled: boolean;
  /** Pixels between the molecule's axis and the end of the leader. */
  rise?: number;
}

export function Callout({ middle, title, story, settled, rise = 168 }: CalloutProps) {
  const root = useRef<HTMLDivElement>(null);
  useStageFrame((stage) => {
    if (!root.current) return;
    const { x, y, scale } = stage.project(middle);
    // The helix is about 10 Å from axis to edge; the leader starts just outside it.
    const top = y - Math.max(rise, scale * 10 + 44);
    root.current.style.transform = `translate(${x.toFixed(1)}px, ${top.toFixed(1)}px)`;
    root.current.style.setProperty("--drop", `${Math.max(12, y - scale * 6.4 - top).toFixed(1)}px`);
  });

  return (
    <div ref={root} className={styles.callout} data-settled={settled || undefined} aria-hidden>
      <div className={styles.note}>
        <p className={styles.title}>{title}</p>
        {story && (
          <>
            <p className={styles.then}>
              <span>{story.then.when}</span>
              <Chip band={story.then.band} size={14} />
              <Struck drawn={settled}>{story.then.words}</Struck>
            </p>
            <p className={styles.now}>
              <span>{story.now.when}</span>
              <Chip band={story.now.band} size={14} />
              <b>{story.now.words}</b>
            </p>
          </>
        )}
      </div>
      <i className={styles.leader} />
    </div>
  );
}
