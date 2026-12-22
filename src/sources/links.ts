/** Addresses a reader can open to check a source for themselves. Safe to use in the browser. */

export function recordUrl(id: string): string {
  return `https://www.ncbi.nlm.nih.gov/clinvar/variation/${id}/`;
}

export function paperUrl(id: string): string {
  return `https://pubmed.ncbi.nlm.nih.gov/${id}/`;
}

export function proteinUrl(accession: string): string {
  return `https://www.uniprot.org/uniprotkb/${accession}/entry`;
}

export function frequencyUrl(place: { chr: string; position: number; ref: string; alt: string }): string {
  return `https://gnomad.broadinstitute.org/variant/${place.chr}-${place.position}-${place.ref}-${place.alt}?dataset=gnomad_r4`;
}
