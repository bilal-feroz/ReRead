"use client";

/** Every gene with its uncertain variants of January 2023, and what became of them. */

import { useEffect, useMemo, useRef, useState } from "react";
import { RotateCcw, Search } from "lucide-react";

import drift from "@/data/drift.json";
import { knownFor } from "@/data/genes-in-words";
import { readName } from "@/genome/name";
import type { Band } from "@/genome/reading";
import { count, list, number, shortMonth } from "@/genome/say";

import type { Read } from "./App";
import below from "./below.module.css";
import styles from "./genes.module.css";
import { Chip } from "./marks";

interface Gene {
  gene: string;
  then: number;
  /** What its uncertain variants are called now, in the order they are drawn. */
  fates: { band: Band; label: string; variants: number }[];
}

interface Mover {
  id: number;
  gene: string;
  name: string;
  harmful: boolean;
  stars: number;
  evaluated: string | null;
}

interface Study {
  genes: Gene[];
  movers: Map<string, Mover[]>;
}

const SORTS: readonly { band: Band | "then"; name: string }[] = [
  { band: "then", name: "Uncertain in 2023" },
  { band: "pathogenic", name: "Now harmful" },
  { band: "benign", name: "Now harmless" },
  { band: "conflicting", name: "Labs disagree" },
];
const FIRST = "BRCA1";
const ROWS = 12;
const MOVERS = 6;

let study: Promise<Study> | null = null;

function loadStudy(): Promise<Study> {
  study ??= Promise.all(
    ["drift-genes", "movers"].map(async (name) => {
      const response = await fetch(`/data/${name}.json`);
      if (!response.ok) throw new Error(`${name} answered ${response.status}`);
      return response.json();
    }),
  ).then(([genes, movers]) => read(genes, movers));
  study.catch(() => (study = null));
  return study;
}

function read(
  table: { rows: [string, number, number, number, number, number][] },
  crossed: { rows: [number, string, string, 1 | -1, number, string | null][] },
): Study {
  const genes = table.rows.map(([gene, then, pathogenic, benign, conflicting, uncertain]) => ({
    gene,
    then,
    fates: [
      { band: "pathogenic" as Band, label: "Harmful", variants: pathogenic },
      { band: "conflicting" as Band, label: "Labs disagree", variants: conflicting },
      { band: "uncertain" as Band, label: "Still uncertain", variants: uncertain },
      { band: "benign" as Band, label: "Harmless", variants: benign },
      { band: "none" as Band, label: "Gone or other", variants: then - pathogenic - benign - conflicting - uncertain },
    ],
  }));
  const movers = new Map<string, Mover[]>();
  for (const [id, gene, name, direction, stars, evaluated] of crossed.rows) {
    const known = movers.get(gene) ?? [];
    known.push({ id, gene, name, harmful: direction === 1, stars, evaluated });
    movers.set(gene, known);
  }
  return { genes, movers };
}

const amount = (gene: Gene, band: Band) => gene.fates.find((fate) => fate.band === band)!.variants;

