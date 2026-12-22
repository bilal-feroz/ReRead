"use client";

/** The correction, written on the molecule itself: old letter struck, new letter over a caret. */

import { useRef } from "react";

import type { Locus } from "@/genome/locus";
import type { Band } from "@/genome/reading";

import styles from "./callout.module.css";
import { Caret, Struck } from "./marks";
import { useStageFrame } from "./Molecule";

export interface CalloutProps {
  locus: Locus;
  /** Name of the first changed letter, such as "c.5056". */
  label: string | null;
  band: Band;
  middle: number;
  withChange: boolean;
  /** Pixels between the molecule's axis and the end of the leader. */
  rise?: number;
}

export function Callout({ locus, label, band, middle, withChange, rise = 168 }: CalloutProps) {
  const root = useRef<HTMLDivElement>(null);
  useStageFrame((stage) => {
    if (!root.current) return;
    const { x, y, scale } = stage.project(middle);
    // The helix is about 10 Å from axis to edge; the leader starts just outside it.
    const top = y - Math.max(rise, scale * 10 + 44);
    root.current.style.transform = `translate(${x.toFixed(1)}px, ${top.toFixed(1)}px)`;
    root.current.style.setProperty("--drop", `${Math.max(12, y - scale * 9.6 - top).toFixed(1)}px`);
  });

  const { reference, observed } = locus;
  const long = Math.max(reference.length, observed.length) > 9;
  return (
    <div ref={root} className={styles.callout} data-band={band} aria-hidden>
      <div className={styles.note}>
        {label && <span className={styles.label}>{label}</span>}
        <span className={styles.edit}>
          {reference && (
            <span className={styles.before}>
              <Struck drawn={withChange}>{long ? `${reference.slice(0, 7)}…` : reference}</Struck>
            </span>
          )}
          {withChange && observed && (
            <span className={styles.after}>
              <b>{long ? `${observed.slice(0, 7)}…` : observed}</b>
              <Caret size={13} />
            </span>
          )}
        </span>
      </div>
      <i className={styles.leader} />
    </div>
  );
}
