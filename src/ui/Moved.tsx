"use client";

/**
 * What became of every variant that was uncertain in January 2023, drawn as a
 * thousand marks. A mark keeps its place, so the ones that change stand out.
 */

import { memo, useEffect, useRef, useState } from "react";

import drift from "@/data/drift.json";
import type { Band } from "@/genome/reading";
import { number, oneIn } from "@/genome/say";

import type { Read } from "./App";
import below from "./below.module.css";
import { Chip } from "./marks";
import styles from "./moved.module.css";
import { Pair } from "./Pair";

const MARKS = 1000;
const at = (name: string) => drift.categories.indexOf(name);
const START = drift.totals.then[at("uncertain")]!;
const BECAME = drift.matrix[at("uncertain")]!;
const [HARMFUL, SOFTENED] = [drift.totals.then[at("pathogenic")]!, drift.matrix[at("pathogenic")]![at("uncertain")]!];

interface Fate {
  band: Band;
  label: string;
  variants: number;
  /** Its share of the thousand marks. */
  marks: number;
}

const FATES: readonly Fate[] = shareOut([
  { band: "uncertain", label: "Still uncertain", variants: BECAME[at("uncertain")]! },
  { band: "conflicting", label: "Labs disagree", variants: BECAME[at("conflicting")]! },
  { band: "benign", label: "Harmless", variants: BECAME[at("benign")]! },
  { band: "pathogenic", label: "Harmful", variants: BECAME[at("pathogenic")]! },
  { band: "none", label: "Gone or other", variants: BECAME[at("absent")]! + BECAME[at("other")]! },
]);
const MOVED = START - FATES[0]!.variants - FATES[4]!.variants;

/** Rounds so that the marks add up to exactly a thousand. */
function shareOut(groups: Omit<Fate, "marks">[]): Fate[] {
  const exact = groups.map(({ variants }) => (variants / START) * MARKS);
  const marks = exact.map(Math.floor);
  const order = exact.map((value, index) => ({ index, rest: value % 1 })).sort((a, b) => b.rest - a.rest);
  for (let left = MARKS - marks.reduce((sum, value) => sum + value, 0), i = 0; left > 0; left -= 1, i += 1) marks[order[i]!.index]! += 1;
  return groups.map((group, index) => ({ ...group, marks: marks[index]! }));
}

/** The same scatter on every visit, and on the server. */
const FIELD: readonly { band: Band; wait: number }[] = (() => {
  let state = 20230105;
  const random = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
  const marks = FATES.flatMap((fate) => Array.from({ length: fate.marks }, () => fate.band));
  for (let i = marks.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [marks[i], marks[j]] = [marks[j]!, marks[i]!];
  }
  return marks.map((band) => ({ band, wait: band === "uncertain" ? 0 : Math.round(random() * 1300) }));
})();

const Marks = memo(function Marks() {
  return FIELD.map(({ band, wait }, index) => (
    <i key={index} data-band={band} style={wait ? { transitionDelay: `${wait}ms` } : undefined} />
  ));
});

export function Moved({ onRead }: { onRead: Read }) {
  const [now, setNow] = useState(false);
  const [pointed, setPointed] = useState<Band | null>(null);
  const [pinned, setPinned] = useState<Band | null>(null);
  const field = useRef<HTMLDivElement>(null);

  // Runs forward once, when it is first seen.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const watch = new IntersectionObserver(
      ([entry]) => {
        if (!entry!.isIntersecting) return;
        watch.disconnect();
        timer = setTimeout(() => setNow(true), 700);
      },
      { threshold: 0.4 },
    );
    if (field.current) watch.observe(field.current);
    return () => {
      watch.disconnect();
      clearTimeout(timer);
    };
  }, []);

  return (
    <section id="moved" className={below.section}>
      <div className={styles.moved}>
        <div className={styles.words}>
          <h2 className={below.title}>About {oneIn(MOVED, START)} uncertain results has changed since January 2023</h2>
          <p className={below.text}>
            ClinVar is the public record where labs file what they make of a change in DNA. We matched two complete copies
            of it, one by one. {number(START)} changes were uncertain in January 2023, and each mark stands for{" "}
            {number(Math.round(START / MARKS))} of them.
          </p>
          <Pair
            label="Release shown"
            options={[
              { value: false, name: drift.then.label },
              { value: true, name: drift.now.label },
            ]}
            value={now}
            onChange={setNow}
          />
          <table className={styles.fates}>
            <thead>
              <tr>
                <th scope="col">{drift.now.label}</th>
                <th scope="col">In 1,000</th>
                <th scope="col">Changes</th>
              </tr>
            </thead>
            <tbody>
              {FATES.map((fate) => (
                <tr
                  key={fate.band}
                  data-on={(pointed ?? pinned) === fate.band || undefined}
                  onPointerEnter={() => setPointed(fate.band)}
                  onPointerLeave={() => setPointed(null)}
                >
                  <th scope="row">
                    <button type="button" aria-pressed={pinned === fate.band} onClick={() => setPinned(pinned === fate.band ? null : fate.band)}>
                      <Chip band={fate.band} />
                      {fate.label}
                    </button>
                  </th>
                  <td>{fate.marks}</td>
                  <td>{number(fate.variants)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <figure className={styles.figure}>
          <div
            ref={field}
            role="img"
            aria-label={`A thousand uncertain changes from ${drift.then.label}. By ${drift.now.label}, ${FATES.map((fate) => `${fate.marks} ${fate.label.toLowerCase()}`).join(", ")}.`}
            className={styles.field}
            data-now={now || undefined}
            data-only={pointed ?? pinned ?? undefined}
          >
            <Marks />
          </div>
          <figcaption className={below.text}>
            It runs the other way too. Of {number(HARMFUL)} changes called harmful back then, {number(SOFTENED)} are
            uncertain today. One of them is{" "}
            <button type="button" className={below.link} onClick={() => onRead({ text: "MYBPC3 c.26-2A>G", since: "2022-06" })}>
              MYBPC3 c.26-2A&gt;G
            </button>
            .
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
