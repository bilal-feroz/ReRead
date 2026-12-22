"use client";

/**
 * The proof sheet beside the molecule. Nothing on it is laid out in advance:
 * each agent gets a section when it sets off, and fills it with the panels its
 * findings call for.
 */

import { useCallback, useState } from "react";
import { ArrowRight, Check, Download, Link2, RotateCcw } from "lucide-react";

import { letterFor, type Card, type Composition } from "@/agents/compose";
import type { Choice, MainName } from "@/agents/facts";
import { FEATURED } from "@/data/featured";
import { shortReading } from "@/genome/reading";
import { count, onDay } from "@/genome/say";
import { recordUrl } from "@/sources/links";

import type { AgentState, Reading } from "./fold";
import { Letter } from "./Letter";
import { Chip } from "./marks";
import { PanelView } from "./panels";
import { ROLE } from "./roles";
import styles from "./sheet.module.css";
import { Trace } from "./Trace";
import type { Origin } from "./useReading";

export interface SheetProps {
  reading: Reading;
  composition: Composition;
  origin: Origin | null;
  /** The day of the report, or null if it is not known. */
  day: string | null;
  today: string;
  /** Asks again, the same way. */
  onAgain: () => void;
  /** Asks the databases now instead of showing the saved copy. */
  onLive: () => void;
  onPick: (text: string) => void;
  onBack: (() => void) | null;
}

export function Sheet({ reading, composition, origin, day, today, onAgain, onLive, onPick, onBack }: SheetProps) {
  const { agents, choices, stop, status, facts } = reading;
  const [printing, setPrinting] = useState(false);
  const print = useCallback(() => setPrinting(true), []);
  const printed = useCallback(() => setPrinting(false), []);
  const { verdict } = composition;
  const asks = composition.cards.write?.panels[0];
  const questions = asks?.kind === "questions" ? asks.items : [];

  return (
    <aside className={styles.sheet} aria-label="What the agents found">
      {onBack && (
        <p className={styles.provenance}>
          <span>One of the differences in your DNA</span>
          <button type="button" onClick={onBack}>
            Back to all of them
          </button>
        </p>
      )}
      {agents.length > 0 && <Trace reading={reading} origin={origin} />}
      {origin && !stop && <Provenance origin={origin} status={status} onLive={onLive} onAgain={onAgain} />}
      {choices && <Choices {...choices} onPick={onPick} />}
      {stop && <Stopped reading={reading} onAgain={onAgain} onPick={onPick} />}
      {!choices &&
        !stop &&
        agents.map((agent) => (
          <Section
            key={agent.id}
            agent={agent}
            card={composition.cards[agent.id] ?? null}
            today={today}
            onAgain={onAgain}
            onPick={onPick}
            onPrint={print}
          />
        ))}
      {status === "done" && <Ending reading={reading} />}
      {printing && verdict && <Letter lines={letterFor(facts, verdict, questions, day, today)} onDone={printed} />}
    </aside>
  );
}

/* -- One agent's section ----------------------------------------------------- */

function Section({
  agent,
  card,
  today,
  onAgain,
  onPick,
  onPrint,
}: {
  agent: AgentState;
  card: Card | null;
  today: string;
  onAgain: () => void;
  onPick: (text: string) => void;
  onPrint: () => void;
}) {
  const { id, name, task, state } = agent;
  const ready = card !== null && state !== "waiting" && (state !== "working" || !WAITS.has(id));
  const call = agent.calls.findLast((item) => item.state === "open");
  return (
    <section className={styles.section} data-card={id} data-state={ready ? "ready" : state} aria-busy={state === "working" || undefined}>
      <header className={styles.head}>
        <h2>{ready ? card.title : name}</h2>
        <span>{ROLE[id]}</span>
      </header>
      {ready ? (
        <div className={styles.body}>
          <p className={styles.lede}>{card.lede}</p>
          {card.panels.map((panel, index) => (
            <PanelView key={`${panel.kind}${index}`} panel={panel} today={today} onPick={onPick} onPrint={onPrint} />
          ))}
          {state === "working" && call && <p className={styles.pending}>{`Still asking ${call.source} for ${call.what}`}</p>}
        </div>
      ) : state === "failed" ? (
        <div className={styles.failed}>
          <p>{agent.note}. The rest of the reading does not depend on it.</p>
          <button type="button" className={styles.again} onClick={onAgain}>
            <RotateCcw size={16} strokeWidth={1.5} aria-hidden />
            Try again
          </button>
        </div>
      ) : (
        <p className={styles.pending}>{state === "waiting" ? task : call ? `Asking ${call.source} for ${call.what}` : agent.note}</p>
      )}
    </section>
  );
}

/** Agents whose card would say something wrong while they are still at work. */
const WAITS = new Set(["reasons", "papers", "check", "write"]);

/* -- Where this reading comes from ------------------------------------------- */

