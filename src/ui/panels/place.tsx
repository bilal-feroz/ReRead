/** Panels that show where something is: along the gene, at a splice site, on the protein. */

import type { Panel } from "@/agents/compose";
import { exonsIn } from "@/genome/extent";
import { positionAt } from "@/genome/locus";
import { describeLetter, type GeneModel } from "@/genome/model";
import { count, list, number } from "@/genome/say";
import { proteinUrl } from "@/sources/links";

import { layOutExons } from "../exons";
import { Drawing } from "./Drawing";
import styles from "./panels.module.css";

type Of<K extends Panel["kind"]> = Extract<Panel, { kind: K }>;

export function Address({ panel }: { panel: Of<"address"> }) {
  const { locus, chr, position } = panel;
  const { model } = locus;
  return (
    <figure className={styles.panel}>
      {model && <GeneMap model={model} position={position} />}
      <figcaption className={styles.meta}>
        <span className="mono">
          chr{chr}:{number(position)}
        </span>
        <span>GRCh38, {locus.strand === 1 ? "forward" : "reverse"} strand</span>
        {model && <span className="mono">{model.transcript}</span>}
      </figcaption>
    </figure>
  );
}

/** The same for a change that covers more letters than can be drawn. */
export function Reach({ panel }: { panel: Of<"extent"> }) {
  const { extent, model } = panel;
  const touched = exonsIn(extent);
  const total = model.exons.length;
  const label = !touched
    ? "Between exons"
    : touched[0] === touched[1]
      ? `Exon ${touched[0]} of ${total}`
      : `Exons ${touched[0]} to ${touched[1]} of ${total}`;
  return (
    <figure className={styles.panel}>
      <Drawing height={58} label={`${model.gene} has ${count(total, "exon")}. The change is here: ${label}.`}>
        {(width) => <Exons model={model} position={extent.start} until={extent.stop} home={touched} label={label} width={width} />}
      </Drawing>
      <figcaption className={styles.meta}>
        <span className="mono">
          chr{extent.chr}:{number(extent.start)}-{number(extent.stop)}
        </span>
        <span>GRCh38, {model.strand === 1 ? "forward" : "reverse"} strand</span>
        <span className="mono">{model.transcript}</span>
      </figcaption>
    </figure>
  );
}

/** The gene exon by exon, in reading order, with the introns squeezed so that all of it fits. */
function GeneMap({ model, position }: { model: GeneModel; position: number }) {
  const { exons, strand } = model;
  const here = describeLetter(model, position);
  const before = exons.findLastIndex(([start, end]) => (strand === 1 ? end < position : start > position));
  const label = here.exon
    ? `Exon ${here.exon} of ${exons.length}`
    : before < 0
      ? "Before exon 1"
      : before === exons.length - 1
        ? `After exon ${exons.length}`
        : `Between exons ${before + 1} and ${before + 2}`;
  return (
    <Drawing height={58} label={`${model.gene} has ${count(exons.length, "exon")}. The change is here: ${label}.`}>
      {(width) => <Exons model={model} position={position} home={here.exon ? [here.exon, here.exon] : null} label={label} width={width} />}
    </Drawing>
  );
}

function Exons({
  model,
  position,
  until = position,
  home,
  label,
  width,
}: {
  model: GeneModel;
  position: number;
  /** Last letter, when the change has more than one end. */
  until?: number;
  /** First and last exon to mark. */
  home: readonly [number, number] | null;
  label: string;
  width: number;
}) {
  const { exons, cds } = model;
  const { gap, lefts, widths, along, place } = layOutExons(model, width);
  const [from, to] = [place(position), place(until)].sort((a, b) => a - b) as [number, number];
  const mark = (from + to) / 2;
  const anchor = mark < 72 ? "start" : mark > width - 72 ? "end" : "middle";
  return (
    <>
      <line x1={0} x2={width} y1={18} y2={18} className={styles.rule} />
      {exons.map(([start, end], index) => {
        const coding = cds && Math.max(start, cds[0]) <= Math.min(end, cds[1]);
        const [a, b] = coding ? [along(index, Math.max(start, cds[0])), along(index, Math.min(end, cds[1]))] : [0, 0];
        return (
          <g key={index} className={styles.exon} data-here={(home && index + 1 >= home[0] && index + 1 <= home[1]) || undefined}>
            <rect x={lefts[index]} y={14} width={widths[index]} height={8} rx={1.5} />
            {coding && <rect x={Math.min(a, b)} y={8} width={Math.max(1, Math.abs(b - a))} height={20} rx={2} />}
            <rect
              className={styles.hit}
              x={lefts[index]! - gap / 2}
              y={0}
              width={widths[index]! + gap}
              height={34}
              data-tip={`Exon ${index + 1}\n${number(end - start + 1)} letters${coding ? "" : ", not part of the protein"}`}
            />
          </g>
        );
      })}
      <path
        className={styles.pointer}
        d={to - from < 10 ? `M${mark - 5} 40 L${mark} 33 L${mark + 5} 40` : `M${from} 33 V39 H${to} V33`}
      />
      <text x={mark} y={54} textAnchor={anchor} dx={anchor === "start" ? -5 : anchor === "end" ? 5 : 0} className={styles.strong}>
        {label}
      </text>
    </>
  );
}

