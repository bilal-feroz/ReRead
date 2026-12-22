"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { bandOn, compose } from "@/agents/compose";
import type { AgentId, Past } from "@/agents/facts";
import { dayToCompare } from "@/genome/history";
import { parseQuery } from "@/genome/query";
import { endOfMonth } from "@/genome/say";

import type { Ask, Read } from "./App";
import styles from "./app.module.css";
import { Header } from "./Header";
import { LOCI } from "./HomeScreen";
import { OnStage, useScene, type Scene } from "./Molecule";
import { bandsByLetter, layOut, paint } from "./paint";
import { arrivalOf, groundFor, limitsOf, NARROW, poseFor, stageLabel } from "./pose";
import { previewLocus, useReference } from "./preview";
import { Sheet } from "./Sheet";
import { Span } from "./Span";
import { StageControls } from "./StageControls";
import { byLetter, Strip } from "./Strip";
import { Timeline } from "./Timeline";
import { Tip, type TipContent } from "./Tip";
import { useReading, type Asked } from "./useReading";
import { useReplay } from "./useReplay";
import { useRoom } from "./useRoom";
import { useViewport } from "./useWidth";
import { Verdict } from "./Verdict";

const NONE: never[] = [];

export interface ReadingScreenProps {
  asked: Asked;
  today: string;
  onRead: Read;
  onAsk: Ask;
  /** Back to the pasted DNA this variant was found in, if there was any. */
  onBack: (() => void) | null;
}

