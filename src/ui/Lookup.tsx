"use client";

import { useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { ArrowRight } from "lucide-react";

import { describeQuery, parseQuery, SHORTEST_DNA, type Query } from "@/genome/query";

import styles from "./lookup.module.css";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const IDLE = "Also takes rs numbers, ClinVar IDs, gene names and raw DNA";
/** ClinVar opened in 2013; nothing can be compared with an earlier day. */
const FIRST_YEAR = 2013;

export interface LookupProps {
  text: string;
  since: string | null;
  onText: (text: string) => void;
  onSince: (since: string | null) => void;
  onAsk: (query: Query, text: string) => void;
  /** Where the letter is, once the bundled genome knows. */
  place?: string | null;
  /** Said under the field while nothing is typed. */
  idle?: string;
  compact?: boolean;
  busy?: boolean;
}

export function Lookup({ text, since, onText, onSince, onAsk, place, idle = IDLE, compact, busy }: LookupProps) {
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const [complaint, setComplaint] = useState<string | null>(null);
  const query = useMemo(() => parseQuery(text), [text]);
  const thisYear = new Date().getFullYear();
  const [year, month] = since ? since.split("-") : ["", ""];

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    const problem = problemWith(query);
    setComplaint(problem);
    if (problem) field.current?.focus();
    else onAsk(query, text.trim());
  };
  const press = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) submit(event);
  };
  const choose = (nextYear: string, nextMonth: string) => {
    onSince(nextYear ? `${nextYear}-${nextMonth || "06"}` : null);
  };

  const heard =
    query.kind === "gene"
      ? `${query.symbol}, a gene. Its changed readings are listed further down`
      : query.kind === "dna" && query.dna.letters.length >= SHORTEST_DNA
        ? `${describeQuery(query)}. It is compared in this browser and never sent`
        : describeQuery(query);
  const placed = query.kind === "change" || query.kind === "position";
  const hint = complaint ?? (heard && placed ? `Reads as ${heard}${place ? `, ${place}` : ""}` : heard);

  return (
    <form className={styles.lookup} data-compact={compact || undefined} onSubmit={submit} noValidate>
      <div className={styles.field}>
        <label className={compact ? "sr" : styles.label} htmlFor={`${id}-text`}>
          The change, as your report writes it
        </label>
        <textarea
          ref={field}
          id={`${id}-text`}
          className={styles.text}
          rows={1}
          value={text}
          placeholder="BRCA1 c.5056C>T"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-describedby={`${id}-hint`}
          aria-invalid={complaint !== null || undefined}
          onChange={(event) => {
            setComplaint(null);
            onText(event.target.value);
          }}
          onKeyDown={press}
        />
      </div>
      <div className={styles.date} role="group" aria-labelledby={`${id}-date`}>
        <span id={`${id}-date`} className={compact ? "sr" : styles.label}>
          Date of the report
        </span>
        <span className={styles.selects}>
          <select aria-label="Month of the report" value={month} disabled={!year} onChange={(event) => choose(year!, event.target.value)}>
            {!year && <option value="">Month</option>}
            {MONTHS.map((name, index) => (
              <option key={name} value={String(index + 1).padStart(2, "0")}>
                {compact ? name.slice(0, 3) : name}
              </option>
            ))}
          </select>
          <select aria-label="Year of the report" value={year} onChange={(event) => choose(event.target.value, month!)}>
            <option value="">Not sure</option>
            {Array.from({ length: thisYear - FIRST_YEAR + 1 }, (_, index) => String(thisYear - index)).map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </span>
      </div>
      <button className={styles.ask} type="submit" disabled={busy}>
        <span>{compact ? "Check" : "Check it"}</span>
        <ArrowRight size={18} strokeWidth={1.75} aria-hidden />
      </button>
      <p id={`${id}-hint`} className={styles.hint} data-bad={complaint !== null || undefined} aria-live="polite">
        {hint ?? idle}
      </p>
    </form>
  );
}

function problemWith(query: Query): string | null {
  if (query.kind === "empty") return "Type the change from the report first, such as BRCA1 c.5056C>T";
  if (query.kind === "unclear") return "ReRead can't tell what this is. Try a gene and a change, such as BRCA1 c.5056C>T";
  if (query.kind === "dna" && query.dna.letters.length < SHORTEST_DNA) {
    return `That is too short to place. Paste at least ${SHORTEST_DNA} letters`;
  }
  return null;
}
