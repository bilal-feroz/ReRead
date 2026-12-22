"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { FEATURED, type Featured } from "@/data/featured";
import featuredLoci from "@/data/featured-loci.json";
import { positionAt, type Locus } from "@/genome/locus";
import { describeLetter } from "@/genome/model";
import { parseQuery } from "@/genome/query";
import type { Band } from "@/genome/reading";
import { count } from "@/genome/say";
import type { StageView } from "@/scene/stage";

import type { Ask, Read } from "./App";
import below from "./below.module.css";
import { Callout } from "./Callout";
import { Foot, Limits } from "./Foot";
import { Genes } from "./Genes";
import { Header } from "./Header";
import { Hero } from "./Hero";
import { OnStage, useScene, type Scene } from "./Molecule";
import { Moved } from "./Moved";
import { layOut, paint } from "./paint";
import { arrivalOf, limitsOf, NARROW, stageLabel } from "./pose";
import { previewLocus, useReference } from "./preview";
import { Steps } from "./Steps";
import { useViewport } from "./useWidth";

export const LOCI = featuredLoci as unknown as Record<string, { locus: Locus; band: Band }>;

/** How long the old reading stands before today's takes its place. */
const ON_THE_OLD_READING = 1900;

export interface HomeScreenProps {
  /** Gene the address asks for, to open in the explorer. */
  gene: string | null;
  /** The address is that of pasted DNA, which was not kept. */
  forgotten: boolean;
  onRead: Read;
  onAsk: Ask;
  onSample: () => void;
}

export function HomeScreen({ gene, forgotten, onRead, onAsk, onSample }: HomeScreenProps) {
  const [draft, setDraft] = useState("");
  const [since, setSince] = useState<string | null>(null);
  const [pointed, setPointed] = useState<Featured | null>(null);
  const [away, setAway] = useState(false);
  const hero = useRef<HTMLDivElement>(null);
  const { width, height } = useViewport();
  const query = useMemo(() => parseQuery(draft), [draft]);
  const reference = useReference(draft.length > 1);

  const typed = useMemo(() => (reference ? previewLocus(reference, query) : null), [reference, query]);
  const example = pointed ?? FEATURED[0]!;
  const shown = useMemo(
    () => (typed && !pointed ? { locus: typed, band: "none" as Band } : LOCI[example.id]!),
    [typed, pointed, example],
  );
  const place = useMemo(() => (typed ? placeInWords(typed) : null), [typed]);

  /* The first example tells its story once, by itself; the others when they are pointed at. */
  const telling = typed && !pointed ? null : example;
  const [told, setTold] = useState<string | null>(null);
  const settled = telling !== null && told === telling.id;
  useEffect(() => {
    if (!telling) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = setTimeout(() => setTold(telling.id), still ? 0 : ON_THE_OLD_READING);
    return () => clearTimeout(timer);
  }, [telling]);

  useEffect(() => {
    const watch = new IntersectionObserver(([entry]) => setAway(!entry!.isIntersecting));
    if (hero.current) watch.observe(hero.current);
    return () => watch.disconnect();
  }, []);

  const narrow = width <= NARROW;
  const view = useMemo<Partial<StageView>>(
    () =>
      narrow
        ? { span: width / 21, yaw: 14, pitch: 10, roll: -14, spin: 206, anchorX: 0.36, anchorY: 0.7, aperture: 0.9 }
        : { span: width / Math.min(44, height * 0.05), yaw: 14, pitch: 10, roll: -20, spin: 206, anchorX: 0.68, anchorY: 0.56, aperture: 1.0 },
    [narrow, width, height],
  );
  const stretch = useMemo(() => layOut(shown.locus, true), [shown]);
  const band = telling ? (settled ? telling.now : telling.then) : shown.band;
  const pairs = useMemo(() => paint(stretch.letters, [band], null), [stretch, band]);
  const { locus } = shown;
  const scene = useMemo<Scene>(
    () => ({
      mode: "home",
      pairs,
      arrival: arrivalOf(locus),
      focus: stretch.middle,
      view,
      limits: limitsOf(stretch.letters),
      asleep: away,
      label: stageLabel(locus.model?.gene ?? null, locus),
    }),
    [pairs, locus, stretch, view, away],
  );
  useScene(scene);

  return (
    <>
      <OnStage>
        <Callout
          middle={stretch.middle}
          title={telling ? `${amount(locus)} in ${telling.gene}` : query.kind === "gene" ? `Start of ${query.symbol}` : (labelOf(locus) ?? "Your change")}
          story={
            telling && {
              then: { band: telling.then, words: telling.was, when: telling.since.slice(0, 4) },
              now: { band: telling.now, words: telling.is, when: "Today" },
            }
          }
          settled={settled}
          rise={narrow ? 84 : 168}
        />
      </OnStage>
      <Header />
      <Hero
        ref={hero}
        text={draft}
        since={since}
        place={place}
        forgotten={forgotten}
        onText={setDraft}
        onSince={setSince}
        onAsk={(next, words) => onAsk(next, words, since)}
        onPoint={setPointed}
        onExample={(item) => onRead({ text: item.query, since: item.since })}
        onSample={onSample}
      />
      <div className={below.below}>
        <Steps />
        <Moved onRead={onRead} />
        <Genes asked={gene} onRead={onRead} />
        <Limits />
        <Foot />
      </div>
    </>
  );
}

/** "One letter", or "11 letters" for a change that touches several. */
function amount({ reference, observed }: Locus): string {
  const letters = Math.max(reference.length, observed.length);
  return letters === 1 ? "One letter" : count(letters, "letter");
}

function labelOf(locus: Locus): string | null {
  return locus.model ? describeLetter(locus.model, positionAt(locus, locus.at)).label : null;
}

function placeInWords(locus: Locus): string | null {
  if (!locus.model) return null;
  const { exon } = describeLetter(locus.model, positionAt(locus, locus.at));
  return exon ? `in exon ${exon} of ${locus.model.exons.length}` : "between two exons";
}
