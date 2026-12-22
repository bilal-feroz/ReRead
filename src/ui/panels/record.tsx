"use client";

/** Panels about the record itself: its readings, its labs, their words, their rules and their sources. */

import { useState } from "react";
import { ArrowUpRight } from "lucide-react";

import type { Panel } from "@/agents/compose";
import type { LabRow } from "@/agents/labs";
import type { Passage } from "@/agents/redline";
import type { Weight } from "@/agents/rules";
import { shortReading, starsInWords, type Band } from "@/genome/reading";
import { count, duration, number, onDay, shortDay, shortMonth } from "@/genome/say";
import { paperUrl } from "@/sources/links";

import { Caret, Chip } from "../marks";
import styles from "./panels.module.css";

type Of<K extends Panel["kind"]> = Extract<Panel, { kind: K }>;

export function Periods({ panel, today }: { panel: Of<"periods">; today: string }) {
  const { periods, day } = panel;
  return (
    <table className={`${styles.table} ${styles.periods}`}>
      <thead className="sr">
        <tr>
          <th scope="col">Reading</th>
          <th scope="col">In force</th>
          <th scope="col">For</th>
        </tr>
      </thead>
      <tbody>
        {[...periods].reverse().map((period) => {
          const here = day !== null && day >= period.from && (period.to === null || day <= period.to);
          return (
            <tr key={period.from} data-here={here || undefined}>
              <td>
                <span className={styles.reading}>
                  <Chip band={period.band} />
                  <span>{shortReading(period.description)}</span>
                </span>
              </td>
              <td className={`${styles.quiet} ${styles.whole}`}>
                {shortDay(period.from)} to {period.to ? shortDay(period.to) : "today"}
              </td>
              <td className={styles.quiet}>{here && period.to !== null ? <span className={styles.flag}>Your report</span> : duration(period.from, period.to ?? today)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

const FIRST_ROWS = 5;
const MOVE: Readonly<Record<LabRow["move"], string>> = {
  joined: "New",
  left: "Withdrew",
  moved: "Changed",
  reviewed: "Looked again",
  stayed: "",
};

/** Every filing as one chip, then and now, and the labs by name below. */
export function Labs({ panel }: { panel: Of<"labs"> }) {
  const { rows, before, after, day } = panel;
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, FIRST_ROWS);
  const then = rows.flatMap((row) => row.before ?? []);
  const now = rows.flatMap((row) => row.after ?? []);
  return (
    <figure className={styles.panel}>
      {before && <Filings title={`On ${onDay(day < before.updated ? before.updated : day)}`} items={then} />}
      <Filings title="Today" items={now} />
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Lab</th>
            {before && (
              <th scope="col" className={styles.then}>
                Then
              </th>
            )}
            <th scope="col">Now</th>
            <th scope="col">
              <span className="sr">What it did</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {shown.map((row) => (
            <tr key={row.id}>
              <th scope="row">
                {row.lab}
                {(row.after ?? row.before)?.evaluated && (
                  <span className={styles.quiet}> {shortMonth((row.after ?? row.before)!.evaluated!)}</span>
                )}
              </th>
              {before && <td className={styles.then}>{row.before && row.before.band !== "none" ? <Chip band={row.before.band} label /> : <span className={styles.quiet}>–</span>}</td>}
              <td>
                {row.after && row.after.band !== "none" ? (
                  <span className={styles.reading}>
                    <Chip band={row.after.band} />
                    <span>{shortReading(row.after.description)}</span>
                  </span>
                ) : (
                  <span className={styles.quiet}>–</span>
                )}
              </td>
              <td className={styles.quiet}>{MOVE[row.move]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > FIRST_ROWS && (
        <button type="button" className={styles.more} onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all ${number(rows.length)}`}
        </button>
      )}
      <figcaption className={styles.key}>
        ClinVar gives the record {count(after.stars, "star")} out of 4: {starsInWords(after.stars)}
      </figcaption>
    </figure>
  );
}

const BAND_ORDER: readonly Band[] = ["pathogenic", "conflicting", "uncertain", "benign", "other"];

function Filings({ title, items }: { title: string; items: readonly { id: string; lab: string; band: Band; description: string; stars: number }[] }) {
  const sorted = [...items].sort((a, b) => BAND_ORDER.indexOf(a.band) - BAND_ORDER.indexOf(b.band) || b.stars - a.stars);
  return (
    <div className={styles.filings}>
      <span className={styles.quiet}>{title}</span>
      <span className={styles.chips}>
        {sorted.map((item) => (
          <span key={item.id} className={styles.filing} data-tip={`${item.lab}\n${shortReading(item.description)}`}>
            <Chip band={item.band} size={items.length > 60 ? 10 : 14} />
          </span>
        ))}
        {items.length === 0 && <span className={styles.quiet}>No filings</span>}
      </span>
      <span className={styles.total}>{number(items.length)}</span>
    </div>
  );
}

/** The lab's own explanation, marked up the way an editor would. */
export function Redline({ panel }: { panel: Of<"redline"> }) {
  const { row, passages, revised } = panel.explanation;
  const [all, setAll] = useState(false);
  const long = passages.map(lengthOf).reduce((sum, length) => sum + length, 0) > 560;
  const when = row.after?.evaluated;
  return (
    <figure className={styles.panel}>
      <figcaption className={styles.caption}>
        {revised ? `What ${row.lab} changed in its own explanation` : `What ${row.lab} wrote when it joined`}
        {when && <span className={styles.quiet}>, {onDay(when)}</span>}
      </figcaption>
      <blockquote className={styles.prose} data-clipped={(long && !all) || undefined}>
        {passages.map((passage, index) => (
          <Sentence key={index} passage={passage} revised={revised} all={all} />
        ))}
      </blockquote>
      {long && (
        <button type="button" className={styles.more} onClick={() => setAll(!all)}>
          {all ? "Show less" : "Show the whole note"}
        </button>
      )}
    </figure>
  );
}

function lengthOf(passage: Passage): number {
  return passage.kind === "edited" ? passage.runs.reduce((sum, run) => sum + run.text.length, 0) : passage.text.length;
}

function Sentence({ passage, revised, all }: { passage: Passage; revised: boolean; all: boolean }) {
  if (!revised) return <>{"text" in passage ? passage.text : ""} </>;
  switch (passage.kind) {
    case "same":
      // What stayed is only there for context; two or three words of it are enough until asked for more.
      return <span className={styles.kept}>{all || passage.text.length < 90 ? passage.text : `${passage.text.slice(0, 64).replace(/\s\S*$/, "")} …`} </span>;
    case "cut":
      return <del>{passage.text} </del>;
    case "added":
      return <ins>{passage.text} </ins>;
    case "edited":
      return (
        <span>
          {passage.runs.map((run, index) =>
            run.mark === "cut" ? <del key={index}>{run.text}</del> : run.mark === "add" ? <ins key={index}>{run.text}</ins> : run.text,
          )}{" "}
        </span>
      );
  }
}

/** Claude's account of why the reading moved, each point tied to a lab's own words. */
export function Quotes({ panel }: { panel: Of<"quotes"> }) {
  return (
    <figure className={styles.panel}>
      <ol className={styles.quotes}>
        {panel.items.map((item, index) => (
          <li key={index}>
            <p>{item.text}</p>
            <blockquote>“{item.quote}”</blockquote>
            <cite>{item.lab}</cite>
          </li>
        ))}
      </ol>
      <figcaption className={styles.key}>
        Written by Claude ({panel.model}) from the labs&apos; notes. Each quote was checked word for word against its note
      </figcaption>
    </figure>
  );
}

const TICKS: Readonly<Record<Weight, number>> = { supporting: 1, moderate: 2, strong: 3, "very strong": 4, "stand-alone": 4 };

/** The rules an expert panel says the change meets, with how much each one weighs. */
export function Rules({ panel }: { panel: Of<"rules"> }) {
  const { review, rules } = panel;
  return (
    <figure className={styles.panel}>
      <figcaption className={styles.caption}>
        Rules met, according to the {review.panel.replace(/^the /i, "")}
        {review.published && <span className={styles.quiet}>, {onDay(review.published)}</span>}
      </figcaption>
      <ul className={styles.rules}>
        {rules.map((rule) => (
          <li key={rule.code}>
            <span className={styles.weight} data-side={rule.side} data-tip={`${rule.code}\n${rule.weight} evidence ${rule.side === "harm" ? "for harm" : "against harm"}`}>
              {[1, 2, 3, 4].map((tick) => (
                <i key={tick} data-on={tick <= TICKS[rule.weight] || undefined} />
              ))}
            </span>
            <span>{rule.text}</span>
            <span className={styles.quiet}>
              {rule.weight}
              <span className={`mono ${styles.code}`}>{rule.code}</span>
            </span>
          </li>
        ))}
      </ul>
      <a className={styles.link} href={review.url} target="_blank" rel="noreferrer">
        Open the panel&apos;s review
        <ArrowUpRight size={16} strokeWidth={1.5} aria-hidden />
      </a>
    </figure>
  );
}

const FIRST_PAPERS = 4;

export function Papers({ panel }: { panel: Of<"papers"> }) {
  const [all, setAll] = useState(false);
  const { items } = panel;
  return (
    <figure className={styles.panel}>
      <ul className={styles.papers}>
        {(all ? items : items.slice(0, FIRST_PAPERS)).map((paper) => (
          <li key={paper.id}>
            <a href={paperUrl(paper.id)} target="_blank" rel="noreferrer">
              {paper.title}
            </a>
            <p className={styles.quiet}>
              {paper.fresh && (
                <span className={styles.fresh}>
                  <Caret size={10} />
                  {panel.dated ? "New since your report" : "New since then"}
                </span>
              )}
              {[paper.authors, paper.journal, paper.year].filter(Boolean).join(", ")}
              {paper.labs > 1 && `, cited by ${count(paper.labs, "lab")}`}
            </p>
          </li>
        ))}
      </ul>
      {items.length > FIRST_PAPERS && (
        <button type="button" className={styles.more} onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all ${number(items.length)}`}
        </button>
      )}
    </figure>
  );
}
