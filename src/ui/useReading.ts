"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { Past, Timed } from "@/agents/facts";

import { begin, EMPTY, fold, type Reading } from "./fold";

export interface Asked {
  text: string;
  /** Month of the report, "2022-03", if known. */
  since: string | null;
  /** Name of the saved copy to show instead of asking live. */
  saved?: string;
}

export type Origin = { kind: "live"; at: Date } | { kind: "saved"; on: string; ranFor: number };

/** A saved reading is replayed about this many times faster than it ran. */
const REPLAY_SPEED = 3.2;
/** Long waits in a replay are cut to this many milliseconds. */
const LONGEST_WAIT = 1_100;

interface SavedCopy {
  saved: string;
  asked: { text: string; since: string };
  events: Timed[];
}

export function useReading(asked: Asked | null) {
  const [reading, setReading] = useState<Reading>(EMPTY);
  const [origin, setOrigin] = useState<Origin | null>(null);
  const [attempt, setAttempt] = useState(0);
  const key = asked ? `${asked.text}|${asked.since ?? ""}|${asked.saved ?? ""}|${attempt}` : null;
  const wanted = useRef(asked);
  useEffect(() => {
    wanted.current = asked;
  });

  useEffect(() => {
    const request = wanted.current;
    if (!key || !request) {
      setReading(EMPTY);
      setOrigin(null);
      return;
    }
    const stop = new AbortController();
    setReading(begin());

    // Events often arrive in bursts; one state update per burst is enough.
    let queue: Timed[] = [];
    let scheduled = 0;
    const push = (event: Timed) => {
      queue.push(event);
      scheduled ||= requestAnimationFrame(flush);
    };
    const flush = () => {
      scheduled = 0;
      const events = queue;
      queue = [];
      if (!stop.signal.aborted) setReading((state) => events.reduce(fold, state));
    };
    const fail = ({ reason, message }: Problem) => {
      if (!stop.signal.aborted) push({ t: 0, type: "stop", reason, message });
    };

    const run = request.saved ? replay(request.saved, push, setOrigin, stop.signal) : live(request, push, setOrigin, stop.signal);
    run.catch((error: unknown) => fail(error instanceof Problem ? error : new Problem("The connection to ReRead was lost.")));
    return () => {
      stop.abort();
      cancelAnimationFrame(scheduled);
    };
  }, [key]);

  /** Puts another past version in place, after the report date was moved. */
  const setPast = useCallback((past: Past) => {
    setReading((state) => ({ ...state, facts: { ...state.facts, past } }));
  }, []);
  const again = useCallback(() => setAttempt((value) => value + 1), []);
  return { reading, origin, setPast, again };
}

/** A failure with a message that can be shown as it is. */
class Problem extends Error {
  constructor(
    message: string,
    readonly reason: "failed" | "not-found" = "failed",
  ) {
    super(message);
  }
}

async function live(
  asked: Asked,
  push: (event: Timed) => void,
  setOrigin: (origin: Origin) => void,
  signal: AbortSignal,
): Promise<void> {
  setOrigin({ kind: "live", at: new Date() });
  const query = new URLSearchParams({ q: asked.text });
  if (asked.since) query.set("since", asked.since);
  const response = await fetch(`/api/read?${query}`, { signal });
  if (!response.ok || !response.body) {
    const answer = (await response.json().catch(() => null)) as { message?: string } | null;
    // Asking for the same thing again will not help when the question itself was not understood.
    throw new Problem(answer?.message ?? "ReRead could not start this reading.", response.status === 400 ? "not-found" : "failed");
  }
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = "";
  let ended = false;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    const lines = (rest + value).split("\n");
    rest = lines.pop()!;
    for (const line of lines) {
      if (!line) continue;
      const event = JSON.parse(line) as Timed;
      if (event.type === "end" || event.type === "stop" || event.type === "choices") ended = true;
      push(event);
    }
  }
  if (!ended && !signal.aborted) throw new Problem("The reading stopped before it was finished.");
}

async function replay(
  name: string,
  push: (event: Timed) => void,
  setOrigin: (origin: Origin) => void,
  signal: AbortSignal,
): Promise<void> {
  const response = await fetch(`/readings/${name}.json`, { signal });
  if (!response.ok) throw new Problem("The saved copy could not be loaded.");
  const copy = (await response.json()) as SavedCopy;
  const ranFor = copy.events.at(-1)?.t ?? 0;
  setOrigin({ kind: "saved", on: copy.saved, ranFor });
  const quick = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let before = 0;
  for (const event of copy.events) {
    const wait = Math.min(LONGEST_WAIT, (event.t - before) / REPLAY_SPEED);
    before = event.t;
    if (!quick && wait > 12) await new Promise((resolve) => setTimeout(resolve, wait));
    if (signal.aborted) return;
    push(event);
  }
}
