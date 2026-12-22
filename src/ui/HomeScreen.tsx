"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { FEATURED, type Featured } from "@/data/featured";
import featuredLoci from "@/data/featured-loci.json";
import { positionAt, type Locus } from "@/genome/locus";
import { describeLetter } from "@/genome/model";
import { parseQuery } from "@/genome/query";
import type { Band } from "@/genome/reading";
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
import { useViewport } from "./useWidth";

export const LOCI = featuredLoci as unknown as Record<string, { locus: Locus; band: Band }>;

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

  useEffect(() => {
    const watch = new IntersectionObserver(([entry]) => setAway(!entry!.isIntersecting));
    if (hero.current) watch.observe(hero.current);
    return () => watch.disconnect();
  }, []);

  const narrow = width <= NARROW;
  const view = useMemo<Partial<StageView>>(
    () =>
      narrow
        ? { span: width / 30, yaw: 30, pitch: 11, roll: -9, spin: 172, anchorX: 0.5, anchorY: 0.65, aperture: 1.4 }
        : { span: width / Math.min(58, height * 0.066), yaw: 33, pitch: 11, roll: -12, spin: 172, anchorX: 0.72, anchorY: 0.53, aperture: 1.7 },
    [narrow, width, height],
  );
  const stretch = useMemo(() => layOut(shown.locus, true), [shown]);
  const pairs = useMemo(() => paint(stretch.letters, [shown.band], null), [stretch, shown]);
  const { locus, band } = shown;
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
        <Callout locus={locus} label={typed && !pointed && query.kind === "gene" ? `Start of ${query.symbol}` : labelOf(locus)} band={band} middle={stretch.middle} withChange rise={narrow ? 92 : 176} />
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
        <Moved onRead={onRead} />
        <Genes asked={gene} onRead={onRead} />
        <Limits />
        <Foot />
      </div>
    </>
  );
}

function labelOf(locus: Locus): string | null {
  return locus.model ? describeLetter(locus.model, positionAt(locus, locus.at)).label : null;
}

function placeInWords(locus: Locus): string | null {
  if (!locus.model) return null;
  const { exon } = describeLetter(locus.model, positionAt(locus, locus.at));
  return exon ? `in exon ${exon} of ${locus.model.exons.length}` : "between two exons";
}
