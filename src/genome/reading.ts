/**
 * What a ClinVar classification says, reduced to what the interface needs:
 * which side it falls on, how sure the record is, and plain words for it.
 *
 * This is ordinary code with tests, never a language model. Nothing in ReRead
 * may decide or soften a classification.
 */

export type Band = "pathogenic" | "conflicting" | "uncertain" | "benign" | "other" | "none";

const TERMS: readonly (readonly [RegExp, Band])[] = [
  [/^(likely )?pathogenic\b/, "pathogenic"],
  [/^(likely )?benign\b/, "benign"],
  [/^(uncertain significance|variant of uncertain significance|vus)\b/, "uncertain"],
];

/**
 * The side a classification falls on.
 *
 * ClinVar joins terms with "/", ";" and ",": "Pathogenic/Likely pathogenic",
 * "Pathogenic; drug response", "Pathogenic, low penetrance". Terms on one side
 * keep that side, terms on two sides mean the record disagrees with itself, and
 * anything that is not a statement about disease is a qualifier and is ignored.
 */
export function bandOf(description: string | null | undefined): Band {
  const text = (description ?? "").trim().toLowerCase();
  if (!text || text === "not provided" || text.startsWith("no classification")) return "none";
  if (text.startsWith("conflicting")) return "conflicting";
  const sides = new Set<Band>();
  for (const part of text.split(/[/;,]/)) {
    const term = part.trim();
    for (const [pattern, band] of TERMS) if (pattern.test(term)) sides.add(band);
  }
  if (sides.size > 1) return "conflicting";
  return [...sides][0] ?? "other";
}

/** ClinVar's 0 to 4 stars, from the wording of the review status. */
export function starsOf(reviewStatus: string | null | undefined): number {
  const text = (reviewStatus ?? "").trim().toLowerCase();
  if (text.includes("practice guideline")) return 4;
  if (text.includes("expert panel")) return 3;
  if (text.includes("multiple submitters, no conflicts")) return 2;
  if (text.startsWith("criteria provided")) return 1;
  return 0;
}

const STAR_WORDS = [
  "no review criteria given",
  "one lab, or labs that disagree",
  "several labs agree",
  "reviewed by an expert panel",
  "practice guideline",
] as const;

export function starsInWords(stars: number): string {
  return STAR_WORDS[Math.min(4, Math.max(0, stars))]!;
}

/** Short label for a side, for legends and marks. */
export const BAND_LABEL: Readonly<Record<Band, string>> = {
  pathogenic: "Harmful",
  conflicting: "Labs disagree",
  uncertain: "Uncertain",
  benign: "Harmless",
  other: "Other",
  none: "No reading",
};

/**
 * The statements in a classification, in one spelling. Over the years ClinVar
 * has joined them with commas and with semicolons, and it used to say
 * "interpretations". "Not provided" beside another statement adds nothing.
 */
function statementsIn(description: string): string[] {
  return description
    .toLowerCase()
    .replace("conflicting interpretations", "conflicting classifications")
    .split(/[;,]/)
    .map((part) => part.trim())
    .filter((part) => part && part !== "not provided");
}

/** Whether two classifications say the same thing, however they were written down. */
export function sameReading(one: string, other: string): boolean {
  const plain = (description: string) => statementsIn(description).sort().join(";");
  return plain(one) === plain(other);
}

/** The way ClinVar words it, in one letter case, shortened where it only repeats itself. */
export function shortReading(description: string): string {
  if (bandOf(description) === "conflicting") {
    const [first, ...remarks] = statementsIn(description);
    return ["Conflicting classifications", ...(first!.startsWith("conflicting") ? remarks : [])].join(", ");
  }
  const text = description.trim().toLowerCase();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "No classification";
}

/**
 * A classification in everyday words: "Likely harmful" for "Likely pathogenic".
 * Term for term, so that nothing is added, dropped or softened; the official
 * wording is always shown next to it.
 */
export function plainReading(description: string): string {
  const band = bandOf(description);
  if (band === "none" || band === "other") return shortReading(description);
  const words = shortReading(description)
    .toLowerCase()
    .replace("conflicting classifications", "labs disagree")
    .replace(/uncertain significance/g, "uncertain")
    .replace(/pathogenic/g, "harmful")
    .replace(/benign/g, "harmless")
    .replace(/\s*\/\s*/g, " or ")
    .replace(/\s*;\s*/g, ", ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** What the word itself means, for someone who has never seen one of these. */
export function whatItMeans(description: string): string {
  const band = bandOf(description);
  const likely = /^likely (pathogenic|benign)\b(?!\s*\/)/i.test(description.trim());
  switch (band) {
    case "pathogenic":
      return likely
        ? "“Likely harmful” means more than 90% sure that this change can cause disease. It does not mean that someone who has it is ill."
        : "“Harmful” means this change can cause disease or raise the risk of it. It does not mean that someone who has it is ill.";
    case "benign":
      return likely
        ? "“Likely harmless” means more than 90% sure that this change does not cause disease."
        : "“Harmless” means this change is not expected to cause disease.";
    case "uncertain":
      return "“Uncertain” means there is not enough evidence either way. It is neither a warning nor an all-clear.";
    case "conflicting":
      return "Labs looked at the same change and came to different answers. Until they agree, it is unsettled.";
    case "none":
      return "No lab has published an answer. That is neither good news nor bad news.";
    default:
      return "This wording is not about whether the change causes a disease.";
  }
}

export type Move =
  | "none"
  | "towards-harm"
  | "towards-harmless"
  | "into-doubt"
  | "into-conflict"
  | "out-of-conflict"
  | "same-side"
  | "other";

/** What kind of change it is to go from one classification to another. */
export function moveBetween(before: string, after: string): Move {
  if (sameReading(before, after)) return "none";
  const from = bandOf(before);
  const to = bandOf(after);
  if (from === to) return "same-side";
  if (from === "none" || to === "none" || from === "other" || to === "other") return "other";
  if (to === "conflicting") return "into-conflict";
  if (to === "uncertain") return from === "conflicting" ? "out-of-conflict" : "into-doubt";
  if (to === "pathogenic") return "towards-harm";
  return "towards-harmless";
}
