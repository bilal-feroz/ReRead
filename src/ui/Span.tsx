/** A change too long to draw letter by letter, shown on its gene in the place of the molecule. */

import { exonsIn, sizeOf, type Extent } from "@/genome/extent";
import type { GeneModel } from "@/genome/model";
import type { Band } from "@/genome/reading";
import { capital } from "@/genome/say";

import { layOutExons } from "./exons";
import styles from "./span.module.css";

export interface SpanProps {
  extent: Extent;
  model: GeneModel;
  band: Band;
  /** Where the drawing stands on the stage, in pixels. */
  left: number;
  middle: number;
  width: number;
}

export function Span({ extent, model, band, left, middle, width }: SpanProps) {
  const map = layOutExons(model, width);
  const [a, b] = [map.place(extent.start), map.place(extent.stop)].sort((x, y) => x - y) as [number, number];
  const from = Math.min(a, width - 4);
  const long = Math.max(4, b - from);
  const touched = exonsIn(extent);
  const names = !touched ? "Between exons" : touched[0] === touched[1] ? `Exon ${touched[0]}` : `Exons ${touched[0]} to ${touched[1]}`;
  const centre = from + long / 2;
  const side = centre < 120 ? "start" : centre > width - 120 ? "end" : "middle";
  const verb = { lost: " missing", copied: " extra", other: "" }[extent.kind];

  const exons = model.exons.flatMap(([start, end], index) => {
    const { cds } = model;
    const coding = cds && Math.max(start, cds[0]) <= Math.min(end, cds[1]);
    const ends = coding ? [map.along(index, Math.max(start, cds[0])), map.along(index, Math.min(end, cds[1]))].sort((x, y) => x - y) : null;
    return [
      <i key={index} className={styles.exon} style={{ left: map.lefts[index], width: map.widths[index] }} />,
      ends && <i key={`${index}c`} className={styles.exon} data-coding style={{ left: ends[0], width: Math.max(1.5, ends[1]! - ends[0]!) }} />,
    ];
  });

  return (
    <figure
      className={styles.span}
      style={{ left, top: middle, width }}
      data-band={band}
      role="img"
      aria-label={`${model.gene} exon by exon. ${capital(sizeOf(extent))}${verb}: ${names} of ${model.exons.length}.`}
    >
      <i className={styles.line} />
      {exons}
      <div className={styles.covered} style={{ left: from, width: long }}>
        <div style={{ left: -from, width }}>
          <i className={styles.line} />
          {exons}
        </div>
      </div>
      <i className={styles.bracket} style={{ left: from, width: long }} />
      <span className={styles.size} data-side={side} style={{ left: side === "start" ? from : side === "end" ? from + long : centre }}>
        {capital(sizeOf(extent))}
        {verb}
      </span>
      <span className={styles.names} data-side={side} style={{ left: side === "start" ? from : side === "end" ? from + long : centre }}>
        {names} of {model.exons.length}
      </span>
    </figure>
  );
}
