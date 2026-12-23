"use client";

/**
 * The agents at work, as a mind map that grows while they read. The change
 * stands in the middle. An agent gets its branch when it sets off, a dot runs
 * out along the branch for every real request, and the answer with its small
 * picture is hung on it when it comes back. A light moves to whichever agent
 * has news. Any branch opens its evidence below the map.
 */

import { Fragment, useEffect, useId, useMemo, useRef, useState, type CSSProperties } from "react";

import type { Card, Composition } from "@/agents/compose";
import { QUESTION, type AgentId, type Facts } from "@/agents/facts";
import { parseQuery } from "@/genome/query";
import type { Band } from "@/genome/reading";
import { count, number, onDay } from "@/genome/say";

import styles from "./agentmap.module.css";
import { arrange, branchOf, LINE, type Branch, type Twig } from "./branches";
import { Evidence } from "./Evidence";
import type { AgentState, CallRecord, Reading } from "./fold";
import { ROLE } from "./roles";
import { Sketch } from "./Sketch";
import { useSpotlight } from "./spotlight";
import type { Origin } from "./useReading";
import { useWidth } from "./useWidth";

export interface AgentMapProps {
  reading: Reading;
  cards: Composition["cards"];
  /** What was asked, for the middle of the map until the record is found. */
  asked: string;
  band: Band;
  origin: Origin | null;
  today: string;
  /** The agent whose evidence is open. */
  open: AgentId | null;
  onOpen: (id: AgentId | null) => void;
  onAgain: () => void;
  /** Asks the databases now instead of showing the saved copy. */
  onLive: () => void;
  onPick: (text: string) => void;
  onPrint: () => void;
}

/** Room is kept for all nine from the start, so that nothing below the map has to move. */
const EVERYONE = Object.keys(ROLE) as AgentId[];