export function Genes({ asked, onRead }: { asked: string | null; onRead: Read }) {
  const section = useRef<HTMLElement>(null);
  const [state, setState] = useState<Study | "waiting" | "failed">("waiting");
  const [near, setNear] = useState(false);
  const [text, setText] = useState("");
  const [sort, setSort] = useState<Band | "then">("then");
  const [shown, setShown] = useState(ROWS);
  const [picked, setPicked] = useState<{ for: string | null; gene: string } | null>(null);

  useEffect(() => {
    const watch = new IntersectionObserver(([entry]) => entry!.isIntersecting && setNear(true), { rootMargin: "900px" });
    if (section.current) watch.observe(section.current);
    return () => watch.disconnect();
  }, []);
  useEffect(() => {
    if (!near || state !== "waiting") return;
    let current = true;
    loadStudy().then(
      (value) => current && setState(value),
      () => current && setState("failed"),
    );
    return () => {
      current = false;
    };
  }, [near, state]);
  // A gene typed into the lookup brings the page here.
  useEffect(() => {
    if (asked) section.current?.scrollIntoView();
  }, [asked]);

  const ready = typeof state === "string" ? null : state;
  const wanted = (picked && picked.for === asked ? picked.gene : asked) ?? FIRST;
  const chosen = ready?.genes.find((item) => item.gene.toUpperCase() === wanted.toUpperCase()) ?? null;
  const found = useMemo(() => {
    if (!ready) return [];
    const start = text.trim().toUpperCase();
    const kept = ready.genes.filter((item) => item.gene.toUpperCase().startsWith(start));
    return sort === "then" ? kept : [...kept].sort((a, b) => amount(b, sort) - amount(a, sort));
  }, [ready, text, sort]);

  return (
    <section ref={section} id="genes" className={below.section}>
      <header className={styles.head}>
        <h2 className={below.title}>Look up a gene</h2>
        <p className={below.text}>
          What the uncertain changes of {drift.then.label} are called now, gene by gene. Pick a gene to see the ones that
          went from uncertain to harmful, or back.
        </p>
      </header>
      {state === "failed" ? (
        <div className={styles.failed}>
          <p className={below.text}>The gene table did not load.</p>
          <button type="button" className={styles.again} onClick={() => setState("waiting")}>
            <RotateCcw size={16} strokeWidth={1.5} aria-hidden />
            Try again
          </button>
        </div>
      ) : (
        <div className={styles.explorer} aria-busy={!ready}>
          <div className={styles.index}>
            <div className={styles.tools}>
              <label className={styles.search}>
                <Search size={16} strokeWidth={1.5} aria-hidden />
                <span className="sr">Find a gene</span>
                <input
                  type="search"
                  value={text}
                  placeholder="Find a gene"
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(event) => {
                    setText(event.target.value);
                    setShown(ROWS);
                  }}
                />
              </label>
              <label className={styles.sort}>
                <span className="sr">Sort by</span>
                <select value={sort} onChange={(event) => setSort(event.target.value as Band | "then")}>
                  {SORTS.map((item) => (
                    <option key={item.band} value={item.band}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <ul className={styles.genes}>
              {found.slice(0, shown).map((item) => (
                <li key={item.gene}>
                  <button type="button" aria-pressed={item === chosen} onClick={() => setPicked({ for: asked, gene: item.gene })}>
                    <span className={styles.symbol}>{item.gene}</span>
                    <Bar gene={item} />
                    <span className={styles.amount}>{number(sort === "then" ? item.then : amount(item, sort))}</span>
                  </button>
                </li>
              ))}
            </ul>
            {ready && found.length === 0 && (
              <p className={styles.none}>No gene starts with {text.trim()}. Only genes with 25 or more uncertain changes are listed</p>
            )}
            {found.length > shown && (
              <button type="button" className={styles.more} onClick={() => setShown(shown + ROWS)}>
                Show more of {number(found.length)} genes
              </button>
            )}
          </div>
          <div className={styles.detail}>
            {chosen ? (
              <Detail key={chosen.gene} gene={chosen} movers={ready!.movers.get(chosen.gene) ?? []} onRead={onRead} />
            ) : (
              ready && (
                <>
                  <h3 className={styles.name}>{wanted.toUpperCase()}</h3>
                  <p className={below.text}>
                    Fewer than 25 changes in this gene were uncertain in {drift.then.label}, too few to count. A single
                    change can still be looked up by its name.
                  </p>
                </>
              )
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function Bar({ gene, tall }: { gene: Gene; tall?: boolean }) {
  return (
    <span className={styles.bar} data-tall={tall || undefined} aria-hidden>
      {gene.fates
        .filter((fate) => fate.variants > 0)
        .map((fate) => (
          <i
            key={fate.band}
            data-fate={fate.band}
            style={{ flexGrow: fate.variants }}
            data-tip={tall ? `${fate.label}\n${number(fate.variants)} of ${number(gene.then)}` : undefined}
          />
        ))}
    </span>
  );
}

function Detail({ gene, movers, onRead }: { gene: Gene; movers: Mover[]; onRead: Read }) {
  const [all, setAll] = useState(false);
  const up = movers.filter((mover) => mover.harmful).length;
  const down = movers.length - up;
  return (
    <>
      <h3 className={styles.name}>{gene.gene}</h3>
      {knownFor(gene.gene) && <p className={below.text}>Linked to {knownFor(gene.gene)}</p>}
      <p className={below.text}>{inWords(gene)}</p>
      <Bar gene={gene} tall />
      <ul className={styles.legend}>
        {gene.fates
          .filter((fate) => fate.variants > 0)
          .map((fate) => (
            <li key={fate.band}>
              <Chip band={fate.band} size={11} />
              {fate.label} <span>{number(fate.variants)}</span>
            </li>
          ))}
      </ul>
      <h4 className={styles.crossed}>
        {movers.length === 0
          ? "None went from uncertain to harmful, or back"
          : list(
              [
                up > 0 ? `${number(up)} went from uncertain to harmful` : "",
                down > 0 ? `${number(down)} went from harmful to uncertain` : "",
              ].filter(Boolean),
            )}
      </h4>
      <ul className={styles.movers}>
        {(all ? movers : movers.slice(0, MOVERS)).map((mover) => {
          const { coding, protein } = readName(mover.name);
          return (
            <li key={mover.id}>
              <button type="button" onClick={() => onRead({ text: `VCV${String(mover.id).padStart(9, "0")}`, since: "2023-01" })}>
                <span className={styles.pair}>
                  <Chip band={mover.harmful ? "uncertain" : "pathogenic"} />
                  <Chip band={mover.harmful ? "pathogenic" : "uncertain"} />
                  <span className="sr">{mover.harmful ? "Uncertain, now harmful" : "Harmful, now uncertain"}</span>
                </span>
                <span className={`mono ${styles.change}`}>
                  {coding ?? mover.name}
                  {protein && <span>{protein}</span>}
                </span>
                <span className={styles.review}>{count(mover.stars, "star")}</span>
                <span className={styles.when}>{mover.evaluated ? shortMonth(`${mover.evaluated}-01`) : ""}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {movers.length > MOVERS && (
        <button type="button" className={styles.more} onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all ${number(movers.length)}`}
        </button>
      )}
    </>
  );
}

function inWords(gene: Gene): string {
  const [pathogenic, conflicting, uncertain, benign] = (["pathogenic", "conflicting", "uncertain", "benign"] as const).map((band) => amount(gene, band)) as [
    number,
    number,
    number,
    number,
  ];
  const moved = [
    conflicting > 0 ? `labs disagree on ${number(conflicting)}` : "",
    benign > 0 ? `${number(benign)} ${benign === 1 ? "is" : "are"} harmless` : "",
    pathogenic > 0 ? `${number(pathogenic)} ${pathogenic === 1 ? "is" : "are"} harmful` : "",
  ].filter(Boolean);
  return `${count(gene.then, "change")} ${gene.then === 1 ? "was" : "were"} uncertain in ${drift.then.label}. ${number(uncertain)} still ${
    uncertain === 1 ? "is" : "are"
  }${moved.length > 0 ? `, ${list(moved)}` : ""}.`;
}
