/** What one agent found, in full: its account and the panels its findings called for. Nothing in it is laid out in advance. */

import type { Ref } from "react";
import { ChevronLeft, ChevronRight, RotateCcw, X } from "lucide-react";

import type { Card } from "@/agents/compose";
import { QUESTION, type AgentId } from "@/agents/facts";

import styles from "./evidence.module.css";
import type { AgentState } from "./fold";
import { PanelView } from "./panels";
import { ROLE } from "./roles";

export interface EvidenceProps {
  ref: Ref<HTMLElement>;
  id: string;
  agent: AgentState;
  card: Card | null;
  today: string;
  /** To the next agent, or back to the one before. */
  onStep: (by: 1 | -1) => void;
  onClose: () => void;
  onAgain: () => void;
  onPick: (text: string) => void;
  onPrint: () => void;
}

/** Agents whose card would say something wrong while they are still at work. */
const WAITS: ReadonlySet<AgentId> = new Set<AgentId>(["reasons", "papers", "check", "write"]);

export function Evidence({ ref, id, agent, card, today, onStep, onClose, onAgain, onPick, onPrint }: EvidenceProps) {
  const { state } = agent;
  const ready = card !== null && state !== "waiting" && (state !== "working" || !WAITS.has(agent.id));
  const call = agent.calls.findLast((item) => item.state === "open");
  const asking = call ? `Asking ${call.source} for ${call.what}` : null;
  return (
    <section ref={ref} id={id} className={styles.evidence} aria-label={QUESTION[agent.id]} tabIndex={-1}>
      <header className={styles.head}>
        <div>
          <p className={styles.role}>{ROLE[agent.id]}</p>
          <h3>{QUESTION[agent.id]}</h3>
        </div>
        <div className={styles.controls}>
          <button type="button" aria-label="The agent before" onClick={() => onStep(-1)}>
            <ChevronLeft size={18} strokeWidth={1.5} aria-hidden />
          </button>
          <button type="button" aria-label="The next agent" onClick={() => onStep(1)}>
            <ChevronRight size={18} strokeWidth={1.5} aria-hidden />
          </button>
          <button type="button" aria-label="Close" onClick={onClose}>
            <X size={18} strokeWidth={1.5} aria-hidden />
          </button>
        </div>
      </header>
      <div key={agent.id} className={styles.body}>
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
    </section>
  );
}
