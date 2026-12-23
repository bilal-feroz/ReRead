"use client";

import { useMemo, useRef, useState } from "react";
import { ArrowRight, RotateCcw } from "lucide-react";

import { plainReading } from "@/genome/reading";
import { count, number } from "@/genome/say";

import type { Pasted } from "./App";
import styles from "./dna.module.css";
import { linesOf, unreadLetters, type Line } from "./lines";
import { Chip, Struck } from "./marks";
import panel from "./panels/panels.module.css";
import sheet from "./sheet.module.css";
import { bandKnown, LOOSE, MOST_ASKED, type Comparison, type Found, type Known } from "./useComparison";
import { useViewport, useWidth } from "./useWidth";

export interface DnaSheetProps {
  pasted: Pasted;
  state: "looking" | "failed" | Comparison;
  known: Known;
  main: Found | null;
  onPick: (found: Found) => void;
  onRead: (found: Found) => void;
  onAgain: () => void;
}

export function DnaSheet({ pasted, state, known, main, onPick, onRead, onAgain }: DnaSheetProps) {
  return (
    <aside className={sheet.sheet} aria-label="How this DNA differs from the reference genome">
      <p className={sheet.provenance}>
        <span>Your DNA stays in this browser. Only the names of the differences are looked up</span>
      </p>
      {state === "looking" ? (
        <section className={sheet.section} data-state="working" aria-busy>
          <header className={sheet.head}>
            <h2>Comparing letter by letter</h2>
          </header>
          <p className={sheet.pending}>Looking through 157 genes</p>
        </section>
      ) : state === "failed" ? (
        <section className={sheet.section}>
          <header className={sheet.head}>
            <h2>Not compared yet</h2>
          </header>
          <div className={sheet.failed}>
            <p>The bundled genes did not load, so there is nothing to compare with.</p>
            <button type="button" className={sheet.again} onClick={onAgain}>
              <RotateCcw size={16} strokeWidth={1.5} aria-hidden />
              Try again
            </button>
          </div>
        </section>
      ) : state.matches.length === 0 ? (
        <Elsewhere comparison={state} />
      ) : (
        <>
          <Differences pasted={pasted} comparison={state} known={known} main={main} onPick={onPick} onRead={onRead} />
          <Letters comparison={state} known={known} main={main} onPick={onPick} />
          <Open comparison={state} />
        </>
      )}
    </aside>
  );
}

