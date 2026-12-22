"use client";

/** The gene with the part the pasted DNA covers, and a mark for each difference. */

import { useRef } from "react";

import { count } from "@/genome/say";

import styles from "./coverage.module.css";
import { layOutExons } from "./exons";
import { Chip } from "./marks";
import { bandKnown, type Comparison, type Found, type Known } from "./useComparison";
import { useWidth } from "./useWidth";

export interface CoverageProps {
  comparison: Comparison;
  known: Known;
  main: Found | null;
  onPick: (found: Found) => void;
}

const BAR = 26;

export function Coverage({ comparison, known, main, onPick }: CoverageProps) {
  const box = useRef<HTMLDivElement>(null);
  const width = useWidth(box);
  const gene = main?.match.gene ?? comparison.matches[0]!.gene;
  const map = layOutExons(gene, Math.max(1, width));
  const runs = comparison.matches.filter((match) => match.gene === gene).flatMap((match) => match.runs);
  const marks = comparison.found
    .filter((item) => item.match.gene === gene)
    .map((item) => ({ item, x: map.place(item.difference.position) }));
  const at = main ? map.place(main.difference.position) : 0;

  return (
    <div ref={box} className={styles.coverage}>
      {width > 0 && (
        <>
          <p className={styles.name}>
            {gene.gene}, {count(gene.exons.length, "exon")}
          </p>
          <svg width={width} height={BAR} aria-hidden>
            <line x1={0} x2={width} y1={BAR / 2} y2={BAR / 2} className={styles.thread} />
            {gene.exons.map(([start, end], index) => {
              const coding = gene.cds && Math.max(start, gene.cds[0]) <= Math.min(end, gene.cds[1]);
              const tall = coding ? BAR : BAR * 0.4;
              return (
                <g key={start}>
                  <rect x={map.lefts[index]} y={(BAR - tall) / 2} width={map.widths[index]} height={tall} rx={2} className={styles.exon} />
                  {runs.map((run) => {
                    const last = run.position + (run.length - 1) * gene.strand;
                    const [low, high] = [Math.max(start, Math.min(run.position, last)), Math.min(end, Math.max(run.position, last))];
                    if (low > high) return null;
                    const [a, b] = [map.along(index, low), map.along(index, high)].sort((x, y) => x - y) as [number, number];
                    return <rect key={run.position} x={a} y={(BAR - tall) / 2} width={Math.max(1.5, b - a)} height={tall} rx={2} className={styles.covered} />;
                  })}
                </g>
              );
            })}
          </svg>
          <div className={styles.marks}>
            {marks.map(({ item, x }) => (
              <button
                key={item.name}
                type="button"
                style={{ left: x }}
                aria-pressed={item === main}
                aria-label={`Show ${item.name}`}
                onClick={() => onPick(item)}
              >
                <Chip band={bandKnown(known, item.name)} size={11} />
              </button>
            ))}
            {main && (
              <span className={`mono ${styles.label}`} data-end={at > width - 130 || undefined} style={{ left: at }}>
                {main.difference.change}
              </span>
            )}
          </div>
        </>
      )}
    </div>
  );
}
