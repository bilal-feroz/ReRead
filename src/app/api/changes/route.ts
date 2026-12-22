import type { NextRequest } from "next/server";

import type { Choice } from "@/agents/facts";
import { placeOf, sameChange } from "@/genome/place";
import { search, summaries, type Summary } from "@/sources/clinvar";
import { SourceError } from "@/sources/http";
import { bundledLetters, bundledModel } from "@/sources/reference";

/** Most differences looked up for one piece of pasted DNA. */
const MOST = 12;

/**
 * What ClinVar says about a few named changes in one gene. This is all that
 * leaves the browser when someone pastes DNA: names like "c.5056C>T", never
 * the letters themselves.
 *
 *   GET /api/changes?gene=BRCA1&change=c.5056C>T&change=c.68_69del
 */
export async function GET(request: NextRequest): Promise<Response> {
  const gene = (request.nextUrl.searchParams.get("gene") ?? "").toUpperCase();
  const changes = [...new Set(request.nextUrl.searchParams.getAll("change"))].slice(0, MOST);
  const sound = /^[A-Z][A-Z0-9-]{1,14}$/.test(gene) && changes.every((change) => /^[cn]\.[\w*+\->]{2,60}$/.test(change));
  if (!sound || changes.length === 0) {
    return Response.json({ message: "Ask for named changes in one gene." }, { status: 400 });
  }
  try {
    const names = changes.map((change) => `"${change}"`).join(" OR ");
    const ids = await search(`${gene}[gene] AND (${names})`, 200, request.signal);
    const found = (await summaries(ids, request.signal)).filter((item) => item.single);
    const answer: Record<string, Choice | null> = {};
    for (const change of changes) {
      const item = await recordOf(gene, change, found);
      answer[change] = item
        ? { id: item.id, name: item.name, gene: item.gene, coding: item.coding, protein: item.protein, description: item.description, band: item.band }
        : null;
    }
    return Response.json(answer, { headers: { "Cache-Control": "private, max-age=600" } });
  } catch (error) {
    const message = error instanceof SourceError ? error.message : "The changes could not be looked up";
    return Response.json({ message }, { status: 502 });
  }
}

/** The record of one change. ClinVar may title it by another transcript, so its place in the genome decides. */
async function recordOf(gene: string, change: string, found: readonly Summary[]): Promise<Summary | undefined> {
  const model = bundledModel(gene);
  const place =
    model && (await placeOf(model, change, async (low, high) => (await bundledLetters({ chr: model.chr, strand: 1 }, low, high)) ?? ""));
  return found.find((item) => (place && item.spdi ? sameChange(item.spdi, place) : item.coding === change && item.gene === gene));
}