/** The end of an intron and the start of an exon, letter by letter, with the mark the cell looks for. */
export function Splice({ panel }: { panel: Of<"splice"> }) {
  const { locus, exon, side, distance } = panel;
  const { letters, at, reference, observed } = locus;
  // Place of the first exon letter (at a start) or of the first intron letter (at an end).
  const border = side === "start" ? at + distance : at - distance + 1;
  const [from, to] = side === "start" ? [border - 11, border + 6] : [border - 6, border + 11];
  const mark = side === "start" ? [border - 2, border - 1] : [border, border + 1];
  const cells = [];
  for (let index = Math.max(0, from); index < Math.min(letters.length, to); index += 1) {
    const changed = index >= at && index < at + reference.length;
    const inExon = side === "start" ? index >= border : index < border;
    const letter = letters[index]!;
    cells.push(
      <span
        key={index}
        className={styles.cell}
        data-exon={inExon || undefined}
        data-mark={mark.includes(index) || undefined}
        data-changed={changed || undefined}
        data-tip={locus.model ? `${describeLetter(locus.model, positionAt(locus, index)).label}\n${letter}` : undefined}
      >
        {changed && <b>{(observed[index - at] ?? "–").toLowerCase()}</b>}
        <span>{inExon ? letter : letter.toLowerCase()}</span>
      </span>,
    );
  }
  const [left, right] = side === "start" ? ["Cut out", `Exon ${exon}, kept`] : [`Exon ${exon}, kept`, "Cut out"];
  return (
    <figure className={styles.panel}>
      <div className={styles.splice}>
        <div className={styles.cells}>{cells}</div>
        <figcaption className={styles.ends}>
          <span>{left}</span>
          <span>{right}</span>
        </figcaption>
      </div>
      <p className={styles.key}>The boxed pair is the mark the cell cuts at. The changed letter is written above the usual one</p>
    </figure>
  );
}

/** The protein from end to end, with its named parts and the residue in question. */
export function Protein({ panel }: { panel: Of<"protein"> }) {
  const { map, residue, until } = panel;
  const parts = map.parts.filter((part) => part.end - part.start > 2).sort((a, b) => b.end - b.start - (a.end - a.start));
  const label =
    until === null
      ? `Residue ${number(residue)}`
      : until === residue
        ? `Stops at ${number(residue)}`
        : `Out of step from ${number(residue)}, stops at ${number(until)}`;
  const home = parts.filter((part) => residue >= part.start && residue <= part.end);
  const names = [...new Set(home.map((part) => `${part.name} (${number(part.start)} to ${number(part.end)})`))];
  return (
    <figure className={styles.panel}>
      <Drawing height={62} label={`${map.name}, ${number(map.length)} residues long. ${label}.`}>
        {(width) => {
          const at = (value: number) => ((Math.min(value, map.length + 1) - 1) / map.length) * width;
          const mark = at(residue + 0.5);
          const reach = label.length * 3.6;
          const anchor = mark < reach ? "start" : mark > width - reach ? "end" : "middle";
          return (
            <>
              <rect x={0} y={16} width={width} height={8} rx={4} className={styles.chain} />
              {parts.map((part) => {
                const domain = part.kind === "domain";
                return (
                  <rect
                    key={`${part.name}${part.start}`}
                    className={styles.part}
                    data-here={home.includes(part) || undefined}
                    x={at(part.start)}
                    y={domain ? 6 : 12}
                    width={Math.max(4, ((part.end - part.start + 1) / map.length) * width - 1)}
                    height={domain ? 28 : 16}
                    rx={4}
                    data-tip={`${part.name}\nResidues ${number(part.start)} to ${number(part.end)}`}
                  />
                );
              })}
              {until !== null && until <= map.length && (
                <g className={styles.lost}>
                  <rect x={at(until)} y={4} width={width - at(until)} height={32} />
                  <line x1={at(until)} x2={width} y1={20} y2={20} />
                </g>
              )}
              <line x1={mark} x2={mark} y1={0} y2={42} className={styles.needle} />
              <text x={mark} y={57} textAnchor={anchor} className={styles.strong}>
                {label}
              </text>
            </>
          );
        }}
      </Drawing>
      <figcaption className={styles.meta}>
        <a href={proteinUrl(map.accession)} target="_blank" rel="noreferrer">
          {map.name}
        </a>
        <span>{number(map.length)} residues</span>
        {parts.length > 0 && <span>{names.length > 0 ? `In ${list(names)}` : "Outside the parts UniProt names"}</span>}
      </figcaption>
    </figure>
  );
}
