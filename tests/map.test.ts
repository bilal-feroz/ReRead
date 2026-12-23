import { describe, expect, it } from "vitest";

import type { AgentId } from "@/agents/facts";
import { arrange, branchOf, LINE } from "@/ui/branches";
import type { AgentState } from "@/ui/fold";
import { ROLE } from "@/ui/roles";
import { DARK, nextBeat, play, type Stage } from "@/ui/spotlight";

const ALL = Object.keys(ROLE) as AgentId[];

describe("the mind map", () => {
  it.each([
    ["a laptop", ALL, 416],
    ["a large screen", ALL, 452],
    ["a tablet", ALL, 728],
    ["a phone", ALL, 320],
    ["a change nobody filed", ["locate", "effect", "population", "neighbours", "check", "write"], 452],
    ["a large change", ["locate", "history", "reasons", "papers", "check", "write"], 452],
    ["a search that found nothing", ["locate"], 452],
  ] as [string, AgentId[], number][])("keeps its words apart and inside the sheet on %s", (_, ids, width) => {
    const tree = arrange(ids, width);
    expect(tree.twigs.map((twig) => twig.id).sort()).toEqual([...ids].sort());
    const { hub } = tree;
    for (const twig of tree.twigs) {
      expect(twig.x).toBeGreaterThanOrEqual(0);
      expect(twig.x + twig.width).toBeLessThanOrEqual(width);
      expect(twig.y).toBeGreaterThanOrEqual(0);
      expect(twig.y + twig.height).toBeLessThanOrEqual(tree.height);
      const [dx, dy] = [Math.max(twig.x - hub.x, hub.x - twig.x - twig.width, 0), Math.max(twig.y - hub.y, hub.y - twig.y - twig.height, 0)];
      expect(Math.hypot(dx, dy)).toBeGreaterThanOrEqual(hub.r);
      for (const other of tree.twigs) {
        if (other === twig) continue;
        const beside = other.x >= twig.x + twig.width || twig.x >= other.x + other.width;
        const below = other.y >= twig.y + twig.height || twig.y >= other.y + other.height;
        expect(beside || below, `${twig.id} on ${other.id}`).toBe(true);
      }
    }
  });

  it("spreads the agents evenly over both sides", () => {
    for (const ids of [ALL, ALL.filter((id) => !["history", "reasons", "papers"].includes(id)), ALL.filter((id) => !["effect", "population", "neighbours"].includes(id))]) {
      const left = arrange(ids, 452).twigs.filter((twig) => twig.way === -1).length;
      expect(Math.abs(ids.length - 2 * left)).toBeLessThanOrEqual(1);
    }
  });

  it.each([452, 320])("runs every branch from the middle to the far end of its question, at %i pixels", (width) => {
    const tree = arrange(ALL, width);
    for (const twig of tree.twigs) {
      const { spine, bend } = branchOf(tree, twig);
      const tip = twig.way === 1 ? twig.x + twig.width : twig.x;
      expect(spine.endsWith(`L${tip} ${twig.y + LINE}`)).toBe(true);
      const [x, y] = /^M(\S+) (\S+)/.exec(spine)!.slice(1).map(Number) as [number, number];
      expect(Math.hypot(x - tree.hub.x, y - tree.hub.y)).toBeLessThan(tree.hub.r);
      expect(bend).toBeGreaterThan(0);
    }
  });
});

function agent(id: AgentId, change: Partial<AgentState> = {}): AgentState {
  return { id, task: "", state: "waiting", note: "", calls: [], from: null, to: null, ...change };
}

/** Shows everything there is to show, and says in which order. */
function follow(agents: AgentState[], from: Stage = DARK): { told: string[]; stage: Stage } {
  let stage = from;
  const told: string[] = [];
  for (let beat = nextBeat(stage, agents); beat && beat.after === 0 && told.length < 50; beat = nextBeat(stage, agents)) {
    told.push(beat.id ? `${beat.kind} ${beat.id}` : beat.kind);
    stage = play(stage, beat, false);
  }
  return { told, stage };
}

describe("the light on the map", () => {
  it("tells one thing at a time, in the order it happened", () => {
    const agents = [
      agent("locate", { state: "done", from: 0, to: 900 }),
      agent("history", { state: "working", from: 500 }),
      agent("population", { state: "done", from: 500, to: 700 }),
      agent("check"),
    ];
    const { told, stage } = follow(agents);
    expect(told).toEqual(["grow locate", "grow history", "grow population", "settle population", "settle locate", "turn history"]);
    expect(stage.lit).toBe("history");
    expect(stage.grown).not.toContain("check");
  });

  it("goes round the agents that wait for an answer while nothing new comes in", () => {
    const call = { call: 1, source: "ClinVar", what: "", url: null, state: "open", ms: 0, from: 10 } as const;
    const agents = [agent("history", { state: "working", from: 0, calls: [call] }), agent("effect", { state: "working", from: 0, calls: [{ ...call, call: 2, from: 20 }] })];
    const { stage } = follow(agents);
    expect(stage.lit).toBe("effect");
    const beat = nextBeat(stage, agents)!;
    expect(beat).toMatchObject({ kind: "turn", id: "history" });
    expect(beat.after).toBeGreaterThan(0);
  });

  it("goes out at the end, and starts afresh with the next question", () => {
    const { told, stage } = follow([agent("locate", { state: "done", from: 0, to: 5 }), agent("write", { state: "failed", from: 6, to: 7 })]);
    expect(told.at(-1)).toBe("rest");
    expect(stage.lit).toBeNull();
    expect(nextBeat(stage, [])?.kind).toBe("reset");
    expect(follow([agent("locate", { state: "working", from: 0 })], stage).told).toEqual(["reset", "grow locate"]);
  });
});
