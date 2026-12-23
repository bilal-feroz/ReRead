"use client";

/** Pasted DNA on the stage, letter for letter, with every difference from the reference fired in its colour. */

import { useMemo, useRef, useState } from "react";

import type { PastedDna } from "@/genome/dna";
import { positionIn } from "@/genome/align";
import { exonsOf } from "@/genome/compare";
import { knownFor } from "@/data/genes-in-words";
import type { Band } from "@/genome/reading";
import { count, list, number } from "@/genome/say";

import type { Ask, Pasted, Read } from "./App";
import app from "./app.module.css";
import { Coverage } from "./Coverage";
import styles from "./dna.module.css";
import { DnaSheet } from "./DnaSheet";
import { Header } from "./Header";
import { OnStage, useScene, type Scene } from "./Molecule";
import { layOutTrack, paint, type Track } from "./paint";
import { groundFor, limitsOf, NARROW, poseFor, stageLabel } from "./pose";
import { StageControls } from "./StageControls";
import { Strip } from "./Strip";
import { Tip, type TipContent } from "./Tip";
import { bandKnown, useComparison, useKnown, type Comparison, type Found } from "./useComparison";
import { useRoom } from "./useRoom";
import { useViewport } from "./useWidth";

export interface DnaScreenProps {
  pasted: Pasted;
  onRead: Read;
  onAsk: Ask;
}

const NONE: Found[] = [];
/** Letters put on the stage on either side of the one in focus. */
const REACH = 66;
const TELLING: readonly Band[] = ["pathogenic", "conflicting", "uncertain", "benign"];

export function DnaScreen({ pasted, onRead, onAsk }: DnaScreenProps) {
  const { dna, sample } = pasted;
  const { state, again } = useComparison(dna.letters);
  const comparison = typeof state === "string" ? null : state;
  const found = comparison?.found ?? NONE;
  const known = useKnown(found);

  /* The difference in focus: the one picked by hand, or the one that matters most as far as is known. */
  const [picked, setPicked] = useState<{ for: PastedDna; name: string } | null>(null);
  const main = useMemo(() => {
    const chosen = picked?.for === dna ? found.find((item) => item.name === picked.name) : undefined;
    const rank = (item: Found) => (TELLING.indexOf(bandKnown(known, item.name)) + TELLING.length + 1) % (TELLING.length + 1);
    return chosen ?? [...found].sort((a, b) => rank(a) - rank(b))[0] ?? null;
  }, [picked, dna, found, known]);

  const [withChange, setWithChange] = useState(true);
  const [atoms, setAtoms] = useState(false);
  const { track, names } = useMemo(() => trackOf(dna.letters, comparison, main), [dna, comparison, main]);
  const stretch = useMemo(() => layOutTrack(track, withChange), [track, withChange]);
  const bands = useMemo(() => names.map((name) => bandKnown(known, name)), [names, known]);
  const pairs = useMemo(() => paint(stretch.letters, bands, null), [stretch, bands]);

  const overlay = useRef<HTMLDivElement>(null);
  const { width, height } = useViewport();
  const room = useRoom(overlay);
  const ground = useMemo(() => groundFor({ width, height }, room), [width, height, room]);
  const pose = useMemo(() => poseFor(null, ground), [ground]);
  const { open } = ground;
  const edges = useMemo<readonly [number, number]>(() => (width <= NARROW ? [0, open] : [24, open - 8]), [width, open]);

  const [hovered, setHovered] = useState<{ id: string; x: number; y: number } | null>(null);
  const tip = useMemo<TipContent | null>(() => {
    const letter = hovered && stretch.letters.find((item) => item.id === hovered.id);
    if (!letter) return null;
    return { letter, codon: stretch.codons.find((codon) => codon.letters.includes(letter.id)) ?? null, known: null };
  }, [hovered, stretch]);

  const scene = useMemo<Scene>(
    () => ({
      mode: "reading",
      pairs,
      arrival: `${track.chr}:${track.position(track.edits[track.main]?.at ?? track.centre ?? 0)}`,
      focus: stretch.middle,
      view: pose.view,
      atoms,
      limits: limitsOf(stretch.letters),
      label: stageLabel(track.model?.gene ?? null, track.edits[track.main] ?? null),
      onPoint: (id, at) => setHovered(id ? { id, ...at } : null),
    }),
    [pairs, track, stretch, pose, atoms],
  );
  useScene(scene);

  const [draft, setDraft] = useState({ for: pasted, text: dna.letters, since: pasted.since });
  if (draft.for !== pasted) setDraft({ for: pasted, text: dna.letters, since: pasted.since });
  const pick = (item: Found) => setPicked({ for: dna, name: item.name });
  const read = (item: Found) => onRead({ text: item.name, since: pasted.since });

  return (
    <>
      <OnStage>
        <Strip stretch={stretch} bands={bands} neighbours={null} hovered={hovered?.id ?? null} window={edges} dots={false} acids={false} />
        {hovered && tip && <Tip content={tip} x={hovered.x} y={hovered.y} width={open} />}
        <StageControls withChange={withChange} onChange={setWithChange} atoms={atoms} onAtoms={setAtoms} changes={found.length} />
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

      <div ref={overlay} className={app.overlay}>
        <section className={styles.where} aria-label="Where this DNA belongs">
          <p>
            {sample ? "Sample, " : ""}
            {count(dna.letters.length, "letter")} of DNA{dna.name ? `, ${dna.name}` : ""}
          </p>
          <h1>{titleFor(state)}</h1>
          <p className={styles.lines}>{comparison ? placeInWords(comparison, dna.letters.length) : ""}</p>
        </section>
        {comparison && comparison.matches.length > 0 && (
          <Coverage comparison={comparison} known={known} main={main} onPick={pick} />
        )}
      </div>

      <DnaSheet pasted={pasted} state={state} known={known} main={main} onPick={pick} onRead={read} onAgain={again} />
    </>
  );
}

