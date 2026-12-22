"use client";

/**
 * The agents at work. Each has a question, a lane with one bar for every real
 * request it makes, and, once it is done, an answer in a few words. Opening a
 * row shows the panels its findings called for; nothing in them is laid out in
 * advance.
 */

import { useEffect, useId, useState } from "react";
import { ChevronDown, RotateCcw } from "lucide-react";

import type { Card, Composition } from "@/agents/compose";
import { QUESTION, type AgentId } from "@/agents/facts";
import { count, number, onDay } from "@/genome/say";

import styles from "./agents.module.css";
import type { AgentState, CallRecord, Reading } from "./fold";
import { PanelView } from "./panels";
import { ROLE } from "./roles";
import type { Origin } from "./useReading";

export interface AgentsProps {
  reading: Reading;
  cards: Composition["cards"];
  origin: Origin | null;
  today: string;
  /** The rows that are open. */
  opened: readonly AgentId[];
  onToggle: (id: AgentId) => void;
  onAgain: () => void;
  /** Asks the databases now instead of showing the saved copy. */
  onLive: () => void;
  onPick: (text: string) => void;
  onPrint: () => void;
}

/** Agents whose card would say something wrong while they are still at work. */
const WAITS: ReadonlySet<AgentId> = new Set<AgentId>(["reasons", "papers", "check", "write"]);

export function Agents({ reading, cards, origin, today, opened, onToggle, onAgain, onLive, onPick, onPrint }: AgentsProps) {
  const { agents, status, ms } = reading;
  const running = status === "reading";
  const saved = origin?.kind === "saved";
  const now = useClock(running, ms, saved ? 3.2 : 1);
  const calls = agents.flatMap((agent) => agent.calls);
  const sources = new Set(calls.map((call) => call.source));
  const working = agents.filter((agent) => agent.state === "working").length;
  const failed = calls.filter((call) => call.state === "failed").length;
  const scale = Math.max(4000, now);

  return (
    <section className={styles.agents} aria-label="The agents and their answers">
      <header className={styles.head}>
        <h2>
          {running
            ? agents.length < 2
              ? "Finding the record"
              : `${number(working)} of ${count(agents.length, "agent")} at work`
            : `${count(agents.length, "agent")} checked ${count(sources.size, "public source")}`}
        </h2>
        <span className={styles.clock}>{(now / 1000).toFixed(1)} s</span>
      </header>
      {origin && (
        <p className={styles.origin}>
          {saved
            ? `A saved reading from ${onDay(origin.on)}, played back. `
            : `Read live at ${origin.at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}. `}
          {!running && (
            <button type="button" onClick={saved ? onLive : onAgain}>
              {saved ? "Read it live" : "Read again"}
            </button>
          )}
        </p>
      )}
      <ol className={styles.rows}>
        {agents.map((agent) => (
          <Row
            key={agent.id}
            agent={agent}
            card={cards[agent.id] ?? null}
            now={now}
            scale={scale}
            open={opened.includes(agent.id)}
            today={today}
            onToggle={onToggle}
            onAgain={onAgain}
            onPick={onPick}
            onPrint={onPrint}
          />
        ))}
      </ol>
      <p className="sr" role="status">
        {running ? "The agents are reading." : `Reading finished. ${failed > 0 ? `${count(failed, "request")} failed.` : ""}`}
      </p>
    </section>
  );
}

interface RowProps extends Pick<AgentsProps, "today" | "onToggle" | "onAgain" | "onPick" | "onPrint"> {
  agent: AgentState;
  card: Card | null;
  now: number;
  scale: number;
  open: boolean;
}

function Row({ agent, card, now, scale, open, today, onToggle, onAgain, onPick, onPrint }: RowProps) {
  const id = useId();
  const { state } = agent;
  const ready = card !== null && state !== "waiting" && (state !== "working" || !WAITS.has(agent.id));
  const call = agent.calls.findLast((item) => item.state === "open");
  const asking = call ? `Asking ${call.source} for ${call.what}` : null;
  const share = (value: number) => `${(100 * Math.min(1, value / scale)).toFixed(2)}%`;
  return (
    <li className={styles.row} data-state={state} data-open={open || undefined} aria-busy={state === "working" || undefined}>
      <h3>
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => onToggle(agent.id)}>
          <span className={styles.words}>
            <span className={styles.question}>{QUESTION[agent.id]}</span>
            <span className={styles.brief}>
              {ready ? card.brief : state === "waiting" ? agent.task : state === "failed" ? "No answer this time" : (asking ?? agent.note)}
            </span>
          </span>
          <span className={styles.work}>
            <span className={styles.role}>{ROLE[agent.id]}</span>
            <span className={styles.lane}>
              {agent.from !== null && (
                <i className={styles.span} style={{ left: share(agent.from), width: share((agent.to ?? now) - agent.from) }} />
              )}
              {agent.calls.map((item) => (
                <i
                  key={item.call}
                  className={styles.call}
                  data-state={item.state}
                  data-tip={describe(item)}
                  style={{ left: share(item.from), width: `max(2px, ${share(item.state === "open" ? now - item.from : item.ms)})` }}
                />
              ))}
            </span>
          </span>
          <ChevronDown size={18} strokeWidth={1.5} className={styles.chevron} aria-hidden />
        </button>
      </h3>
      <div id={id} hidden={!open}>
        {open && (
          <div className={styles.body}>
            {ready ? (
              <>
                <p className={styles.lede}>{card.lede}</p>
                {card.panels.map((panel, index) => (
                  <PanelView key={`${panel.kind}${index}`} panel={panel} today={today} onPick={onPick} onPrint={onPrint} />
                ))}
                {state === "working" && asking && <p className={styles.pending}>{asking}</p>}
              </>
            ) : state === "failed" ? (
              <>
                <p className={styles.lede}>{agent.note}. The rest of the reading does not depend on it.</p>
                <button type="button" className={styles.again} onClick={onAgain}>
                  <RotateCcw size={16} strokeWidth={1.5} aria-hidden />
                  Try again
                </button>
              </>
            ) : (
              <p className={styles.pending}>Still at work</p>
            )}
          </div>
        )}
      </div>
    </li>
  );
}

function describe(call: CallRecord): string {
  const time = call.state === "open" ? "still waiting" : call.state === "failed" ? `gave up after ${seconds(call.ms)}` : seconds(call.ms);
  return `${call.source}\n${call.what}\n${time}`;
}

function seconds(ms: number): string {
  return ms < 1000 ? `${number(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}

/** Time since the start, moving on between events so that open requests are seen to take their time. */
function useClock(running: boolean, ms: number, speed: number): number {
  const [clock, setClock] = useState({ base: ms, now: ms });
  if (clock.base !== ms) setClock({ base: ms, now: Math.max(ms, running ? clock.now : 0) });
  useEffect(() => {
    if (!running) return;
    const started = performance.now();
    const timer = setInterval(() => {
      const passed = (performance.now() - started) * speed;
      setClock((state) => ({ base: state.base, now: Math.max(state.now, ms + passed) }));
    }, 90);
    return () => clearInterval(timer);
  }, [running, ms, speed]);
  return running ? clock.now : ms;
}
