"use client";

/** Decides which screen the address asks for. One canvas stays behind all of them. */

import { useSearchParams } from "next/navigation";
import { useCallback, useMemo, useState } from "react";

import { FEATURED } from "@/data/featured";
import { sampleDna } from "@/genome/compare";
import type { PastedDna } from "@/genome/dna";
import type { Query } from "@/genome/query";

import { DnaScreen } from "./DnaScreen";
import { HomeScreen } from "./HomeScreen";
import { StageHost } from "./Molecule";
import { loadReference } from "./preview";
import { ReadingScreen } from "./ReadingScreen";
import type { Asked } from "./useReading";

/** Opens the reading of one variant. */
export type Read = (next: { text: string; since: string | null; live?: boolean }) => void;
/** Takes whatever was typed to the screen that can answer it. */
export type Ask = (query: Query, words: string, since: string | null) => void;

export interface Pasted {
  dna: PastedDna;
  since: string | null;
  sample: boolean;
}

const isMonth = (value: string | null): value is string => value !== null && /^(19|20)\d\d-(0[1-9]|1[0-2])$/.test(value);

function open(search: string, hash = "") {
  window.history.pushState(null, "", `/${search && `?${search}`}${hash}`);
  if (!hash) window.scrollTo({ top: 0, behavior: "instant" });
}

export function App({ today }: { today: string }) {
  const params = useSearchParams();
  const text = params.get("v");
  const month = params.get("since");
  const since = isMonth(month) ? month : null;
  const live = params.has("live");
  const forDna = params.has("dna");

  const asked = useMemo<Asked | null>(() => {
    if (!text) return null;
    const copy = live ? undefined : FEATURED.find((item) => item.query === text && item.since === since)?.id;
    return { text, since, saved: copy };
  }, [text, since, live]);

  // Pasted DNA lives here and nowhere else: not in the address, not in storage, not on a server.
  const [pasted, setPasted] = useState<Pasted | null>(null);

  const read = useCallback<Read>((next) => {
    const query = new URLSearchParams({ v: next.text });
    if (next.since) query.set("since", next.since);
    if (next.live) query.set("live", "1");
    open(query.toString().replace(/%3E/g, ">").replace(/%3A/g, ":"));
  }, []);

  const ask = useCallback<Ask>(
    (query, words, date) => {
      if (query.kind === "dna") {
        setPasted({ dna: query.dna, since: date, sample: false });
        open("dna");
      } else if (query.kind === "gene") {
        open(`gene=${encodeURIComponent(query.symbol)}`, "#genes");
      } else {
        read({ text: words, since: date });
      }
    },
    [read],
  );

  const trySample = useCallback(() => {
    loadReference().then(
      (reference) => {
        setPasted({ dna: { letters: sampleDna(reference), name: null, dropped: 0 }, since: null, sample: true });
        open("dna");
      },
      () => undefined,
    );
  }, []);

  return (
    <StageHost>
      {asked ? (
        <ReadingScreen asked={asked} today={today} onRead={read} onAsk={ask} onBack={pasted ? () => open("dna") : null} />
      ) : forDna && pasted ? (
        <DnaScreen pasted={pasted} onRead={read} onAsk={ask} />
      ) : (
        <HomeScreen gene={params.get("gene")} forgotten={forDna} onRead={read} onAsk={ask} onSample={trySample} />
      )}
    </StageHost>
  );
}
