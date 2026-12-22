"use client";

/** The letters under the molecule, each one standing below its own base pair. */

import { memo, useMemo, useRef } from "react";

import type { Neighbour, Neighbours } from "@/agents/facts";
import { AMINO_ACIDS } from "@/genome/dna";
import type { Band } from "@/genome/reading";
import type { HelixStage } from "@/scene/stage";

import { Struck } from "./marks";
import { useStageFrame } from "./Molecule";
import type { Codon, Gap, Letter, Stretch } from "./paint";
import styles from "./strip.module.css";

const ORDER: readonly Band[] = ["pathogenic", "conflicting", "benign", "uncertain"];
/** Dots that fit under one letter. */
const STACK = 5;

export interface StripProps {
  stretch: Stretch;
  /** Reading of each change on the day being shown. */
  bands: readonly Band[];
  neighbours: Neighbours | null;
  hovered: string | null;
  /** Left and right limits, in canvas pixels, outside which letters fade away. */
  window: readonly [number, number];
  /** Whether to put the known changes under each letter. */
  dots: boolean;
  /** Whether to name the amino acids that the letters spell. */
  acids: boolean;
}

export const Strip = memo(function Strip({ stretch, bands, neighbours, hovered, window, dots, acids }: StripProps) {
  const root = useRef<HTMLDivElement>(null);
  const { letters, codons, gaps } = stretch;
  const known = useMemo(() => byLetter(neighbours), [neighbours]);
  const placeOf = useMemo(() => new Map(letters.map((letter) => [letter.id, letter.at])), [letters]);

  useStageFrame((stage) => {
    if (root.current) follow(stage, root.current, placeOf, window);
  });

  return (
    <div ref={root} className={styles.strip} data-row data-bare={!dots || undefined} aria-hidden>
      {letters.map((letter) => (
        <Column
          key={letter.id}
          letter={letter}
          band={letter.edit === null ? null : (bands[letter.edit] ?? "none")}
          hovered={hovered === letter.id}
          known={letter.index === null ? undefined : known.get(letter.index)}
        />
      ))}
      {acids && codons.map((codon) => <CodonMark key={codon.id} codon={codon} />)}
      {gaps.map((gap) => (
        <GapMark key={gap.id} gap={gap} band={bands[gap.edit] ?? "none"} />
      ))}
    </div>
  );
});

const Column = memo(function Column({
  letter,
  band,
  hovered,
  known,
}: {
  letter: Letter;
  band: Band | null;
  hovered: boolean;
  known: Neighbour[] | undefined;
}) {
  return (
    <div
      className={styles.column}
      data-id={letter.id}
      data-intron={letter.exon === null || undefined}
      data-changed={band !== null || undefined}
      data-hovered={hovered || undefined}
      data-band={band ?? undefined}
    >
      {band !== null && <i className={styles.leader} />}
      {letter.was && (
        <span className={styles.old}>
          <Struck>{letter.was}</Struck>
        </span>
      )}
      <span className={styles.letter}>{letter.exon === null && band === null ? letter.base.toLowerCase() : letter.base}</span>
      <span className={styles.dots}>
        {known?.slice(0, STACK).map((item) => <i key={item.id} data-band={item.band} />)}
      </span>
    </div>
  );
});

const CodonMark = memo(function CodonMark({ codon }: { codon: Codon }) {
  return (
    <div className={styles.codon} data-first={codon.letters[0]} data-last={codon.letters[2]} data-altered={codon.altered || undefined}>
      <span>{codon.residue === "*" ? "Stop" : (AMINO_ACIDS[codon.residue]?.code ?? "?")}</span>
    </div>
  );
});

/** Letters that are missing, struck out above the place where they stood. */
const GapMark = memo(function GapMark({ gap, band }: { gap: Gap; band: Band }) {
  return (
    <div className={styles.gap} data-first={gap.before} data-last={gap.after} data-seam data-band={band}>
      <i className={styles.leader} />
      <span className={styles.old}>
        <Struck>{gap.was.length > 8 ? `${gap.was.length} letters` : gap.was}</Struck>
      </span>
      <i className={styles.seam} />
    </div>
  );
});

/** Known changes at each letter, the most telling first. */
export function byLetter(neighbours: Neighbours | null): Map<number, Neighbour[]> {
  const found = new Map<number, Neighbour[]>();
  for (const item of neighbours?.items ?? []) {
    // Long deletions would paint half the strip; they are listed on their card instead.
    if (item.last - item.first > 2 || !ORDER.includes(item.band)) continue;
    for (let index = item.first; index <= item.last; index += 1) found.set(index, [...(found.get(index) ?? []), item]);
  }
  for (const items of found.values()) items.sort((a, b) => ORDER.indexOf(a.band) - ORDER.indexOf(b.band) || b.stars - a.stars);
  return found;
}

/** Moves every letter to stand under its base pair. Runs once per drawn frame, outside React. */
function follow(stage: HelixStage, root: HTMLElement, placeOf: ReadonlyMap<string, number>, [left, right]: readonly [number, number]): void {
  const seat = new Map<string, number>();
  const centre = stage.centre;
  const { y, scale } = stage.project(centre);
  const gap = Math.abs(stage.project(centre + 1).x - stage.project(centre).x);
  // The backbone reaches about 10 Å below the axis; the letters stand clear of it.
  const top = y + scale * 11.4 + 26;
  root.style.top = `${top.toFixed(1)}px`;
  root.style.setProperty("--drop", `${Math.max(12, top - y - scale * 9.4 - 30).toFixed(1)}px`);
  root.style.setProperty("--gap", `${gap.toFixed(2)}px`);
  root.dataset.dense = gap < 17 ? "true" : "";
  for (const element of root.children as Iterable<Element> as Iterable<HTMLElement>) {
    const id = element.dataset.id;
    if (id !== undefined) {
      const x = stage.project(stage.positionOf(id) ?? placeOf.get(id) ?? 0).x;
      seat.set(id, x);
      const inside = Math.min(x - left, right - x);
      if (inside < -20) {
        element.style.visibility = "hidden";
        continue;
      }
      element.style.visibility = "";
      element.style.opacity = String(Math.min(1, Math.max(0, inside / 56)));
      element.style.transform = `translateX(${x.toFixed(2)}px)`;
    } else {
      const from = seat.get(element.dataset.first!);
      const to = seat.get(element.dataset.last!);
      if (from === undefined || to === undefined) continue;
      const inside = Math.min(from - left, right - to);
      element.style.visibility = inside < -20 ? "hidden" : "";
      element.style.opacity = String(Math.min(1, Math.max(0, inside / 56)));
      if (element.dataset.seam !== undefined) {
        element.style.transform = `translateX(${((from + to) / 2).toFixed(2)}px)`;
        continue;
      }
      element.style.transform = `translateX(${(from - gap * 0.42).toFixed(2)}px)`;
      element.style.width = `${(to - from + gap * 0.84).toFixed(2)}px`;
    }
  }
}
