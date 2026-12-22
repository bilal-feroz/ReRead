/** Letters, codons and the names of things. */

export const CODONS: Readonly<Record<string, string>> = (() => {
  const letters = "TCAG";
  const table = "FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG";
  const codons: Record<string, string> = {};
  let index = 0;
  for (const a of letters) for (const b of letters) for (const c of letters) codons[a + b + c] = table[index++]!;
  return codons;
})();

export interface AminoAcid {
  letter: string;
  code: string;
  name: string;
  /** Side-chain character at body pH. */
  nature: "nonpolar" | "polar" | "positive" | "negative";
  /** Residue volume in cubic ångström (Zamyatnin 1972). */
  volume: number;
}

const AMINO: readonly (readonly [string, string, string, AminoAcid["nature"], number])[] = [
  ["A", "Ala", "alanine", "nonpolar", 88.6],
  ["R", "Arg", "arginine", "positive", 173.4],
  ["N", "Asn", "asparagine", "polar", 114.1],
  ["D", "Asp", "aspartate", "negative", 111.1],
  ["C", "Cys", "cysteine", "polar", 108.5],
  ["Q", "Gln", "glutamine", "polar", 143.8],
  ["E", "Glu", "glutamate", "negative", 138.4],
  ["G", "Gly", "glycine", "nonpolar", 60.1],
  ["H", "His", "histidine", "positive", 153.2],
  ["I", "Ile", "isoleucine", "nonpolar", 166.7],
  ["L", "Leu", "leucine", "nonpolar", 166.7],
  ["K", "Lys", "lysine", "positive", 168.6],
  ["M", "Met", "methionine", "nonpolar", 162.9],
  ["F", "Phe", "phenylalanine", "nonpolar", 189.9],
  ["P", "Pro", "proline", "nonpolar", 112.7],
  ["S", "Ser", "serine", "polar", 89.0],
  ["T", "Thr", "threonine", "polar", 116.1],
  ["W", "Trp", "tryptophan", "nonpolar", 227.8],
  ["Y", "Tyr", "tyrosine", "polar", 193.6],
  ["V", "Val", "valine", "nonpolar", 140.0],
];

export const AMINO_ACIDS: Readonly<Record<string, AminoAcid>> = Object.fromEntries(
  AMINO.map(([letter, code, name, nature, volume]) => [letter, { letter, code, name, nature, volume }]),
);

const BY_CODE: Readonly<Record<string, AminoAcid>> = Object.fromEntries(
  Object.values(AMINO_ACIDS).map((acid) => [acid.code.toLowerCase(), acid]),
);

export function aminoAcid(text: string): AminoAcid | null {
  const key = text.trim();
  return AMINO_ACIDS[key.toUpperCase()] ?? BY_CODE[key.toLowerCase()] ?? null;
}

/** Three-letter code, with "Ter" for a stop. */
export function code3(letter: string): string {
  return letter === "*" ? "Ter" : (AMINO_ACIDS[letter]?.code ?? "Xaa");
}

export function translate(letters: string): string {
  let protein = "";
  for (let i = 0; i + 3 <= letters.length; i += 3) protein += CODONS[letters.slice(i, i + 3)] ?? "X";
  return protein;
}

const PAIR: Readonly<Record<string, string>> = {
  A: "T", T: "A", G: "C", C: "G", U: "A", N: "N",
  R: "Y", Y: "R", S: "S", W: "W", K: "M", M: "K",
  B: "V", V: "B", D: "H", H: "D",
};

export function reverseComplement(letters: string): string {
  let result = "";
  for (let i = letters.length - 1; i >= 0; i -= 1) result += PAIR[letters[i]!.toUpperCase()] ?? "N";
  return result;
}

/** What each ambiguity letter of a sequencing read can stand for. */
export const AMBIGUOUS: Readonly<Record<string, string>> = {
  R: "AG", Y: "CT", S: "CG", W: "AT", K: "GT", M: "AC",
  B: "CGT", D: "AGT", H: "ACT", V: "ACG",
};

export interface PastedDna {
  letters: string;
  /** From a FASTA header, if there was one. */
  name: string | null;
  /** Characters that are not DNA and were dropped. */
  dropped: number;
}

/**
 * Reads pasted text as DNA: FASTA headers, line numbers, spaces, lower case and
 * RNA's U are all accepted. Returns null when the text is not mostly DNA.
 */
export function readPastedDna(text: string): PastedDna | null {
  const lines = text.replace(/\r/g, "").split("\n");
  const header = lines.find((line) => line.trimStart().startsWith(">"));
  const body = lines
    .filter((line) => !/^\s*[>;]/.test(line))
    .join("")
    .replace(/[\s\d.\-*]/g, "");
  if (!body) return null;
  const upper = body.toUpperCase().replace(/U/g, "T");
  const letters = upper.replace(/[^ACGTNRYSWKMBDHV]/g, "");
  const plain = upper.replace(/[^ACGT]/g, "").length;
  if (plain / upper.length < 0.85) return null;
  return {
    letters,
    name: header ? header.replace(/^\s*>\s*/, "").trim().slice(0, 80) || null : null,
    dropped: upper.length - letters.length,
  };
}
