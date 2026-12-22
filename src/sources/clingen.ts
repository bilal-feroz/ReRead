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
    publishedDate?: string;
    condition?: { label?: string };
    evidenceLinks?: { "@id"?: string }[];
    guidelines?: {
      outcome?: { label?: string };
      agents?: { affiliation?: string; evidenceCodes?: { status?: string; label?: string }[] }[];
    }[];
  }[];
}

export async function panelReviews(hgvs: string, signal?: AbortSignal): Promise<PanelReview[]> {
  const answer = await askJson<Raw>({
    source: "ClinGen",
    url: `${API}?hgvs=${encodeURIComponent(hgvs)}`,
    keep: 3600,
    signal,
  });
  return (answer.variantInterpretations ?? []).flatMap((review) => {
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