export function ReadingScreen({ asked, today, onRead, onAsk, onBack }: ReadingScreenProps) {
  const { reading, origin, setPast, again } = useReading(asked);
  const { facts } = reading;

  const [draft, setDraft] = useState({ for: asked, text: asked.text, since: asked.since });
  if (draft.for !== asked) setDraft({ for: asked, text: asked.text, since: asked.since });

  /* The letters: a preview from the bundled genome until the locator has read them. */
  const reference = useReference(true);
  const preview = useMemo(
    () => (asked.saved ? LOCI[asked.saved]!.locus : reference ? previewLocus(reference, parseQuery(asked.text)) : null),
    [asked, reference],
  );
  const locus = facts.locus ?? preview;
  const [withChange, setWithChange] = useState(true);
  const [atoms, setAtoms] = useState(false);
  const stretch = useMemo(() => (locus ? layOut(locus, withChange) : null), [locus, withChange]);

  /* Time: the day of the report, and the day the molecule shows. */
  const history = facts.history ?? null;
  const asksFor = asked.since ? endOfMonth(asked.since, today) : null;
  const [moved, setMoved] = useState<{ for: Asked; day: string } | null>(null);
  const guess = facts.past?.day ?? (history ? dayToCompare(history.periods, today).day : null);
  const day = (moved?.for === asked ? moved.day : null) ?? asksFor ?? guess;
  const guessed = !asksFor && moved?.for !== asked;
  const start = history ? (day && day < history.created ? day : history.created) : today;
  const replay = useReplay(history?.periods ?? NONE, start, today);
  const { play, hold, shown } = replay;
  const played = useRef<Asked | null>(null);
  useEffect(() => {
    if (!history || !day || played.current === asked) return;
    played.current = asked;
    play(day);
  }, [history, day, asked, play]);

  const settle = (next: string) => {
    setMoved({ for: asked, day: next });
    play(next);
    const id = facts.subject?.id;
    if (!id) return;
    fetch(`/api/then?id=${id}&day=${next}`)
      .then((response) => (response.ok ? (response.json() as Promise<Past>) : null))
      .then((past) => past && setPast(past))
      .catch(() => undefined);
  };

  const composition = useMemo(() => compose(facts, day ?? today, today, reading.edit, guessed), [facts, day, today, reading.edit, guessed]);
  const band = facts.history ? bandOn(facts, shown ?? today) : "none";
  const bands = useMemo(() => [band], [band]);

  /* The findings opened last steer the molecule. */
  const [opening, setOpening] = useState<{ for: Asked; ids: readonly AgentId[] }>({ for: asked, ids: NONE });
  const opened = opening.for === asked ? opening.ids : NONE;
  const active = opened.at(-1) ?? null;
  const toggle = (id: AgentId) =>
    setOpening({ for: asked, ids: opened.includes(id) ? opened.filter((other) => other !== id) : [...opened, id] });
  const nearby = active === "neighbours";
  const around = useMemo(() => (nearby ? bandsByLetter(facts.neighbours) : null), [nearby, facts.neighbours]);
  const pairs = useMemo(() => (stretch ? paint(stretch.letters, bands, around) : []), [stretch, bands, around]);
  const overlay = useRef<HTMLDivElement>(null);
  const { width, height } = useViewport();
  const room = useRoom(overlay);
  const ground = useMemo(() => groundFor({ width, height }, room), [width, height, room]);
  const pose = useMemo(() => poseFor(active, ground), [active, ground]);
  const { open } = ground;
  const edges = useMemo<readonly [number, number]>(() => (width <= NARROW ? [0, open] : [24, open - 8]), [width, open]);

  const [hovered, setHovered] = useState<{ id: string; x: number; y: number } | null>(null);
  const known = useMemo(() => byLetter(facts.neighbours ?? null), [facts.neighbours]);
  const tip = useMemo<TipContent | null>(() => {
    const letter = hovered && stretch?.letters.find((item) => item.id === hovered.id);
    if (!letter) return null;
    return {
      letter,
      codon: stretch!.codons.find((codon) => codon.letters.includes(letter.id)) ?? null,
      known: letter.index === null ? [] : (known.get(letter.index) ?? []),
    };
  }, [hovered, stretch, known]);
  const scene = useMemo<Scene>(
    () => ({
      mode: "reading",
      pairs,
      arrival: locus ? arrivalOf(locus) : "",
      focus: stretch?.middle ?? 0,
      view: pose.view,
      atoms,
      limits: stretch ? limitsOf(stretch.letters) : [0, 0],
      label: stageLabel(facts.subject?.gene ?? null, locus),
      onPoint: (id, at) => setHovered(id ? { id, ...at } : null),
    }),
    [pairs, locus, stretch, pose, atoms, facts.subject],
  );
  useScene(scene);

  return (
    <>
      <OnStage>
        {stretch && (
          <Strip
            stretch={stretch}
            bands={bands}
            neighbours={facts.neighbours ?? null}
            hovered={hovered?.id ?? null}
            window={edges}
            dots={pose.dots}
            acids={pose.acids}
          />
        )}
        {hovered && tip && <Tip content={tip} x={hovered.x} y={hovered.y} width={open} />}
        {!locus && facts.extent?.model && (
          <Span
            extent={facts.extent}
            model={facts.extent.model}
            band={band}
            left={width <= NARROW ? 20 : 32}
            middle={(ground.room.top + ground.room.bottom) / 2}
            width={open - (width <= NARROW ? 40 : 64)}
          />
        )}
        {locus && <StageControls withChange={withChange} onChange={setWithChange} atoms={atoms} onAtoms={setAtoms} />}
      </OnStage>

      <Header
        lookup={{
          text: draft.text,
          since: draft.since,
          onText: (value) => setDraft({ ...draft, text: value }),
          onSince: (value) => setDraft({ ...draft, since: value }),
          onAsk: (query, words) => onAsk(query, words, draft.since),
        }}
      />

      <div ref={overlay} className={styles.overlay}>
        <Verdict
          subject={facts.subject ?? null}
          asked={asked.text}
          finding={composition.verdict}
          story={composition.story}
          meanwhile={
            reading.choices ? "More than one fits" : !reading.stop ? "Finding the record" : reading.stop.reason === "not-found" ? "No match" : "No answer"
          }
          day={day}
          guessed={guessed}
          settled={!replay.playing}
        />
        {history && day && (
          <Timeline
            periods={history.periods}
            start={start}
            today={today}
            day={day}
            guessed={guessed}
            playing={replay.playing}
            marker={replay.marker}
            onMove={(next) => {
              setMoved({ for: asked, day: next });
              hold(next);
            }}
            onSettle={settle}
            onReplay={() => play(day)}
          />
        )}
      </div>

      <Sheet
        reading={reading}
        composition={composition}
        origin={origin}
        day={guessed ? null : day}
        today={today}
        opened={opened}
        onToggle={toggle}
        onAgain={again}
        onLive={() => onRead({ text: asked.text, since: asked.since, live: true })}
        onPick={(words) => onRead({ text: words, since: asked.since })}
        onBack={onBack}
      />
    </>
  );
}