export function AgentMap({ reading, cards, asked, band, origin, today, open, onOpen, onAgain, onLive, onPick, onPrint }: AgentMapProps) {
  const { agents, status, ms, facts } = reading;
  const running = status === "reading";
  const saved = origin?.kind === "saved";
  const now = useClock(running, ms, saved ? 3.2 : 1);
  const { stage, settling } = useSpotlight(agents, running);
  const busy = running || settling;

  const calls = agents.flatMap((agent) => agent.calls);
  const sources = new Set(calls.map((call) => call.source));
  const failed = calls.filter((call) => call.state === "failed").length;

  const box = useRef<HTMLDivElement>(null);
  const width = useWidth(box);
  const planned = agents.length < 2 && running ? EVERYONE.join() : agents.map((agent) => agent.id).join();
  const tree = useMemo(() => arrange(planned.split(",") as AgentId[], width || 440), [planned, width]);
  const branches = useMemo(() => new Map(tree.twigs.map((twig) => [twig.id, branchOf(tree, twig)])), [tree]);
  const grown = tree.twigs.filter((twig) => stage.grown.includes(twig.id));
  const lamp = busy ? tree.twigs.find((twig) => twig.id === stage.lit) : undefined;

  const id = useId();
  const evidence = useRef<HTMLElement>(null);
  const nodes = useRef(new Map<AgentId, HTMLButtonElement>());
  const scrollTo = (element: HTMLElement | null | undefined, block: ScrollLogicalPosition) =>
    requestAnimationFrame(() => {
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      element?.scrollIntoView({ block, behavior: still ? "auto" : "smooth" });
    });
  const wasOpen = useRef(open);
  useEffect(() => {
    if (open && open !== wasOpen.current) {
      evidence.current?.focus({ preventScroll: true });
      if (evidence.current && evidence.current.getBoundingClientRect().top > window.innerHeight * 0.62) scrollTo(evidence.current, "start");
    }
    wasOpen.current = open;
  }, [open]);
  const close = () => {
    const node = open && nodes.current.get(open);
    onOpen(null);
    if (!node) return;
    node.focus({ preventScroll: true });
    scrollTo(node, "nearest");
  };
  const again = () => {
    onOpen(null);
    onAgain();
  };
  const step = (by: 1 | -1) => {
    const at = agents.findIndex((agent) => agent.id === open);
    onOpen(agents[(at + by + agents.length) % agents.length]!.id);
  };
  const shown = agents.find((agent) => agent.id === open);

  return (
    <section className={styles.map} aria-label="The agents and their answers" data-busy={busy || undefined}>
      <header className={styles.head}>
        <h2>
          {!busy
            ? `${count(agents.length, "agent")} checked ${count(sources.size, "public source")}`
            : agents.length < 2
              ? "Finding the record"
              : `${number(stage.settled.length)} of ${count(agents.length, "agent")} done`}
        </h2>
        <span className={styles.clock}>{(now / 1000).toFixed(1)} s</span>
      </header>
      <p className={styles.origin}>
        {origin &&
          (saved
            ? busy
              ? `Playing back a check from ${onDay(origin.on)}`
              : `Checked on ${onDay(origin.on)}. `
            : busy
              ? "Asking the public databases now"
              : `Checked live at ${origin.at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}. `)}
        {origin && !busy && (
          <>
            <button type="button" onClick={again}>
              {saved ? "Play it again" : "Check again"}
            </button>
            {saved && (
              <>
                {" or "}
                <button type="button" onClick={onLive}>
                  check it live
                </button>
              </>
            )}
          </>
        )}
      </p>

      <div ref={box} className={styles.field} style={{ height: tree.height }} data-narrow={tree.narrow || undefined}>
        {width > 0 && (
          <>
            {lamp && <span className={styles.lamp} style={{ width: lamp.width + 16, height: lamp.height + 8, transform: `translate(${lamp.x - 8}px, ${lamp.y - 4}px)` }} aria-hidden />}
            <svg className={styles.branches} width={tree.width} height={tree.height} aria-hidden>
              {grown.map((twig) => {
                const branch = branches.get(twig.id)!;
                const mask = `${id}${twig.id}`;
                return (
                  <Fragment key={twig.id}>
                    <mask id={mask} maskUnits="userSpaceOnUse" x={0} y={-10} width={tree.width} height={tree.height + 20}>
                      <path className={styles.reveal} d={branch.spine} pathLength={1} />
                    </mask>
                    <path
                      className={styles.branch}
                      d={branch.body}
                      mask={`url(#${mask})`}
                      data-lit={twig.id === lamp?.id || undefined}
                      data-open={twig.id === open || undefined}
                      data-settled={stage.settled.includes(twig.id) || undefined}
                    />
                  </Fragment>
                );
              })}
              <circle className={styles.seed} cx={tree.hub.x} cy={tree.hub.y} r={tree.hub.r} />
            </svg>
            <Hub facts={facts} asked={asked} band={band} style={{ left: tree.hub.x - tree.hub.r, top: tree.hub.y - tree.hub.r, width: 2 * tree.hub.r, height: 2 * tree.hub.r }} />
            <ol>
              {grown.map((twig) => (
                <Node
                  key={twig.id}
                  twig={twig}
                  branch={branches.get(twig.id)!}
                  narrow={tree.narrow}
                  agent={agents.find((agent) => agent.id === twig.id)!}
                  card={cards[twig.id] ?? null}
                  settled={stage.settled.includes(twig.id)}
                  lit={twig.id === lamp?.id}
                  open={twig.id === open}
                  controls={`${id}evidence`}
                  today={today}
                  onOpen={() => (twig.id === open ? close() : onOpen(twig.id))}
                  keep={(node) => {
                    if (node) nodes.current.set(twig.id, node);
                    else nodes.current.delete(twig.id);
                  }}
                />
              ))}
            </ol>
          </>
        )}
      </div>
      {(running || agents.length > 1) && <p className={styles.key}>Each dot is a real request. Pick a branch for its evidence</p>}

      {shown && (
        <Evidence
          ref={evidence}
          id={`${id}evidence`}
          agent={shown}
          card={cards[shown.id] ?? null}
          today={today}
          onStep={step}
          onClose={close}
          onAgain={again}
          onPick={onPick}
          onPrint={onPrint}
        />
      )}
      <p className="sr" role="status">
        {running ? "The agents are reading." : `Reading finished. ${failed > 0 ? `${count(failed, "request")} failed.` : ""}`}
      </p>
    </section>
  );
}

