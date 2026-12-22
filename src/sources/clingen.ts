/** ClinGen: which rules an expert panel says a variant meets, and on what evidence. */

import { askJson } from "./http";

const API = "https://erepo.genome.network/evrepo/api/classifications";

export interface PanelReview {
  panel: string;
  outcome: string;
  condition: string | null;
  published: string | null;
  /** Codes with any strength modifier, e.g. "PM2_Supporting". */
  met: string[];
  notMet: string[];
  pmids: string[];
  url: string;
}

interface Raw {
  variantInterpretations?: {
    uuid?: string;
    /** The number of the record in ClinVar. About one review in fifteen has none. */
    variationId?: string | null;
    hgvs?: string[];
    publishedDate?: string;
    condition?: { label?: string };
    evidenceLinks?: { "@id"?: string }[];
    guidelines?: {
      outcome?: { label?: string };
      agents?: { affiliation?: string; evidenceCodes?: { status?: string; label?: string }[] }[];
    }[];
  }[];
}

/** Finds the reviews of a variant by its number in ClinVar, which does not depend on how it is spelled, or by its name. */
export async function panelReviews(by: { variation: string } | { hgvs: string }, signal?: AbortSignal): Promise<PanelReview[]> {
  const answer = await askJson<Raw>({
    source: "ClinGen",
    url: "variation" in by ? `${API}?variationId=${by.variation}` : `${API}?hgvs=${encodeURIComponent(by.hgvs)}`,
    keep: 3600,
    signal,
  });
  return (answer.variantInterpretations ?? []).flatMap((review) => {
    // Asked for 586, ClinGen also returns 12586 and 44586.
    const exact = "variation" in by ? review.variationId === by.variation : review.hgvs?.includes(by.hgvs);
    if (!exact) return [];
    const guideline = review.guidelines?.[0];
    const agent = guideline?.agents?.[0];
    if (!guideline?.outcome?.label) return [];
    const codes = agent?.evidenceCodes ?? [];
    return [
      {
        panel: (agent?.affiliation ?? "ClinGen expert panel").replace(/\bVCEP\b/, "expert panel"),
        outcome: guideline.outcome.label.replace(/^(\w)(.*)$/, (_, a: string, b: string) => a + b.toLowerCase()),
        condition: review.condition?.label ?? null,
        published: review.publishedDate?.slice(0, 10) ?? null,
        met: codes.filter((code) => code.status === "Met").map((code) => code.label ?? ""),
        notMet: codes.filter((code) => code.status !== "Met").map((code) => code.label ?? ""),
        pmids: (review.evidenceLinks ?? [])
          .map((link) => /pubmed\/(\d+)/.exec(link["@id"] ?? "")?.[1])
          .filter((id): id is string => Boolean(id)),
        url: `https://erepo.clinicalgenome.org/evrepo/ui/interpretation/${review.uuid ?? ""}`,
      },
    ];
  });
}
