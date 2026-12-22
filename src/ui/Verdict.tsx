/** The answer, written the way a proofreader would: the old reading struck, the new one put in. */

import type { Subject } from "@/agents/facts";
import type { Verdict as Finding } from "@/agents/compose";
import { inPlainWords } from "@/genome/reading";
import { capital, onDay } from "@/genome/say";

import { Caret, Chip, Stet, Struck } from "./marks";
import styles from "./verdict.module.css";

export interface VerdictProps {
  subject: Subject | null;
  /** What was asked, shown until the record is found. */
  asked: string;
  finding: Finding | null;
  /** What stands in for the answer while there is none. */
  meanwhile: string;
  /** Day the old reading was looked up for. */
  day: string | null;
  /** True once the replay has reached today. */
  settled: boolean;
}

export function Verdict({ subject, asked, finding, meanwhile, day, settled }: VerdictProps) {
  const change = subject ? [subject.gene, subject.coding ?? subject.name].filter(Boolean).join(" ") : asked;
  return (
    <section className={styles.verdict} data-settled={settled || undefined} aria-label="The reading">
      <h1 className={styles.change}>
        <span className="mono">{change}</span>
        {subject?.protein && <span className={`mono ${styles.protein}`}>{subject.protein}</span>}
      </h1>
      {finding ? <Answer finding={finding} day={day} settled={settled} /> : <p className={styles.waiting}>{meanwhile}</p>}
    </section>
  );
}

function Answer({ finding, day, settled }: { finding: Finding; day: string | null; settled: boolean }) {
  const { before, after, kind, since, lines } = finding;
  const plain = after.band === "none" || kind === "unfiled" ? null : capital(inPlainWords(after.text));
  return (
    <div className={styles.answer}>
      {before && (
        <p className={styles.before}>
          <span className={styles.line}>
            <Chip band={before.band} size={14} />
            <span className="sr">Then: </span>
            <Struck drawn={settled}>{before.text}</Struck>
          </span>
          {day && <span className={styles.when}>on {onDay(day)}</span>}
        </p>
      )}
      <p className={styles.after} data-inserted={before ? true : undefined} data-stands={kind === "same" || undefined}>
        {before && (
          <span className={styles.caret}>
            <Caret size={18} />
          </span>
        )}
        <span className={styles.line}>
          <Chip band={after.band} size={22} />
          <span className="sr">Now: </span>
          <strong>{kind === "same" ? <Stet>{after.text}</Stet> : after.text}</strong>
        </span>
      </p>
      <p className={styles.note}>
        {plain && <span>{plain}</span>}
        <span className={styles.lines}>
          {kind === "same" && since ? `Let it stand. ${lines.join(" ")}` : lines.join(" ")}
        </span>
      </p>
    </div>
  );
}