/* -- The change in the middle ----------------------------------------------- */

function Hub({ facts, asked, band, style }: { facts: Partial<Facts>; asked: string; band: Band; style: CSSProperties }) {
  const { subject, locus, extent } = facts;
  const query = useMemo(() => parseQuery(asked), [asked]);
  const gene = subject?.gene ?? (query.kind === "change" ? query.gene : null) ?? "DNA";
  const short = (letters: string) => (letters.length > 3 ? `${letters.slice(0, 2)}…` : letters);
  return (
    <div className={styles.hub} style={style}>
      <b data-long={gene.length > 5 || undefined}>{gene}</b>
      {locus ? (
        <span className={styles.letters}>
          {locus.reference && <s>{short(locus.reference)}</s>}
          {locus.observed && (
            <i data-band={band}>{short(locus.observed)}</i>
          )}
        </span>
      ) : (
        extent && <span className={styles.kind}>{extent.kind === "other" ? "large change" : extent.kind}</span>
      )}
    </div>
  );
}

/* -- One agent on its branch ------------------------------------------------- */

interface NodeProps {
  twig: Twig;
  branch: Branch;
  narrow: boolean;
  agent: AgentState;
  card: Card | null;
  settled: boolean;
  lit: boolean;
  open: boolean;
  controls: string;
  today: string;
  onOpen: () => void;
  keep: (node: HTMLButtonElement | null) => void;
}

function Node({ twig, branch, narrow, agent, card, settled, lit, open, controls, today, onOpen, keep }: NodeProps) {
  const call = agent.calls.findLast((item) => item.state === "open") ?? agent.calls.at(-1);
  const words = settled
    ? agent.state === "failed"
      ? "No answer this time"
      : (card?.brief ?? agent.note)
    : lit && call
      ? `${ROLE[agent.id]} asks ${call.source} for ${call.what}`
      : agent.task;
  return (
    <li
      className={styles.node}
      data-settled={settled || undefined}
      data-lit={lit || undefined}
      data-open={open || undefined}
      aria-busy={!settled || undefined}
      style={{ left: twig.x, top: twig.y, width: twig.width, height: twig.height }}
    >
      <h3>
        <button ref={keep} type="button" aria-expanded={open} aria-controls={open ? controls : undefined} onClick={onOpen}>
          <span className={styles.question} style={{ height: LINE }}>
            {QUESTION[agent.id]}
          </span>
          <Dots calls={agent.calls} branch={branch} room={twig.width} />
          <span className={styles.found}>
            <span className={styles.words}>{words}</span>
            {settled && card && <Sketch card={card} width={narrow ? twig.picture : twig.width} today={today} />}
          </span>
        </button>
      </h3>
    </li>
  );
}

/** The requests of one agent, sent out from the middle of the map: hollow while they are out, filled once answered. */
function Dots({ calls, branch, room }: { calls: readonly CallRecord[]; branch: Branch; room: number }) {
  const gap = Math.min(11, (room - 16) / Math.max(1, calls.length));
  return calls.map((call, index) => {
    const burst = index - calls.findIndex((other) => call.from - other.from < 60);
    const style = {
      offsetPath: `path("${branch.within}")`,
      offsetDistance: `${branch.bend + 8 + index * gap}px`,
      animationDelay: `${220 + burst * 70}ms`,
    };
    return <i key={call.call} className={styles.dot} data-state={call.state} data-tip={describe(call)} style={style} />;
  });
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