function Differences({
  pasted,
  comparison,
  known,
  main,
  onPick,
  onRead,
}: Omit<DnaSheetProps, "state" | "onAgain"> & { comparison: Comparison }) {
  const { found, placed, same } = comparison;
  const loose = same / placed < LOOSE;
  const several = new Set(comparison.matches.map((match) => match.gene)).size > 1;
  return (
    <section className={sheet.section}>
      <header className={sheet.head}>
        <h2>{found.length === 0 ? "No differences" : count(found.length, "difference")}</h2>
        <span>{comparison.took < 1000 ? "Compared here, just now" : `Compared here in ${(comparison.took / 1000).toFixed(1)} s`}</span>
      </header>
      <div className={sheet.body}>
        <p className={sheet.lede}>
          {same < placed
            ? `${number(same)} of ${number(placed)} letters are the same as in the reference genome.`
            : found.length === 0
              ? `All ${number(placed)} letters are the same as in the reference genome.`
              : `All ${number(placed)} letters are in the reference genome too, but it has some that are missing here.`}{" "}
          {loose
            ? "That is a loose fit. This may be a related gene or another species, and then the differences say nothing about a person."
            : found.length > 0 && "People differ from the reference in 4 to 5 million places, so a difference alone is no cause for alarm."}
        </p>
        {pasted.sample && (
          <p className={panel.key}>This sample is made up: the reference sequence of BRCA1 with two real changes put in.</p>
        )}
        {found.length > 0 && (
          <ul className={styles.found}>
            {found.map((item) => {
              const answer = known.get(item.name);
              return (
                <li key={item.name} data-main={item === main || undefined}>
                  <button type="button" className={styles.pick} aria-pressed={item === main} onClick={() => onPick(item)}>
                    <Chip band={bandKnown(known, item.name)} size={14} />
                    <span className={styles.change}>
                      <span className="mono">
                        {several && `${item.match.gene.gene} `}
                        {item.difference.change}
                        {(item.effect.protein ?? (answer !== "failed" && answer?.protein)) && (
                          <span className={styles.protein}>{item.effect.protein ?? (answer as { protein: string }).protein}</span>
                        )}
                      </span>
                      <span>
                        {item.effect.words}
                        {item.difference.mixed && ". Both letters are present, as with one changed copy"}
                      </span>
                      <span className={styles.reading}>
                        {answer === undefined
                          ? found.indexOf(item) < MOST_ASKED
                            ? "Asking ClinVar"
                            : "Not looked up"
                          : answer === "failed"
                            ? "ClinVar did not answer"
                            : answer === null
                              ? "Nothing filed in ClinVar"
                              : `${plainReading(answer.description)} today, says ClinVar`}
                      </span>
                    </span>
                  </button>
                  <button type="button" className={styles.read} onClick={() => onRead(item)} aria-label={`Check ${item.name}`}>
                    Check
                    <ArrowRight size={16} strokeWidth={1.5} aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}

/** Lines shown on either side of a difference before the rest is folded away. */
const AROUND = 1;

/** Letters that fit on a line, in tens. The measures are those of .letters and .number in dna.module.css. */
function lettersPerLine(width: number, small: boolean): number {
  const [label, letter] = small ? [82, 7.6] : [96, 8.86];
  return Math.max(20, Math.floor((width - label) / letter / 10) * 10);
}

function Letters({ comparison, known, main, onPick }: Pick<DnaSheetProps, "known" | "main" | "onPick"> & { comparison: Comparison }) {
  const [all, setAll] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const perLine = lettersPerLine(useWidth(body), useViewport().width <= 480);
  const blocks = useMemo(
    () => [...comparison.matches].sort((a, b) => a.from - b.from).map((match) => ({ match, lines: linesOf(match, perLine) })),
    [comparison, perLine],
  );
  const total = blocks.reduce((sum, block) => sum + block.lines.length, 0);
  const foldable = total > 8;
  return (
    <section className={sheet.section}>
      <header className={sheet.head}>
        <h2>Letter by letter</h2>
      </header>
      <div ref={body} className={sheet.body}>
        {blocks.map(({ match, lines }) => (
          <div key={`${match.from}`} className={`mono ${styles.letters}`}>
            {fold(lines, all || !foldable).map((entry) =>
              typeof entry === "number" ? (
                <p key={`fold${entry}${match.from}`} className={styles.folded}>
                  {count(entry, "line")} the same
                </p>
              ) : (
                <p key={entry.label} data-changed={entry.changed || undefined}>
                  <span className={styles.number}>{entry.label}</span>
                  <span>
                    {entry.pieces.map((piece, index) => {
                      if (piece.kind === "same") return <span key={index}>{piece.text}</span>;
                      const item = comparison.found.find((other) => other.match === match && other.change === piece.change)!;
                      return (
                        <button
                          key={index}
                          type="button"
                          className={styles.mark}
                          data-band={bandKnown(known, item.name)}
                          aria-pressed={item === main}
                          aria-label={`Show ${item.name}`}
                          onClick={() => onPick(item)}
                        >
                          {piece.was && (
                            <span className={styles.was}>
                              <Struck>{piece.was}</Struck>
                            </span>
                          )}
                          {piece.now || "‸"}
                        </button>
                      );
                    })}
                  </span>
                </p>
              ),
            )}
          </div>
        ))}
        {foldable && (
          <button type="button" className={panel.more} onClick={() => setAll(!all)}>
            {all ? "Show only the lines that differ" : `Show all ${count(total, "line")}`}
          </button>
        )}
        <p className={panel.key}>Your letters, as the gene is read. What the reference has instead is struck out above</p>
      </div>
    </section>
  );
}

/** Keeps lines near a difference, and says how many are left out in between. */
function fold(lines: readonly Line[], all: boolean): (Line | number)[] {
  if (all) return [...lines];
  const kept = lines.map((_, index) => lines.slice(Math.max(0, index - AROUND), index + AROUND + 1).some((line) => line.changed));
  if (!kept.includes(true)) return [...lines.slice(0, 3), lines.length - 3];
  const result: (Line | number)[] = [];
  lines.forEach((line, index) => {
    const last = result.at(-1);
    if (kept[index]) result.push(line);
    else if (typeof last === "number") result[result.length - 1] = last + 1;
    else result.push(1);
  });
  return result;
}

function Open({ comparison }: { comparison: Comparison }) {
  const unread = comparison.matches.reduce((sum, match) => sum + unreadLetters(match).size, 0);
  return (
    <section className={sheet.section}>
      <header className={sheet.head}>
        <h2>What this leaves open</h2>
      </header>
      <ul className={styles.open}>
        <li>Raw sequence contains reading errors, most often near its ends. ReRead cannot tell an error from a real difference.</li>
        {unread > 0 && (
          <li>
            {count(unread, "letter")} could not be read by the sequencer and {unread === 1 ? "is" : "are"} left out of the count.
          </li>
        )}
        <li>Long deletions, repeats and changes outside this stretch do not show up here.</li>
        <li>A clinical lab confirms a difference before anyone acts on it.</li>
      </ul>
    </section>
  );
}

function Elsewhere({ comparison }: { comparison: Comparison }) {
  const genes = comparison.reference.index.genes.map((gene) => gene.gene).sort();
  return (
    <section className={sheet.section}>
      <header className={sheet.head}>
        <h2>Not from these genes</h2>
      </header>
      <div className={sheet.body}>
        <p className={sheet.lede}>
          ReRead carries the letters of {genes.length} genes, mostly ones that are tested for inherited disease. This DNA may
          come from another gene, from between genes, or from another species.
        </p>
        <p className={`mono ${styles.genes}`}>{genes.join("  ")}</p>
      </div>
    </section>
  );
}