function titleFor(state: "looking" | "failed" | Comparison): string {
  if (state === "looking") return "Finding where it belongs";
  if (state === "failed") return "The genes could not be loaded";
  const genes = [...new Set(state.matches.map((match) => match.gene.gene))];
  if (genes.length === 0) return "No match";
  const named = genes.length > 3 ? `${genes.slice(0, 2).join(", ")} and ${genes.length - 2} more` : list(genes);
  return `This is ${named}, with ${state.found.length === 0 ? "no differences" : count(state.found.length, "difference")}`;
}

function placeInWords({ matches, placed }: Comparison, total: number): string {
  if (matches.length === 0) return "It fits none of the genes ReRead carries";
  const { gene } = matches[0]!;
  const own = matches.filter((match) => match.gene === gene);
  const exons = exonsOf(own);
  const where = !exons ? "" : exons.first === exons.last ? `exon ${exons.first}` : `exons ${exons.first} to ${exons.last}`;
  const spliced = own.some((match) => match.kind === "message" && match.runs.length > 1);
  const rest = total - placed;
  const linked = knownFor(gene.gene);
  return [
    linked ? `${gene.gene} is linked to ${linked}.` : "",
    exons
      ? `Your letters cover ${where} of ${gene.exons.length}${spliced ? ", joined together as in cDNA" : ""}.`
      : "Your letters lie between its exons.",
    rest > 0 ? `${number(rest)} ${rest === 1 ? "letter does" : "letters do"} not fit anywhere.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/** The letters to put on stage, and the name of each difference among them. */
function trackOf(letters: string, comparison: Comparison | null, main: Found | null): { track: Track; names: string[] } {
  const match = main?.match ?? comparison?.matches[0];
  if (!match) {
    // DNA from elsewhere is shown as it was pasted.
    const shown = letters.slice(0, 2 * REACH + 1);
    const centre = Math.floor(shown.length / 2);
    return { track: { chr: "pasted", model: null, letters: shown, position: (index) => index, edits: [], main: 0, centre }, names: [] };
  }
  const middle = main ? main.difference.at : Math.floor(match.reference.length / 2);
  const from = Math.max(0, middle - REACH);
  const to = Math.min(match.reference.length, middle + REACH + (main?.difference.reference.length ?? 1));
  const inside = match.differences
    .map((difference, change) => ({ difference, change }))
    .filter(({ difference }) => difference.at >= from && difference.at + difference.reference.length <= to)
    .sort((a, b) => a.difference.at - b.difference.at);
  return {
    track: {
      chr: match.gene.chr,
      model: match.gene,
      letters: match.reference.slice(from, to),
      position: (index) => positionIn(match.runs, from + index, match.gene.strand),
      edits: inside.map(({ difference }) => ({ at: difference.at - from, reference: difference.reference, observed: difference.observed })),
      main: Math.max(0, inside.findIndex(({ change }) => change === main?.change)),
      centre: middle - from,
    },
    names: inside.map(({ difference }) => `${match.gene.gene} ${difference.change}`),
  };
}
