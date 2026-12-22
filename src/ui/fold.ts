/** Folds the stream of events into the state the page draws. */

import type { AgentId, Choice, Edit, Facts, MainName, Timed } from "@/agents/facts";
import type { SourceName } from "@/sources/http";

export interface CallRecord {
  call: number;
  source: SourceName;
  what: string;
  url: string | null;
  state: "open" | "ok" | "failed";
  ms: number;
  /** When it was sent, in milliseconds from the start. */
  from: number;
}

export interface AgentState {
  id: AgentId;
  name: string;
  task: string;
  state: "waiting" | "working" | "done" | "failed";
  note: string;
  calls: CallRecord[];
  /** When it started and finished, in milliseconds from the start. */
  from: number | null;
  to: number | null;
}

export interface Reading {
  status: "idle" | "reading" | "done" | "stopped";
  mode: "rules" | "claude";
  agents: AgentState[];
  facts: Partial<Facts>;
  edit: Edit | null;
  choices: { asked: string; items: Choice[]; main?: MainName } | null;
  stop: { reason: "not-found" | "failed"; message: string } | null;
  ms: number;
}

export const EMPTY: Reading = {
  status: "idle",
  mode: "rules",
  agents: [],
  facts: {},
  edit: null,
  choices: null,
  stop: null,
  ms: 0,
};

export function begin(): Reading {
  return { ...EMPTY, status: "reading" };
}

export function fold(reading: Reading, event: Timed): Reading {
  const next = { ...reading, ms: Math.max(reading.ms, event.t) };
  switch (event.type) {
    case "plan": {
      const known = new Map(reading.agents.map((agent) => [agent.id, agent]));
      next.mode = event.mode;
      next.agents = event.agents.map(({ id, name, task }) => {
        const agent = known.get(id);
        return agent
          ? { ...agent, name, task }
          : { id, name, task, state: "waiting", note: "", calls: [], from: null, to: null };
      });
      return next;
    }
    case "agent":
      next.agents = reading.agents.map((agent) =>
        agent.id === event.id
          ? {
              ...agent,
              state: event.state,
              note: event.note,
              from: agent.from ?? event.t,
              to: event.state === "working" ? null : event.t,
            }
          : agent,
      );
      return next;
    case "call":
      next.agents = reading.agents.map((agent) => {
        if (agent.id !== event.agent) return agent;
        const { call, source, what, url, state, ms } = event;
        const known = agent.calls.find((item) => item.call === call);
        const record = { call, source, what, url, state, ms, from: known?.from ?? event.t - ms };
        return {
          ...agent,
          calls: known ? agent.calls.map((item) => (item.call === call ? record : item)) : [...agent.calls, record],
        };
      });
      return next;
    case "fact":
      next.facts = { ...reading.facts, [event.key]: event.value };
      return next;
    case "edit":
      next.edit = event.edit;
      return next;
    case "choices":
      next.choices = { asked: event.asked, items: event.items, main: event.main };
      next.status = "stopped";
      return next;
    case "stop":
      next.stop = { reason: event.reason, message: event.message };
      next.status = "stopped";
      return next;
    case "end":
      next.status = "done";
      next.ms = event.ms;
      return next;
  }
}
