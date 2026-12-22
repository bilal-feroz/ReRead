import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ask } from "@/sources/http";

/** Answers in turn; the last one is repeated. */
function answers(...list: (() => Response | Promise<Response>)[]) {
  const times: number[] = [];
  const fetch = vi.fn(async () => {
    times.push(Date.now());
    return list[Math.min(times.length - 1, list.length - 1)]!();
  });
  vi.stubGlobal("fetch", fetch);
  return { fetch, times };
}
const good = () => new Response("fine");
const turnedAway = () => new Response("", { status: 429 });
let host = 0;
const place = () => `https://source-${(host += 1)}.test/`;

/** Lets time run until the request is settled. */
async function outcome(request: Promise<string>): Promise<string> {
  const settled = request.catch((error: Error) => error.message);
  await vi.runAllTimersAsync();
  return settled;
}

describe("asking a public database", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("waits and asks again when it is told to slow down", async () => {
    const { times } = answers(turnedAway, turnedAway, good);
    expect(await outcome(ask({ source: "ClinVar", url: place() }))).toBe("fine");
    expect(times[1]! - times[0]!).toBeGreaterThanOrEqual(1200);
    expect(times[2]! - times[1]!).toBeGreaterThanOrEqual(2400);
  });

  it("gives up in the end, and says why in plain words", async () => {
    const { fetch } = answers(turnedAway);
    expect(await outcome(ask({ source: "ClinVar", url: place() }))).toBe("ClinVar is limiting requests right now");
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  it("holds the others back too", async () => {
    const { times } = answers(turnedAway, good);
    const base = place();
    const all = ["a", "b", "c"].map((name) => ask({ source: "ClinVar", url: base + name }));
    await vi.runAllTimersAsync();
    expect(await Promise.all(all)).toEqual(["fine", "fine", "fine"]);
    expect(times[1]! - times[0]!).toBeGreaterThanOrEqual(1200);
  });

  it("keeps to three requests a second with NCBI", async () => {
    const { times } = answers(good);
    const all = Array.from({ length: 12 }, (_, index) => ask({ source: "PubMed", url: `https://eutils.ncbi.nlm.nih.gov/${place()}${index}` }));
    await vi.runAllTimersAsync();
    await Promise.all(all);
    expect(times).toHaveLength(12);
    for (let index = 3; index < times.length; index += 1) expect(times[index]! - times[index - 3]!).toBeGreaterThan(1000);
  });

  it("tries once more after a hiccup, but not after a plain no or a long silence", async () => {
    const broken = answers(() => new Response("", { status: 503 }), good);
    expect(await outcome(ask({ source: "Ensembl", url: place() }))).toBe("fine");
    expect(broken.fetch).toHaveBeenCalledTimes(2);

    const refused = answers(() => new Response("", { status: 400 }));
    expect(await outcome(ask({ source: "Ensembl", url: place() }))).toBe("Ensembl could not answer this request (status 400)");
    expect(refused.fetch).toHaveBeenCalledTimes(1);

    const silent = answers(() => Promise.reject(new DOMException("slow", "TimeoutError")));
    expect(await outcome(ask({ source: "gnomAD", url: place() }))).toBe("gnomAD did not answer in time");
    expect(silent.fetch).toHaveBeenCalledTimes(1);
  });

  it("counts all its tries as one wait", async () => {
    const slow = (seconds: number) => () =>
      new Promise<Response>((resolve) => void setTimeout(() => resolve(new Response("", { status: 503 })), seconds * 1000));
    const ask20 = (retries: number) => ask({ source: "Ensembl", url: place(), timeout: 20_000, retries });
    const { times } = answers(slow(12), slow(7.5), good);
    expect(await outcome(ask20(3))).toContain("Ensembl could not answer");
    expect(times).toHaveLength(2);
    answers(slow(12), good);
    expect(await outcome(ask20(3))).toBe("fine");
  });

  it("remembers a good answer and forgets a failure", async () => {
    const url = place();
    const { fetch } = answers(() => new Response("", { status: 404 }), good);
    expect(await outcome(ask({ source: "UniProt", url }))).toContain("could not answer");
    expect(await outcome(ask({ source: "UniProt", url }))).toBe("fine");
    expect(await outcome(ask({ source: "UniProt", url }))).toBe("fine");
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
