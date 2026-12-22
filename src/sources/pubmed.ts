/** PubMed: the papers a reading rests on. */

import { askJson } from "./http";

const EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils";

export interface Paper {
  id: string;
  title: string;
  journal: string;
  /** First author and "et al." when there are more. */
  authors: string;
  /** Publication day as YYYY-MM-DD; PubMed fills in the first of the month or year when it must. */
  published: string;
  year: string;
}

interface Raw {
  result?: Record<
    string,
    {
      uid: string;
      title?: string;
      source?: string;
      pubdate?: string;
      sortpubdate?: string;
      authors?: { name: string; authtype: string }[];
      error?: string;
    }
  > & { uids?: string[] };
}

export async function papers(ids: readonly string[], signal?: AbortSignal): Promise<Paper[]> {
  if (ids.length === 0) return [];
  const answer = await askJson<Raw>({
    source: "PubMed",
    url: `${EUTILS}/esummary.fcgi?db=pubmed&retmode=json&id=${ids.join(",")}&tool=reread`,
    keep: 86_400,
    signal,
  });
  const result = answer.result;
  return (result?.uids ?? []).flatMap((uid) => {
    const raw = result![uid]!;
    if (raw.error || !raw.title) return [];
    const people = (raw.authors ?? []).filter((author) => author.authtype === "Author");
    const published = (raw.sortpubdate ?? "").slice(0, 10).replace(/\//g, "-");
    return [
      {
        id: raw.uid,
        title: decode(raw.title).replace(/\.$/, ""),
        journal: raw.source ?? "",
        authors: people.length > 1 ? `${people[0]!.name} et al.` : (people[0]?.name ?? ""),
        published,
        year: published.slice(0, 4) || (raw.pubdate ?? "").slice(0, 4),
      },
    ];
  });
}

/** PubMed titles arrive with a few HTML entities and tags left in. */
function decode(text: string): string {
  const named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
  return text
    .replace(/&(#x?[0-9a-f]+|\w+);/gi, (whole, code: string) => {
      if (code.startsWith("#")) {
        const value = code[1]?.toLowerCase() === "x" ? parseInt(code.slice(2), 16) : Number(code.slice(1));
        return Number.isFinite(value) ? String.fromCodePoint(value) : whole;
      }
      return named[code.toLowerCase()] ?? whole;
    })
    .replace(/<\/?(i|b|sup|sub|em|strong)>/gi, "");
}
