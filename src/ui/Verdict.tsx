/** The answer at a glance: one headline, what it was called then, and what it is called today. */

import { ArrowRight } from "lucide-react";

import type { Story, Verdict as Finding } from "@/agents/compose";
import type { Subject } from "@/agents/facts";
import { knownFor } from "@/data/genes-in-words";
import { plainReading, type Band } from "@/genome/reading";
import { inMonth } from "@/genome/say";

import { Chip, Stet, Struck } from "./marks";
import styles from "./verdict.module.css";

export interface VerdictProps {
  subject: Subject | null;
  /** What was asked, shown until the record is found. */
  asked: string;
  finding: Finding | null;
  story: Story | null;
  /** What stands in for the answer while there is none. */
  meanwhile: string;
  /** Day the old reading was looked up for. */
  day: string | null;
  /** The reader was not sure of the date, so the day is one ReRead picked. */
  guessed: boolean;
  /** True once the replay has reached today. */
  settled: boolean;
}

export function Verdict({ subject, asked, finding, story, meanwhile, day, guessed, settled }: VerdictProps) {
  const change = subject ? [subject.gene, subject.coding ?? subject.name].filter(Boolean).join(" ") : asked;
  const linked = knownFor(subject?.gene);
  return (
    <section className={styles.verdict} data-settled={settled || undefined} aria-label="The answer">
      <p className={styles.change}>
        <span className="mono">{change}</span>
        {linked && (
          <span className={styles.linked}>
            {subject!.gene} is linked to {linked}
          </span>
        )}
      </p>
      <h1 className={styles.headline}>{story?.headline ?? meanwhile}</h1>
      {finding && <Answer finding={finding} day={day} guessed={guessed} settled={settled} />}
    </section>
  );
}

function Answer({ finding, day, guessed, settled }: { finding: Finding; day: string | null; guessed: boolean; settled: boolean }) {
  const { before, after, kind, lines } = finding;
  if (kind === "unfiled") return <p className={styles.note}>{lines.join(" ")}</p>;
  if (kind === "same") {
    return (
      <div className={styles.move}>
        <Side when="Then and today" band={after.band} text={after.text}>
          <Stet>{plainReading(after.text)}</Stet>
        </Side>
      </div>
    );
  }
  const month = day ? inMonth(day) : "then";
  return (
    <div className={styles.move}>
      <Side when={guessed ? `In ${month}` : `Your report, ${month}`} band={before?.band ?? "none"} text={before?.text ?? null}>
        <Struck drawn={settled}>{before ? plainReading(before.text) : "No answer"}</Struck>
      </Side>
      <ArrowRight className={styles.arrow} size={28} strokeWidth={1.5} aria-hidden />
      <Side now when="Today" band={after.band} text={after.text}>
        {plainReading(after.text)}
      </Side>
    </div>
  );
}

function Side({ when, band, text, now, children }: { when: string; band: Band; text: string | null; now?: boolean; children: React.ReactNode }) {
  return (
    <div className={styles.side} data-now={now || undefined}>
      <p className={styles.when}>{when}</p>
      <p className={styles.word}>
        <Chip band={band} size={20} />
        <strong>{children}</strong>
      </p>
      {/* The official wording stays in sight: it is what the report and the record say. */}
      <p className={styles.official}>{text ? `ClinVar: ${text}` : "Not in ClinVar yet"}</p>
    </div>
  );
}
