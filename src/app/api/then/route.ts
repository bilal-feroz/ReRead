import type { NextRequest } from "next/server";

import type { Past } from "@/agents/facts";
import { pastOn } from "@/agents/investigate";
import { currentRecord } from "@/sources/clinvar";
import { SourceError } from "@/sources/http";

export const maxDuration = 60;

/** The record as it stood on another day: GET /api/then?id=531444&day=2022-03-31 */
export async function GET(request: NextRequest): Promise<Response> {
  const id = request.nextUrl.searchParams.get("id") ?? "";
  const day = request.nextUrl.searchParams.get("day") ?? "";
  if (!/^\d{1,9}$/.test(id) || !/^(19|20)\d\d-\d\d-\d\d$/.test(day)) {
    return Response.json({ message: "Ask for a variation number and a day." }, { status: 400 });
  }
  try {
    const record = await currentRecord(id, request.signal);
    if (!record) return Response.json({ message: "ClinVar has no such record." }, { status: 404 });
    const past: Past = await pastOn(record, day, "asked", (_source, _what, work) => work(), request.signal);
    return Response.json(past, { headers: { "Cache-Control": "private, max-age=600" } });
  } catch (error) {
    const message = error instanceof SourceError ? error.message : "The past version could not be read";
    return Response.json({ message }, { status: 502 });
  }
}
