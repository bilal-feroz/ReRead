/** What an agent found, as a picture small enough to hang on its branch. The full evidence opens from the branch. */

import type { ReactNode } from "react";

import type { Card, Panel } from "@/agents/compose";
import type { Neighbour } from "@/agents/facts";
import { AMINO_ACIDS } from "@/genome/dna";
import { exonsIn, type Extent } from "@/genome/extent";
import type { Locus } from "@/genome/locus";
import type { GeneModel } from "@/genome/model";
import type { Band } from "@/genome/reading";
import { daysBetween } from "@/genome/say";

import { layOutExons } from "./exons";
import styles from "./sketch.module.css";

type Of<K extends Panel["kind"]> = Extract<Panel, { kind: K }>;

/** Every picture is this high, and as wide as its branch gives it room for. */
export const SKETCH = 26;
const ORDER: readonly Band[] = ["pathogenic", "conflicting", "uncertain", "benign", "other"];

export function Sketch({ card, width, today }: { card: Card; width: number; today: string }) {
  // A change that nobody in gnomAD carries comes without a panel.
  const unseen = card.id === "population" && card.panels.length === 0;
  const drawn = unseen ? <Rarity count={0} total={1} width={width} /> : draw(card.panels, width, today);
  if (!drawn) return null;
  return (
    <svg className={styles.sketch} width={width} height={SKETCH} viewBox={`0 0 ${width} ${SKETCH}`} aria-hidden>
      {drawn}
    </svg>
  );
}

function draw(panels: readonly Panel[], width: number, today: string): ReactNode {
  for (const panel of panels) {
    switch (panel.kind) {
      case "address":
        return <Letters locus={panel.locus} width={width} />;
      case "extent":
        return <Exons extent={panel.extent} model={panel.model} width={width} />;
      case "periods":
        return <Years panel={panel} width={width} today={today} />;
      case "labs":
        return <Labs panel={panel} width={width} />;
      case "codon":
      case "frame":
        return <Chain panel={panel} width={width} />;
      case "splice":
        return <Cut width={width} />;
      case "people":
        return <Rarity count={panel.frequency.count} total={panel.frequency.total} width={width} />;
      case "nearby":
        return <Skyline panel={panel} width={width} />;
      case "papers":
        return <Pages panel={panel} width={width} />;
      case "cautions":
        return <Cautions amount={panel.items.length} />;
      case "questions":
        return <Questions amount={panel.items.length} width={width} />;
      default:
    }
  }
  return null;
}

/* -- Where: the letters on both sides, with the new one in place ------------- */

const LETTER = 12;

function Letters({ locus, width }: { locus: Locus; width: number }) {
  const { letters, at, reference, observed } = locus;
  const inside = (observed || "–").slice(0, 4);
  const cells = Math.floor(width / LETTER);
  const before = Math.floor((cells - inside.length) / 2);
  const row = [
    ...letters.slice(Math.max(0, at - before), at),
    ...inside,
    ...letters.slice(at + reference.length, at + reference.length + cells - before - inside.length),
  ];
  const first = Math.min(before, at);
  return (
    <>
      <rect className={styles.ink} x={first * LETTER} y={3} width={inside.length * LETTER} height={20} rx={3} />
      {row.map((letter, index) => (
        <text key={index} className={styles.letter} data-new={(index >= first && index < first + inside.length) || undefined} x={(index + 0.5) * LETTER} y={18} textAnchor="middle">
          {letter}
        </text>
      ))}
    </>
  );
}

function Exons({ extent, model, width }: { extent: Extent; model: GeneModel; width: number }) {
  const { lefts, widths } = layOutExons(model, width);
  const touched = exonsIn(extent);
  return (
    <>
      <line className={styles.hair} x1={0} x2={width} y1={13} y2={13} />
      {lefts.map((left, index) => (
        <rect key={index} className={touched && index + 1 >= touched[0] && index + 1 <= touched[1] ? styles.ink : styles.grey} x={left} y={5} width={widths[index]} height={16} rx={1} />
      ))}
    </>
  );
}

/* -- When: the readings along the years --------------------------------------- */

function Years({ panel, width, today }: { panel: Of<"periods">; width: number; today: string }) {
  const { periods } = panel;
  const start = periods[0]!.from;
  const days = Math.max(1, daysBetween(start, today));
  const x = (day: string) => (daysBetween(start, day) / days) * width;
  return (
    <>
      {periods.map((period, index) => {
        const from = x(period.from) + (index > 0 ? 1 : 0);
        return <Block key={period.from} band={period.band} x={from} y={0} width={Math.max(1.5, x(period.to ?? today) - from - 1)} height={10} />;
      })}
      <text className={styles.word} x={0} y={24}>
        {start.slice(0, 4)}
      </text>
      {width > 80 && (
        <text className={styles.word} x={width} y={24} textAnchor="end">
          today
        </text>
      )}
    </>
  );
}

