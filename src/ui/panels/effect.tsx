/** Panels about what the change does: one codon, the reading frame, and what the computers predict. */

import type { Panel } from "@/agents/compose";
import residues from "@/data/residues.json";
import type { AminoAcid } from "@/genome/dna";
import { AMINO_ACIDS, CODONS } from "@/genome/dna";
import { capital, count, number } from "@/genome/say";

import { Caret, Chip, Struck } from "../marks";
import styles from "./panels.module.css";

type Of<K extends Panel["kind"]> = Extract<Panel, { kind: K }>;

/* -- One codon ------------------------------------------------------------- */

const NATURE: Readonly<Record<AminoAcid["nature"], string>> = {
  nonpolar: "repels water",
  polar: "mixes with water",
  positive: "positive charge",
  negative: "negative charge",
};

/** At body pH only some of the histidines in a protein are charged. */
function traitOf(acid: AminoAcid): string {
  return acid.letter === "H" ? "can carry a charge" : NATURE[acid.nature];
}

export function Codon({ panel }: { panel: Of<"codon"> }) {
  const { codon, from, to } = panel;
  const tallest = Math.max(topOf(from), topOf(to), 2);
  return (
    <figure className={`${styles.panel} ${styles.codon}`}>
      <Side letters={codon.before} place={codon.place} acid={from} residue={codon.from} tallest={tallest} struck />
      <Side letters={codon.after} place={codon.place} acid={to} residue={codon.to} tallest={tallest} />
    </figure>
  );
}

function Side({
  letters,
  place,
  acid,
  residue,
  tallest,
  struck = false,
}: {
  letters: string;
  place: number;
  acid: AminoAcid | null;
  residue: string;
  tallest: number;
  struck?: boolean;
}) {
  return (
    <div className={styles.side}>
      <span className="sr">{struck ? "Before: " : "After: "}</span>
      <p className={styles.triplet} data-struck={struck || undefined}>
        {[...letters].map((letter, index) =>
          index !== place ? (
            <span key={index}>{letter}</span>
          ) : struck ? (
            <span key={index}>
              <Struck>{letter}</Struck>
            </span>
          ) : (
            <span key={index} className={styles.inserted}>
              <b>{letter}</b>
              <Caret size={11} />
            </span>
          ),
        )}
      </p>
      <AcidDrawing acid={acid} tallest={tallest} />
      <p className={styles.acid}>
        <b>{acid ? capital(acid.name) : residue === "*" ? "Stop" : "Unknown"}</b>
        <span>{acid ? traitOf(acid) : residue === "*" ? "the chain ends here" : ""}</span>
      </p>
    </div>
  );
}

type Atom = [x: number, y: number, element: string, backbone: number];
type Bond = [a: number, b: number, order: number];
const DRAWINGS = residues as unknown as Record<string, { atoms: Atom[]; bonds: Bond[] }>;
const UNIT = 23;
const VALENCE: Readonly<Record<string, number>> = { N: 3, O: 2, S: 2 };

function topOf(acid: AminoAcid | null): number {
  return acid ? Math.max(...DRAWINGS[acid.letter]!.atoms.map(([, y]) => y)) : 0;
}

/**
 * The amino acid as a chemist draws it, standing in its chain: the backbone runs
 * along the bottom in grey and goes on to both sides, the side chain stands up.
 */
