/** gnomAD v4: how often a change turns up in more than 800,000 people sequenced for other reasons. */

import { askJson, SourceError } from "./http";

const API = "https://gnomad.broadinstitute.org/api";

export interface Ancestry {
  id: string;
  label: string;
  count: number;
  total: number;
}

export interface Frequency {
  /** Copies of the changed letter seen, and copies of the position read. */
  count: number;
  total: number;
  /** People carrying two copies. */
  homozygotes: number;
  /** People who have only one X chromosome, with the change on it. */
  hemizygotes?: number;
  ancestries: Ancestry[];
}

const LABELS: Readonly<Record<string, string>> = {
  afr: "African or African American",
  amr: "Admixed American",
  ami: "Amish",
  asj: "Ashkenazi Jewish",
  eas: "East Asian",
  fin: "Finnish",
  mid: "Middle Eastern",
  nfe: "European (non-Finnish)",
  sas: "South Asian",
  remaining: "Everyone else",
};

const QUERY = `query ($id: String!) {
  variant(variantId: $id, dataset: gnomad_r4) {
    joint { ac an homozygote_count hemizygote_count populations { id ac an } }
  }
}`;

interface Answer {
  data?: {
    variant?: {
      joint?: {
        ac: number;
        an: number;
        homozygote_count: number;
        hemizygote_count: number | null;
        populations: { id: string; ac: number; an: number }[];
      } | null;
    } | null;
  };
  errors?: { message: string }[];
}

/** The frequency of a change, "absent" if gnomAD has never seen it. */
export async function frequency(
  place: { chr: string; position: number; ref: string; alt: string },
  signal?: AbortSignal,
): Promise<Frequency | "absent"> {
  const id = `${place.chr}-${place.position}-${place.ref}-${place.alt}`;
  const answer = await askJson<Answer>({
    source: "gnomAD",
    url: API,
    body: JSON.stringify({ query: QUERY, variables: { id } }),
    timeout: 22_000,
    keep: 86_400,
    signal,
  });
  if (answer.errors?.some((error) => /not found/i.test(error.message))) return "absent";
  const joint = answer.data?.variant?.joint;
  if (!joint) {
    if (answer.data && "variant" in answer.data && !answer.errors) return "absent";
    throw new SourceError("gnomAD", "unreadable");
  }
  if (joint.ac === 0) return "absent";
  return {
    count: joint.ac,
    total: joint.an,
    homozygotes: joint.homozygote_count,
    hemizygotes: joint.hemizygote_count ?? 0,
    ancestries: joint.populations
      .filter((population) => LABELS[population.id])
      .map((population) => ({
        id: population.id,
        label: LABELS[population.id]!,
        count: population.ac,
        total: population.an,
      }))
      .sort((a, b) => b.count / Math.max(1, b.total) - a.count / Math.max(1, a.total)),
  };
}
