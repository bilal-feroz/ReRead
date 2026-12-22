/** The evidence codes of the ACMG/AMP guidelines (Richards et al. 2015), in plain words. */

export type Weight = "stand-alone" | "very strong" | "strong" | "moderate" | "supporting";

export interface Rule {
  /** As written, e.g. "PM2_Supporting". */
  label: string;
  code: string;
  side: "harm" | "harmless";
  weight: Weight;
  text: string;
}

const MEANING: Readonly<Record<string, string>> = {
  PVS1: "The change is expected to stop the gene from making a working protein",
  PS1: "It makes the same amino-acid change as a variant already known to be harmful",
  PS2: "It appeared new in a person with the disease, with both parents confirmed",
  PS3: "Lab experiments show the protein no longer works properly",
  PS4: "It turns up much more often in people with the disease than without",
  PM1: "It sits in a part of the protein that cannot take much change",
  PM2: "It is absent or very rare in the general population",
  PM3: "It was found opposite a harmful variant in someone with a two-copy disease",
  PM4: "It changes the length of the protein",
  PM5: "Another change at the same amino acid is known to be harmful",
  PM6: "It seems to have appeared new in a person, without both parents confirmed",
  PP1: "It is passed down together with the disease in families",
  PP2: "The gene rarely tolerates this kind of change",
  PP3: "Computer predictions point to harm",
  PP4: "The person's signs fit this gene closely",
  PP5: "A reputable source reports it as harmful",
  BA1: "It is far too common to cause the disease",
  BS1: "It is more common than the disease would allow",
  BS2: "It was seen in healthy people who should be ill if it were harmful",
  BS3: "Lab experiments show the protein works normally",
  BS4: "It is not passed down together with the disease in families",
  BP1: "In this gene, another kind of change causes the disease",
  BP2: "It was found alongside a harmful variant without the expected effect",
  BP3: "It is a small change in a repeat with no known role",
  BP4: "Computer predictions point to no effect",
  BP5: "The person's illness has another explanation",
  BP6: "A reputable source reports it as harmless",
  BP7: "It leaves the protein the same and is not expected to disturb splicing",
};

const WEIGHTS: readonly (readonly [RegExp, Weight])[] = [
  [/^(very ?strong|vs)$/i, "very strong"],
  [/^(strong|s)$/i, "strong"],
  [/^(moderate|m)$/i, "moderate"],
  [/^(supporting|p|sup)$/i, "supporting"],
];

function usualWeight(code: string): Weight {
  if (code === "BA1") return "stand-alone";
  if (code === "PVS1") return "very strong";
  if (/^[PB]S/.test(code)) return "strong";
  if (code.startsWith("PM")) return "moderate";
  return "supporting";
}

const CODE = /\b(PVS1|PS[1-4]|PM[1-6]|PP[1-5]|BA1|BS[1-4]|BP[1-7])(?:[_\s-]?(very[\s_]?strong|strong|moderate|supporting|VS|S|M|P)\b)?/gi;

export function readRule(label: string): Rule | null {
  return rulesIn(label)[0] ?? null;
}

/** Every evidence code mentioned in a text, once each. */
export function rulesIn(text: string): Rule[] {
  const found = new Map<string, Rule>();
  for (const match of text.matchAll(CODE)) {
    const code = match[1]!.toUpperCase();
    const modifier = match[2]?.replace(/_/g, " ").trim();
    if (found.has(code)) continue;
    found.set(code, {
      label: match[0].trim(),
      code,
      side: code.startsWith("P") ? "harm" : "harmless",
      weight: (modifier && WEIGHTS.find(([pattern]) => pattern.test(modifier))?.[1]) || usualWeight(code),
      text: MEANING[code]!,
    });
  }
  return [...found.values()];
}