function AcidDrawing({ acid, tallest }: { acid: AminoAcid | null; tallest: number }) {
  const [left, right] = [-3.9, 2.9];
  const height = (tallest + 1.9 + 0.55) * UNIT;
  const width = (right - left) * UNIT;
  const sx = (x: number) => (x - left) * UNIT;
  const sy = (y: number) => (tallest + 0.55 - y) * UNIT;
  if (!acid) {
    return (
      <svg className={styles.acidDrawing} viewBox={`0 0 ${width} ${height}`} width={width} height={height} aria-hidden>
        <line x1={sx(-1.9)} y1={sy(-0.25)} x2={sx(0)} y2={sy(-0.25)} data-chain strokeDasharray="3 4" />
        <line x1={sx(0)} y1={sy(0.55)} x2={sx(0)} y2={sy(-1.05)} strokeWidth={3} />
      </svg>
    );
  }
  const { atoms, bonds } = DRAWINGS[acid.letter]!;
  const near = atoms.map((_, index) => bonds.filter(([a, b]) => a === index || b === index));
  const isEnd = (index: number) => atoms[index]![2] === "O" && atoms[index]![3] === 1 && near[index]!.every(([, , order]) => order === 1);
  const labelOf = (index: number): { text: string; hydrogens: number } | null => {
    const [, , element, backbone] = atoms[index]!;
    if (element === "C" || isEnd(index)) return null;
    const used = near[index]!.reduce((sum, [, , order]) => sum + order, 0);
    // The hydrogen on the backbone nitrogen is written below it, where it does not touch the chain.
    return { text: element, hydrogens: backbone ? 0 : Math.max(0, (VALENCE[element] ?? 0) - used) };
  };
  const nitrogen = atoms.findIndex(([, , element, backbone]) => element === "N" && backbone === 1);
  const [nx, ny] = atoms[nitrogen]!;
  // Proline closes a ring onto its own nitrogen, so there the chain has to leave downwards.
  const closed = near[nitrogen]!.length > 1;
  const away = closed ? [0, -1] : [-0.866, 0.5];

  return (
    <svg className={styles.acidDrawing} viewBox={`0 0 ${width} ${height}`} width={width} height={height} aria-hidden>
      <line x1={sx(nx + away[0]! * 0.38)} y1={sy(ny + away[1]! * 0.38)} x2={sx(nx + away[0]!)} y2={sy(ny + away[1]!)} data-chain strokeDasharray="3 4" />
      {!closed && (
        <text x={sx(nx)} y={sy(ny) + 19} textAnchor="middle" data-chain>
          H
        </text>
      )}
      {bonds.map(([a, b, order], index) => {
        const [p, q] = [atoms[a]!, atoms[b]!];
        const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
        const [ux, uy] = [(q[0] - p[0]) / length, (q[1] - p[1]) / length];
        const trim = (at: number) => (labelOf(at) ? 0.33 : 0);
        const [x1, y1, x2, y2] = [p[0] + ux * trim(a), p[1] + uy * trim(a), q[0] - ux * trim(b), q[1] - uy * trim(b)];
        const chain = p[3] === 1 && q[3] === 1;
        const common = { "data-chain": chain || undefined, strokeDasharray: isEnd(a) || isEnd(b) ? "3 4" : undefined };
        if (order === 1) return <line key={index} x1={sx(x1)} y1={sy(y1)} x2={sx(x2)} y2={sy(y2)} {...common} />;
        // The second line of a double bond goes on the inside of a ring, or evenly on both sides at an end.
        const [across, up] = [-uy, ux];
        const others = [...near[a]!, ...near[b]!].flatMap(([i, j]) => [i, j]).filter((i) => i !== a && i !== b).map((i) => atoms[i]!);
        const lean = others.reduce((sum, atom) => sum + (atom[0] - p[0]) * across + (atom[1] - p[1]) * up, 0);
        const outer = near[a]!.length === 1 || near[b]!.length === 1;
        const lines = outer ? [[0.085, 0], [-0.085, 0]] : [[0, 0], [lean >= 0 ? 0.18 : -0.18, 0.14]];
        return lines.map(([shift, cut]) => (
          <line
            key={`${index}:${shift}`}
            x1={sx(x1 + across * shift! + ux * cut!)}
            y1={sy(y1 + up * shift! + uy * cut!)}
            x2={sx(x2 + across * shift! - ux * cut!)}
            y2={sy(y2 + up * shift! - uy * cut!)}
            {...common}
          />
        ));
      })}
      {atoms.map(([x, y, , backbone], index) => {
        const label = labelOf(index);
        if (!label) return null;
        const h = label.hydrogens > 0 ? "H" : "";
        const small = label.hydrogens > 1 ? String(label.hydrogens) : "";
        // Hydrogens are written on the side away from the bond.
        const towards = near[index]!.reduce((sum, [a, b]) => sum + atoms[a === index ? b : a]![0] - x, 0);
        const left = towards > 0.1;
        const offset = h ? (left ? 5 : -5) : 0;
        return (
          <text
            key={index}
            x={sx(x) + offset}
            y={sy(y) + 5}
            textAnchor={h ? (left ? "end" : "start") : "middle"}
            data-chain={backbone === 1 || undefined}
          >
            {left && h}
            {left && small && <tspan className={styles.small} dy={3}>{small}</tspan>}
            <tspan dy={left && small ? -3 : 0}>{label.text}</tspan>
            {!left && h}
            {!left && small && <tspan className={styles.small} dy={3}>{small}</tspan>}
          </text>
        );
      })}
    </svg>
  );
}