/* -- Who: one mark for every lab, then and now --------------------------------- */

const LABEL = 30;

function Labs({ panel, width }: { panel: Of<"labs">; width: number }) {
  const bandsOf = (side: "before" | "after") =>
    panel.rows.flatMap((row) => (row[side] && row[side].band !== "none" ? row[side].band : [])).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
  const rows = panel.before ? [bandsOf("before"), bandsOf("after")] : [bandsOf("after")];
  const most = Math.max(1, ...rows.map((row) => row.length));
  const step = Math.min(10, (width - LABEL) / most);
  const size = Math.min(8, step - Math.min(2, step * 0.25));
  return (
    <>
      {rows.map((bands, index) => {
        const middle = rows.length === 1 ? 13 : 6 + index * 14;
        return (
          <g key={index}>
            <text className={styles.word} x={0} y={middle + 4}>
              {rows.length === 2 && index === 0 ? "then" : "now"}
            </text>
            {bands.map((band, place) => (
              <Mark key={place} band={band} x={LABEL + place * step} y={middle - 4} width={size} height={8} />
            ))}
          </g>
        );
      })}
    </>
  );
}

/* -- What it does: the protein as a chain of building blocks -------------------- */

const BEAD = 13;

function Chain({ panel, width }: { panel: Of<"codon"> | Of<"frame">; width: number }) {
  const { name, after } = readChain(panel);
  const plate = name ? 34 : 0;
  const total = Math.max(3, Math.floor((width - plate) / BEAD));
  const usual = Math.floor(total * 0.4);
  const spare = (width - plate - total * BEAD) / 2;
  return (
    <>
      <line className={styles.hair} x1={0} x2={after === "as usual" ? width : spare + usual * BEAD + plate} y1={13} y2={13} />
      {Array.from({ length: total }, (_, index) => {
        const x = spare + (index + 0.5) * BEAD + (index >= usual ? plate : 0);
        const late = index >= usual;
        const kind = !late || after === "as usual" ? styles.block : after === "missing" || index >= usual + 3 ? styles.gone : styles.wrong;
        return <circle key={index} className={kind} cx={x} cy={13} r={4.5} />;
      })}
      {name && (
        <>
          <rect className={styles.ink} x={spare + usual * BEAD + 1} y={3} width={plate - 2} height={20} rx={4} />
          <text className={styles.plate} x={spare + usual * BEAD + plate / 2} y={17} textAnchor="middle">
            {name}
          </text>
        </>
      )}
    </>
  );
}

/** What stands at the changed place, and how the chain goes on after it. */
function readChain(panel: Of<"codon"> | Of<"frame">): { name: string | null; after: "as usual" | "other" | "missing" } {
  if (panel.kind === "codon") {
    const { to } = panel.codon;
    return to === "*" ? { name: "Stop", after: "missing" } : { name: AMINO_ACIDS[to]?.code ?? "?", after: "as usual" };
  }
  const { swap } = panel.frame;
  if (!swap) return { name: null, after: "other" };
  if (swap.gained.includes("*")) return { name: "Stop", after: "missing" };
  return { name: swap.gained ? (AMINO_ACIDS[swap.gained[0]!]?.code ?? "?") : "–", after: "as usual" };
}

/** Two pieces of the message, and a cut that misses its mark. */
function Cut({ width }: { width: number }) {
  const middle = width / 2;
  return (
    <>
      <rect className={styles.grey} x={0} y={6} width={middle - 16} height={14} rx={2} />
      <rect className={styles.grey} x={middle + 16} y={6} width={middle - 16} height={14} rx={2} />
      <line className={styles.hair} x1={middle - 16} x2={middle + 16} y1={13} y2={13} strokeDasharray="2 3" />
      <path className={styles.stroke} d={`M${middle - 5} 8 L${middle + 5} 18 M${middle + 5} 8 L${middle - 5} 18`} />
    </>
  );
}

/* -- How common: a ruler from one in ten to one in a million --------------------- */

const DECADES = 6;

function Rarity({ count, total, width }: { count: number; total: number; width: number }) {
  const share = count / Math.max(1, total);
  const x = (decade: number) => 5 + (Math.min(DECADES, Math.max(0, decade)) / DECADES) * (width - 10);
  const at = x(count === 0 ? DECADES : -Math.log10(share));
  return (
    <>
      <line className={styles.hair} x1={x(0)} x2={x(DECADES)} y1={8} y2={8} />
      {Array.from({ length: DECADES + 1 }, (_, decade) => (
        <line key={decade} className={styles.hair} x1={x(decade)} x2={x(decade)} y1={5} y2={11} />
      ))}
      <circle className={count === 0 ? styles.none : styles.ink} cx={at} cy={8} r={4.5} />
      <text className={styles.word} x={0} y={24}>
        common
      </text>
      <text className={styles.word} x={width} y={24} textAnchor="end">
        rare
      </text>
    </>
  );
}

