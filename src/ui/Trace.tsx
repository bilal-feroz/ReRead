"use client";

/** The agents at work: one lane each, one bar for every real request they make. */

import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";

import { count, number } from "@/genome/say";

import type { AgentState, CallRecord, Reading } from "./fold";
import { ROLE } from "./roles";
import styles from "./trace.module.css";
import type { Origin } from "./useReading";

export interface TraceProps {
  reading: Reading;
  origin: Origin | null;
}

export function Trace({ reading, origin }: TraceProps) {
  const { agents, status, ms } = reading;
  const running = status === "reading";
  const [open, setOpen] = useState(true);
  const now = useClock(running, ms, origin?.kind === "saved" ? 3.2 : 1);
  const calls = agents.flatMap((agent) => agent.calls);
  const sources = new Set(calls.map((call) => call.source));
  const working = agents.filter((agent) => agent.state === "working").length;
  const failed = calls.filter((call) => call.state === "failed").length;
  const scale = Math.max(4000, now);

  return (
    <section className={styles.trace} aria-label="Agents at work">
      <button type="button" className={styles.head} aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className={styles.title}>
          {running
            ? agents.length < 2
              ? "Finding the record"
              : `${number(working)} of ${count(agents.length, "agent")} at work`
            : `${count(agents.length, "agent")}, ${count(calls.length, "request")} to ${count(sources.size, "public source")}`}
        </span>
        <span className={styles.clock}>{(now / 1000).toFixed(1)} s</span>
        <ChevronDown size={16} strokeWidth={1.5} className={styles.chevron} aria-hidden />
      </button>
      {open && (
        <ol className={styles.lanes}>
          {agents.map((agent) => (
            <Lane key={agent.id} agent={agent} now={now} scale={scale} />
          ))}
        </ol>
      )}
      <p className="sr" role="status">
        {running ? "The agents are reading." : `Reading finished. ${failed > 0 ? `${count(failed, "request")} failed.` : ""}`}
      </p>
    </section>
  );
}

function Lane({ agent, now, scale }: { agent: AgentState; now: number; scale: number }) {
  const share = (value: number) => `${(100 * Math.min(1, value / scale)).toFixed(2)}%`;
  const current = agent.calls.findLast((call) => call.state === "open");
  const note = agent.state === "waiting" ? "Waiting" : current ? `${current.source}, ${current.what}` : agent.note;
  return (
    <li className={styles.lane} data-state={agent.state}>
      <span className={styles.role}>{ROLE[agent.id]}</span>
      <span className={styles.track}>
        {agent.from !== null && (
          <i className={styles.span} style={{ left: share(agent.from), width: share((agent.to ?? now) - agent.from) }} />
        )}
        {agent.calls.map((call) => (
          <i
            key={call.call}
            className={styles.call}
            data-state={call.state}
            data-tip={describe(call)}
            style={{ left: share(call.from), width: `max(3px, ${share(call.state === "open" ? now - call.from : call.ms)})` }}
          />
        ))}
      </span>
      <span className={styles.note}>{note}</span>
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