/* -- The reading frame ----------------------------------------------------- */

export function Frame({ panel }: { panel: Of<"frame"> }) {
  const { frame } = panel;
  const { before, after, at, removed, added, firstCodon, residue, untilStop, swap } = frame;
  const stop = untilStop === null ? null : residue + untilStop;
  // Where the code reads as usual again, if it does.
  const again = swap && !swap.gained.includes("*") ? residue + swap.gained.length : Infinity;
  return (
    <figure className={styles.panel}>
      <Codons title="Usually" letters={before} first={firstCodon} marked={[at, at + removed]} mark="cut" same={() => true} />
      <Codons title="With the change" letters={after} first={firstCodon} marked={[at, at + added]} mark="add" same={(number) => number < residue || number >= again} />
      <figcaption className={styles.key}>
        {Number.isFinite(again)
          ? `From codon ${number(again)} on, everything reads as usual`
          : stop === null
            ? `Starts at codon ${number(firstCodon)}`
            : untilStop! > 8
              ? `The new reading runs on for ${count(untilStop!, "codon")} until it meets a stop, at codon ${number(stop)}`
              : `The new stop comes at codon ${number(stop)}`}
      </figcaption>
    </figure>
  );
}

/** One row of codons. Those that do not fit wrap out of sight, so the row is always full and never cut mid-codon. */
function Codons({
  title,
  letters,
  first,
  marked: [from, to],
  mark,
  same,
}: {
  title: string;
  letters: string;
  first: number;
  marked: [number, number];
  mark: "cut" | "add";
  same: (number: number) => boolean;
}) {
  const codons: { number: number; letters: string; residue: string; start: number }[] = [];
  for (let start = 0; start + 3 <= letters.length; start += 3) {
    const triplet = letters.slice(start, start + 3);
    const residue = CODONS[triplet] ?? "X";
    codons.push({ number: first + start / 3, letters: triplet, residue, start });
    if (residue === "*") break;
  }
  return (
    <div className={styles.frame}>
      <p className={styles.quiet}>{title}</p>
      <div className={styles.codons}>
        {codons.map(({ number, letters: triplet, residue, start }) => (
          <span key={start} className={styles.unit} data-stop={residue === "*" || undefined} data-same={same(number) || undefined}>
            <span className={styles.triplets}>
              {[...triplet].map((letter, index) => {
                const inside = start + index >= from && start + index < to;
                return (
                  <span key={index} data-mark={inside ? mark : undefined}>
                    {letter}
                  </span>
                );
              })}
            </span>
            <span className={styles.residue}>{residue === "*" ? "Stop" : (AMINO_ACIDS[residue]?.code ?? "?")}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/* -- Predictions ----------------------------------------------------------- */

const SIDE = { harm: "pathogenic", harmless: "benign", between: "uncertain" } as const;

export function Predictions({ panel }: { panel: Of<"predictions"> }) {
  const caption = <figcaption className={styles.caption}>What computer models expect</figcaption>;
  if (panel.missing) {
    return (
      <figure className={styles.panel}>
        {caption}
        <p className={styles.key}>{panel.missing}, so their scores are missing from this reading</p>
      </figure>
    );
  }
  return (
    <figure className={styles.panel}>
      {caption}
      <table className={styles.predictions}>
        <thead>
          <tr>
            <th scope="col">
              <span className="sr">Model</span>
            </th>
            <th scope="col" className={styles.scale}>
              <span>No effect</span>
              <span>Damaging</span>
            </th>
            <th scope="col">
              <span className="sr">Score</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {panel.items.map((item) => (
            <tr key={item.name} data-tip={`${item.name} ${item.value}\n${capital(item.call)}`}>
              <th scope="row">{item.name}</th>
              <td>
                <span className={styles.track}>
                  {item.unsure && <i className={styles.unsure} style={{ left: `${item.unsure[0] * 100}%`, right: `${100 - item.unsure[1] * 100}%` }} />}
                  <span className={styles.at} style={{ left: `${item.place * 100}%` }}>
                    <Chip band={SIDE[item.side]} size={12} />
                  </span>
                </span>
              </td>
              <td>{item.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className={styles.key}>The darker stretch of each line is where that model cannot tell</p>
    </figure>
  );
}
