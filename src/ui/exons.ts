/** A gene drawn exon by exon, in reading order, with the introns squeezed so that all of it fits. */

import type { GeneModel } from "@/genome/model";

export interface ExonMap {
  gap: number;
  lefts: number[];
  widths: number[];
  /** Where a genomic position inside an exon is drawn. */
  along: (exon: number, position: number) => number;
  /** Where any genomic position is drawn; introns count as the middle of their gap. */
  place: (position: number) => number;
}

export function layOutExons({ exons, strand }: GeneModel, width: number): ExonMap {
  const gap = Math.min(6, (width * 0.35) / Math.max(1, exons.length - 1));
  const free = width - gap * (exons.length - 1);
  const least = Math.min(2.5, (free / exons.length) * 0.6);
  const lengths = exons.map(([start, end]) => end - start + 1);
  const total = lengths.reduce((sum, length) => sum + length, 0);
  const spare = free - least * exons.length;
  const widths = lengths.map((length) => least + (length / total) * spare);
  const lefts = widths.map((_, index) => widths.slice(0, index).reduce((sum, value) => sum + value + gap, 0));
  const along = (exon: number, position: number) => {
    const [start, end] = exons[exon]!;
    const share = (position - start) / Math.max(1, end - start);
    return lefts[exon]! + (strand === 1 ? share : 1 - share) * widths[exon]!;
  };
  const place = (position: number) => {
    const inside = exons.findIndex(([start, end]) => position >= start && position <= end);
    if (inside >= 0) return along(inside, position);
    const before = exons.findLastIndex(([start, end]) => (strand === 1 ? end < position : start > position));
    return before < 0 ? 0 : Math.min(width, lefts[before]! + widths[before]! + gap / 2);
  };
  return { gap, lefts, widths, along, place };
}