/* -- Next door: every known change, piled up where it is -------------------------- */

function Skyline({ panel, width }: { panel: Of<"nearby">; width: number }) {
  const { items, from, to } = panel.neighbours;
  const columns = Math.max(8, Math.floor(width / 5));
  const piles = new Map<number, Neighbour[]>();
  for (const item of items) {
    if (item.last - item.first > 2) continue;
    const pile = Math.min(columns - 1, Math.floor((((item.first + item.last) / 2 - from) / (to - from + 1)) * columns));
    piles.set(pile, [...(piles.get(pile) ?? []), item]);
  }
  const tallest = Math.max(4, ...[...piles.values()].map((pile) => pile.length));
  const [wide, high] = [width / columns, (SKETCH - 2) / tallest];
  return (
    <>
      <line className={styles.hair} x1={0} x2={width} y1={SKETCH - 0.5} y2={SKETCH - 0.5} />
      {[...piles].flatMap(([column, pile]) =>
        pile
          .sort((a, b) => ORDER.indexOf(a.band) - ORDER.indexOf(b.band))
          .map((item, level) => (
            <Block key={item.id} band={item.band} x={column * wide + 0.5} y={SKETCH - 2 - (level + 1) * high} width={wide - 1} height={Math.max(0.8, high - 0.8)} />
          )),
      )}
    </>
  );
}

/* -- Papers, doubts, questions ----------------------------------------------------- */

/** One sheet for every study, the new ones in black. When there are many, they lie on top of each other. */
function Pages({ panel, width }: { panel: Of<"papers">; width: number }) {
  const fresh = panel.items.filter((item) => item.fresh).length;
  const amount = Math.min(panel.total, Math.floor((width - 13.5) / 4) + 1);
  const step = Math.min(16, (width - 13.5) / Math.max(1, amount - 1));
  return Array.from({ length: amount }, (_, index) => {
    const late = index >= amount - fresh;
    return (
      <g key={index} transform={`translate(${index * step + 0.75} 4.75)`}>
        <path className={late ? styles.fresh : styles.page} d="M0 0 H7.5 L12 4.5 V16.5 H0 Z" />
        <path className={late ? styles.lines : styles.stroke} strokeWidth={1} d="M2.5 8 H9.5 M2.5 11 H9.5 M2.5 14 H7" />
      </g>
    );
  });
}

function Cautions({ amount }: { amount: number }) {
  return Array.from({ length: Math.min(6, amount) }, (_, index) => (
    <g key={index} transform={`translate(${index * 25 + 11} 13)`}>
      <circle className={styles.ring} r={9.5} />
      <text className={styles.sign} y={4.5} textAnchor="middle">
        !
      </text>
    </g>
  ));
}

function Questions({ amount, width }: { amount: number; width: number }) {
  const step = Math.min(29, (width - 24.5) / Math.max(1, Math.min(5, amount) - 1));
  return Array.from({ length: Math.min(5, amount) }, (_, index) => (
    <g key={index} transform={`translate(${index * step + 0.75} 1.75)`}>
      <path className={styles.ring} d="M4 0 H19 a4 4 0 0 1 4 4 V13 a4 4 0 0 1 -4 4 H11 L6 22 V17 H4 a4 4 0 0 1 -4 -4 V4 a4 4 0 0 1 4 -4 Z" />
      <text className={styles.sign} x={11.5} y={13} textAnchor="middle">
        ?
      </text>
    </g>
  ));
}

/* -- Marks --------------------------------------------------------------------------- */

interface MarkProps {
  band: Band;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A stretch of glaze in the colour of a reading. */
function Block({ band, x, y, width, height }: MarkProps) {
  if (band === "uncertain" || band === "none" || band === "other") {
    const line = Math.min(1, height / 3, width / 3);
    return (
      <rect
        className={styles.hollow}
        data-faint={band === "uncertain" ? undefined : true}
        x={x + line / 2}
        y={y + line / 2}
        width={Math.max(0.2, width - line)}
        height={height - line}
        strokeWidth={line}
        rx={0.8}
      />
    );
  }
  return <rect className={band === "pathogenic" ? styles.harm : band === "benign" ? styles.harmless : styles.dispute} x={x} y={y} width={width} height={height} rx={Math.min(1.5, height / 3)} />;
}

/** The same as a mark of its own, round when harmless, so that colour is never the only sign. */
function Mark(props: MarkProps) {
  const { band, x, y, width, height } = props;
  if (band !== "benign") return <Block {...props} y={y + (height - Math.max(width, 5)) / 2} height={Math.max(width, 5)} />;
  return <ellipse className={styles.harmless} cx={x + width / 2} cy={y + height / 2} rx={width / 2} ry={Math.max(width, 5) / 2} />;
}
