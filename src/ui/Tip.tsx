/** What is known about the letter under the pointer. */

import type { Neighbour } from "@/agents/facts";
import { AMINO_ACIDS } from "@/genome/dna";
import { shortReading, BAND_LABEL } from "@/genome/reading";
import { count } from "@/genome/say";

import { Chip } from "./marks";
import type { Codon, Letter } from "./paint";
import styles from "./tip.module.css";

export interface TipContent {
  letter: Letter;
  codon: Codon | null;
  /** Other changes filed at this letter, or null when nobody has looked. */
  known: readonly Neighbour[] | null;
}

const SHOWN = 4;

export function Tip({ content, x, y, width }: { content: TipContent; x: number; y: number; width: number }) {
  const { letter, codon, known } = content;
  const residue = codon ? (codon.residue === "*" ? "stop" : AMINO_ACIDS[codon.residue]?.name) : null;
  const side = x > width - 260 ? "left" : "right";
  const shown = known?.slice(0, SHOWN) ?? [];
  /** The change to the protein says more, unless two changes have the same one. */
  const nameOf = ({ protein, coding, name }: Neighbour) =>
    protein && shown.filter((item) => item.protein === protein).length === 1 ? protein : (coding ?? protein ?? name);
  return (
    <div className={styles.tip} data-side={side} style={{ transform: `translate(${Math.round(x)}px, ${Math.round(y)}px)` }}>
      <div className={styles.card}>
        <p className={styles.name}>
          <span className="mono">{letter.label ? `${letter.label} ${letter.base}` : letter.edit === null ? letter.base : `Added ${letter.base}`}</span>
          <span>
            {codon ? `${codon.codon}, ${residue} ${codon.number}` : letter.exon ? `Exon ${letter.exon}` : letter.label ? "Between exons" : ""}
          </span>
        </p>
        {known === null ? null : known.length > 0 ? (
          <ul>
            {shown.map((item) => (
              <li key={item.id}>
                <Chip band={item.band} size={10} />
                <span className="mono">{nameOf(item)}</span>
                <span className={styles.reading}>{BAND_LABEL[item.band] ?? shortReading(item.band)}</span>
              </li>
            ))}
            {known.length > SHOWN && <li className={styles.more}>and {count(known.length - SHOWN, "other change")}</li>}
          </ul>
        ) : (
          <p className={styles.more}>No other change filed here</p>
        )}
      </div>
    </div>
  );
}
