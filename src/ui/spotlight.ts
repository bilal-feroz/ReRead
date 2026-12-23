/**
 * Six agents set off in the same moment and often finish together, which no eye
 * can follow. The map takes their news in the order it came, one piece at a time,
 * and holds a light over the agent it is about. Nothing is shown before it has
 * happened, and the times on the page stay the real ones.
 */

import { useEffect, useState } from "react";

import type { AgentId } from "@/agents/facts";

import type { AgentState } from "./fold";

export interface Stage {
  /** Agents whose branch has grown, and those whose answer is on it. */
  grown: readonly AgentId[];
  settled: readonly AgentId[];
  /** The agent under the light. */
  lit: AgentId | null;
  /** Up to where the agents' own news has been followed, in milliseconds from the start. */
  heard: number;
  /** How long the light stays where it is before it may move on. */
  hold: number;
}

export const DARK: Stage = { grown: [], settled: [], lit: null, heard: -1, hold: 0 };

export interface Beat {
  kind: "reset" | "grow" | "settle" | "turn" | "rest";
  id: AgentId | null;
  heard: number;
  /** How long to wait on top of the hold. */
  after: number;
}

const HOLD = { grow: 260, settle: 760, turn: 620 } as const;
/** With nothing new, the light goes round the agents that wait for an answer. */
const ROUND = 1_000;
/** Once everything is in, the rest is told faster. */
const HURRY = 0.7;

const finished = (agent: AgentState) => agent.state === "done" || agent.state === "failed";

/** The next thing to show, or null when the map is up to date. */
export function nextBeat(stage: Stage, agents: readonly AgentState[]): Beat | null {
  const known = new Map(agents.map((agent) => [agent.id, agent]));
  const stale =
    stage.grown.some((id) => (known.get(id)?.from ?? null) === null) || stage.settled.some((id) => !finished(known.get(id)!));
  if (stale) return { kind: "reset", id: null, heard: -1, after: 0 };

  const news: { kind: "grow" | "settle"; id: AgentId; at: number }[] = [];
  for (const agent of agents) {
    if (agent.from === null) continue;
    if (!stage.grown.includes(agent.id)) news.push({ kind: "grow", id: agent.id, at: agent.from });
    else if (finished(agent) && !stage.settled.includes(agent.id)) news.push({ kind: "settle", id: agent.id, at: agent.to ?? agent.from });
  }
  // Sorting is stable, so agents that set off together come in the order of the plan.
  const first = news.sort((a, b) => a.at - b.at)[0];
  if (first) return { kind: first.kind, id: first.id, heard: Math.max(stage.heard, first.at), after: 0 };

  const working = agents.filter((agent) => agent.state === "working");
  if (working.length === 0) return stage.lit ? { kind: "rest", id: null, heard: stage.heard, after: 0 } : null;
  const latest = working.map((agent) => ({ id: agent.id, at: lastNews(agent) })).sort((a, b) => b.at - a.at)[0]!;
  const idle = !working.some((agent) => agent.id === stage.lit);
  if (latest.at > stage.heard || idle) return { kind: "turn", id: latest.id, heard: Math.max(stage.heard, latest.at), after: 0 };
  const asking = working.filter((agent) => agent.calls.some((call) => call.state === "open"));
  const others = asking.filter((agent) => agent.id !== stage.lit);
  if (others.length === 0) return null;
  const here = agents.findIndex((agent) => agent.id === stage.lit);
  const following = others.find((agent) => agents.indexOf(agent) > here) ?? others[0]!;
  return { kind: "turn", id: following.id, heard: stage.heard, after: ROUND };
}

function lastNews({ from, calls }: AgentState): number {
  return Math.max(from ?? 0, ...calls.map((call) => (call.state === "open" ? call.from : call.from + call.ms)));
}

export function play(stage: Stage, beat: Beat, hurry: boolean): Stage {
  const { kind, id, heard } = beat;
  if (kind === "reset") return DARK;
  if (kind === "rest" || !id) return { ...stage, lit: null, hold: 0 };
  return {
    grown: kind === "grow" ? [...stage.grown, id] : stage.grown,
    settled: kind === "settle" ? [...stage.settled, id] : stage.settled,
    lit: id,
    heard,
    hold: HOLD[kind] * (hurry ? HURRY : 1),
  };
}

export function useSpotlight(agents: readonly AgentState[], running: boolean): { stage: Stage; settling: boolean } {
  const [stage, setStage] = useState(DARK);
  const beat = nextBeat(stage, agents);
  const { kind, id, heard, after } = beat ?? { kind: null, id: null, heard: 0, after: 0 };
  useEffect(() => {
    if (!kind) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const step = () => setStage((now) => (now === stage ? play(now, { kind, id, heard, after }, !running) : now));
    const timer = setTimeout(step, still && kind !== "turn" ? 0 : stage.hold + after);
    return () => clearTimeout(timer);
  }, [stage, kind, id, heard, after, running]);
  return { stage, settling: kind === "grow" || kind === "settle" };
}
