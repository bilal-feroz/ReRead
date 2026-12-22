import type { NextRequest } from "next/server";

import type { ReadEvent, Timed } from "@/agents/facts";
import { investigate } from "@/agents/investigate";
import { parseQuery } from "@/genome/query";

export const maxDuration = 60;

/** Readings that may run at once in one server, so that a rush cannot hammer the databases. */
const AT_ONCE = 6;
let running = 0;

/**
 * Sends the agents out and streams what they find, one JSON object per line.
 *
 *   GET /api/read?q=BRCA1 c.5056C>T&since=2022-03
 */
export async function GET(request: NextRequest): Promise<Response> {
  const text = (request.nextUrl.searchParams.get("q") ?? "").trim();
  const month = request.nextUrl.searchParams.get("since");
  if (!text || text.length > 200) return problem("Ask for one variant, in 200 characters or fewer.", 400);
  const query = parseQuery(text);
  if (query.kind === "dna") return problem("DNA is matched in the browser and never sent here.", 400);
  if (query.kind === "gene" || query.kind === "unclear" || query.kind === "empty") {
    return problem("ReRead needs a gene and a change, such as BRCA1 c.5056C>T. An rs number or a VCV number works too.", 400);
  }
  if (running >= AT_ONCE) return problem("ReRead is busy with other readings. Try again in a minute.", 503);

  const since = month && /^(19|20)\d\d-(0[1-9]|1[0-2])$/.test(month) ? month : null;
  const encoder = new TextEncoder();
  const started = performance.now();
  const stop = new AbortController();
  request.signal.addEventListener("abort", () => stop.abort(), { once: true });
  let open = true;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      running += 1;
      const emit = (event: ReadEvent) => {
        if (!open) return;
        const timed: Timed = { t: Math.round(performance.now() - started), ...event };
        controller.enqueue(encoder.encode(`${JSON.stringify(timed)}\n`));
      };
      try {
        await investigate({ text, since }, emit, stop.signal);
      } catch {
        if (!stop.signal.aborted) emit({ type: "stop", reason: "failed", message: "Something went wrong on our side." });
      } finally {
        running -= 1;
        if (open) {
          open = false;
          controller.close();
        }
      }
    },
    cancel() {
      open = false;
      stop.abort();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}

function problem(message: string, status: number): Response {
  return Response.json({ message }, { status });
}
