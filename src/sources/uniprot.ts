/** UniProt: how long a protein is and which working parts it has. */

import { askJson } from "./http";

export interface ProteinPart {
  name: string;
  kind: "domain" | "region" | "site";
  start: number;
  end: number;
}

export interface ProteinMap {
  accession: string;
  name: string;
  length: number;
  parts: ProteinPart[];
}

interface Raw {
  results?: {
    primaryAccession: string;
    proteinDescription?: { recommendedName?: { fullName?: { value: string } } };
    sequence?: { length: number };
    features?: {
      type: string;
      description?: string;
      location: { start: { value: number }; end: { value: number } };
    }[];
  }[];
}

const KINDS: Readonly<Record<string, ProteinPart["kind"]>> = {
  Domain: "domain",
  Region: "region",
  "Zinc finger": "domain",
  "DNA binding": "region",
  "Active site": "site",
  "Binding site": "site",
};

export async function proteinMap(gene: string, signal?: AbortSignal): Promise<ProteinMap | null> {
  const query = encodeURIComponent(`gene_exact:${gene} AND organism_id:9606 AND reviewed:true`);
  const fields = "accession,protein_name,length,ft_domain,ft_region,ft_zn_fing,ft_dna_bind,ft_act_site,ft_binding";
  const answer = await askJson<Raw>({
    source: "UniProt",
    url: `https://rest.uniprot.org/uniprotkb/search?query=${query}&fields=${fields}&format=json&size=1`,
    keep: 86_400,
    signal,
  });
  const entry = answer.results?.[0];
  if (!entry?.sequence) return null;
  return {
    accession: entry.primaryAccession,
    name: entry.proteinDescription?.recommendedName?.fullName?.value ?? gene,
    length: entry.sequence.length,
    parts: (entry.features ?? [])
      .filter((feature) => KINDS[feature.type] && feature.description !== "Disordered")
      .map((feature) => ({
        name: feature.description || feature.type,
        kind: KINDS[feature.type]!,
        start: feature.location.start.value,
        end: feature.location.end.value,
      })),
  };
}