function Provenance({
  origin,
  status,
  onLive,
  onAgain,
}: {
  origin: Origin;
  status: Reading["status"];
  onLive: () => void;
  onAgain: () => void;
}) {
  const saved = origin.kind === "saved";
  return (
    <p className={styles.provenance}>
      <span>
        {saved
          ? `A reading made on ${onDay(origin.on)}, played back`
          : `Read live at ${origin.at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`}
      </span>
      {status !== "reading" && (
        <button type="button" onClick={saved ? onLive : onAgain}>
          {saved ? "Read it live" : "Read again"}
        </button>
      )}
    </p>
  );
}

/* -- More than one match ------------------------------------------------------ */

function Choices({
  asked,
  items,
  main,
  onPick,
}: {
  asked: string;
  items: readonly Choice[];
  main?: MainName;
  onPick: (text: string) => void;
}) {
  const option = (key: string, band: Choice["band"], name: string, about: string, pick: string) => (
    <li key={key}>
      <button type="button" onClick={() => onPick(pick)}>
        <Chip band={band} />
        <span className={styles.choice}>
          <span className="mono">{name}</span>
          <span>{about}</span>
        </span>
        <ArrowRight size={16} strokeWidth={1.5} aria-hidden />
      </button>
    </li>
  );
  return (
    <section className={styles.section}>
      <header className={styles.head}>
        <h2>{count(items.length + (main ? 1 : 0), "change")} fit that name</h2>
      </header>
      <div className={styles.body}>
        <p className={styles.lede}>
          {main
            ? `Nobody has filed ${main.change} on ${main.transcript}, the main transcript of ${main.gene}. Counted along other transcripts, the same name means ${items.length === 1 ? "another change" : "other changes"}. Pick the transcript printed on the report.`
            : `ClinVar has more than one record for ${asked}. Pick the one printed on the report.`}
        </p>
        <ul className={styles.choices}>
          {/* A change known only by what it does to the protein cannot be read from the letters. */}
          {main?.change.startsWith("c.") &&
            option("main", "none", main.transcript, "The main transcript, not filed in ClinVar", `${main.transcript}(${main.gene}):${main.change}`)}
          {items.map(({ id, gene, coding, name, protein, description, band, along }) => {
            const record = [gene, coding ?? name].filter(Boolean).join(" ");
            const about = [protein, shortReading(description)].filter(Boolean).join(", ");
            const pick = `VCV${id.padStart(9, "0")}`;
            return along ? option(id, band, transcripts(along), `Filed as ${record}, ${about}`, pick) : option(id, band, record, about, pick);
          })}
        </ul>
      </div>
    </section>
  );
}

/** "NM_001408461.1 and 3 others" */
function transcripts(along: readonly string[]): string {
  const [first = "", ...rest] = [...along].sort((a, b) => Number(/^N[MP]_/.test(b)) - Number(/^N[MP]_/.test(a)));
  return rest.length === 0 ? first : `${first} and ${count(rest.length, "other")}`;
}

/* -- No reading --------------------------------------------------------------- */

function Stopped({ reading, onAgain, onPick }: { reading: Reading; onAgain: () => void; onPick: (text: string) => void }) {
  const missing = reading.stop!.reason === "not-found";
  return (
    <section className={styles.section}>
      <header className={styles.head}>
        <h2>{missing ? "Check the name" : "The reading stopped"}</h2>
      </header>
      <div className={styles.body}>
        <p className={styles.lede}>{reading.stop!.message}</p>
        {!missing && (
          <button type="button" className={styles.again} onClick={onAgain}>
            <RotateCcw size={16} strokeWidth={1.5} aria-hidden />
            Try again
          </button>
        )}
        <div className={styles.examples}>
          <p>These always work</p>
          <ul>
            {FEATURED.slice(0, 3).map((item) => (
              <li key={item.id}>
                <button type="button" onClick={() => onPick(item.query)}>
                  {item.query}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

/* -- The end of the sheet ------------------------------------------------------ */

function Ending({ reading }: { reading: Reading }) {
  const [copied, setCopied] = useState(false);
  const { facts } = reading;
  const id = facts.subject?.id;
  const copy = () => {
    navigator.clipboard.writeText(window.location.href).then(
      () => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      },
      () => undefined,
    );
  };
  const save = () => {
    const file = new Blob([JSON.stringify({ made: new Date().toISOString(), facts }, null, 2)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = `reread-${facts.subject?.accession ?? "reading"}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
  };
  return (
    <footer className={styles.ending}>
      <div className={styles.actions}>
        <button type="button" onClick={copy}>
          {copied ? <Check size={16} strokeWidth={1.5} aria-hidden /> : <Link2 size={16} strokeWidth={1.5} aria-hidden />}
          {copied ? "Copied" : "Copy link"}
        </button>
        <button type="button" onClick={save}>
          <Download size={16} strokeWidth={1.5} aria-hidden />
          Save the evidence
        </button>
        {id && (
          <a href={recordUrl(id)} target="_blank" rel="noreferrer">
            Open in ClinVar
          </a>
        )}
      </div>
      <p>
        ReRead compares what public databases say. It does not diagnose, and it can be wrong. Decisions about care belong
        with a clinician who has seen the report.
      </p>
    </footer>
  );
}

