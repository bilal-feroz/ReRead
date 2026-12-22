import { describe, expect, it } from "vitest";

import type { Timed } from "@/agents/facts";
import { begin, fold } from "@/ui/fold";

const plan: Timed = { t: 0, type: "plan", mode: "rules", agents: [{ id: "history", name: "Archivist", task: "Lays out the past" }] };
const call = (t: number, state: "open" | "ok" | "failed", ms: number): Timed => ({
  t, type: "call", call: 1, agent: "history", source: "ClinVar", what: "the record", url: null, state, ms,
});
const run = (events: Timed[]) => events.reduce(fold, begin());

describe("the stream of events", () => {
  it("draws a request from when it was sent to when it was answered", () => {
    const [agent] = run([plan, { t: 5, type: "agent", id: "history", state: "working", note: "" }, call(10, "open", 0), call(910, "ok", 900)]).agents;
    expect(agent!.calls).toHaveLength(1);
    expect(agent!.calls[0]).toMatchObject({ state: "ok", from: 10, ms: 900 });
  });

  it("keeps when an agent began and when it finished", () => {
    const [agent] = run([
      plan,
      { t: 5, type: "agent", id: "history", state: "working", note: "" },
      { t: 700, type: "agent", id: "history", state: "working", note: "still at it" },
      { t: 950, type: "agent", id: "history", state: "done", note: "3 readings" },
    ]).agents;
    expect(agent).toMatchObject({ from: 5, to: 950, state: "done", note: "3 readings" });
  });

  it("replaces a fact with its newer version", () => {
    const reading = run([plan, { t: 1, type: "fact", key: "population", value: "absent" }, { t: 2, type: "fact", key: "population", value: { count: 3, total: 9 } as never }]);
    expect(reading.facts.population).toMatchObject({ count: 3 });
  });

  it("stops when there is nothing to read, and ends when all is read", () => {
    expect(run([plan, { t: 3, type: "stop", reason: "not-found", message: "No such variant" }]).status).toBe("stopped");
    expect(run([plan, { t: 3, type: "end", ms: 1234 }])).toMatchObject({ status: "done", ms: 1234 });
  });
});
