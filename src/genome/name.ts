/** Takes "NM_007294.4(BRCA1):c.5056C>T (p.His1686Tyr)" apart. */
export function readName(name: string): {
  transcript: string | null;
  gene: string | null;
  coding: string | null;
  protein: string | null;
} {
  const parts = /^([A-Z]{2}_\d+(?:\.\d+)?)(?:\(([^)]+)\))?:([cnmg]\.[^\s]+)(?:\s*\((p\.[^)]+)\))?/.exec(name);
  return {
    transcript: parts?.[1] ?? null,
    gene: parts?.[2] ?? null,
    coding: parts?.[3] ?? null,
    protein: parts?.[4] ?? null,
  };
}
