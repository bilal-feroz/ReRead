/**
 * One polite way out to the public databases: a rate limit per host, a time
 * limit per request, another try after a hiccup, and a short memory so that
 * asking twice does not fetch twice.
 */

export type SourceName =
  | "ClinVar"
  | "ClinGen"
  | "RefSeq"
  | "Ensembl"
  | "gnomAD"
  | "PubMed"
  | "UniProt"
  | "Claude";

export class SourceError extends Error {
  constructor(
    readonly source: SourceName,
    readonly reason: "timeout" | "busy" | "refused" | "unreachable" | "unreadable",
    detail?: string,
    /** What the source itself said about it, if anything. */
    readonly said = "",
  ) {
    super(
      {
        timeout: `${source} did not answer in time`,
        busy: `${source} is limiting requests right now`,
        refused: `${source} could not answer this request`,
        unreachable: `${source} could not be reached`,
        unreadable: `${source} answered in a form ReRead does not understand`,
      }[reason] + (detail ? ` (${detail})` : ""),
    );
    this.name = "SourceError";
  }
}

/** Spaces requests out, caps how many are open at once, and falls silent when a source asks for it. */
class Gate {
  private next = 0;
  private quiet = 0;
  private open = 0;
  private readonly waiting: (() => void)[] = [];

  constructor(
    private readonly spacing: number,
    private readonly limit: number,
  ) {}

  async enter(): Promise<() => void> {
    while (this.open >= this.limit) await new Promise<void>((resolve) => this.waiting.push(resolve));
    this.open += 1;
    do {
      const now = Date.now();
      const start = Math.max(now, this.next, this.quiet);
      this.next = start + this.spacing;
      if (start > now) await pause(start - now);
    } while (Date.now() < this.quiet);
    return () => {
      this.open -= 1;
      this.waiting.shift()?.();
    };
  }

  /** Nobody goes for a while: a source that turned one request away would turn the others away too. */
  rest(ms: number): void {
    this.quiet = Math.max(this.quiet, Date.now() + ms);
  }
}

interface Remembered {
  until: number;
  body: Promise<string>;
}

/** Each route can be given its own copy of this module, but the limits have to hold for all of them together. */
const shared = ((globalThis as { __rereadSources?: { gates: Map<string, Gate>; memory: Map<string, Remembered> } }).__rereadSources ??= {
  gates: new Map(),
  memory: new Map(),
});
const { gates, memory } = shared;
const MEMORY_LIMIT = 240;

/** NCBI allows three requests a second, or ten with a (free) key. */
function gateFor(url: URL): Gate {
  const ncbi = url.hostname.endsWith("ncbi.nlm.nih.gov");
  const name = ncbi ? "ncbi" : url.hostname;
  let gate = gates.get(name);
  if (!gate) {
    gate = !ncbi ? new Gate(70, 6) : process.env.NCBI_API_KEY ? new Gate(115, 8) : new Gate(380, 5);
    gates.set(name, gate);
  }
  return gate;
}

export interface Ask {
  source: SourceName;
  url: string;
  body?: string;
  /** Milliseconds the source may take to answer, all tries together. */
  timeout?: number;
  retries?: number;
  /** Seconds to remember a good answer. */
  keep?: number;
  signal?: AbortSignal;
}

/** Fetches text. Throws a `SourceError` that says in plain words what went wrong. */
export async function ask(request: Ask): Promise<string> {
  const key = request.url + (request.body ?? "");
  const known = memory.get(key);
  if (known && known.until > Date.now()) {
    memory.delete(key);
    memory.set(key, known);
    return known.body;
  }
  const body = fetchText(request);
  memory.set(key, { until: Date.now() + (request.keep ?? 600) * 1000, body });
  if (memory.size > MEMORY_LIMIT) memory.delete(memory.keys().next().value!);
  body.catch(() => {
    if (memory.get(key)?.body === body) memory.delete(key);
  });
  return body;
}

export async function askJson<T>(request: Ask): Promise<T> {
  const text = await ask(request);
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new SourceError(request.source, "unreadable");
  }
}

/** How often a request that was turned away for haste is tried again. */
const PATIENCE = 3;

/** With less time than this left, another try is not worth making. */
const TOO_SHORT = 1000;

async function fetchText({ source, url, body, timeout = 12_000, retries = 1, signal }: Ask): Promise<string> {
  const target = new URL(url);
  const gate = gateFor(target);
  if (target.hostname === "eutils.ncbi.nlm.nih.gov" && process.env.NCBI_API_KEY) {
    target.searchParams.set("api_key", process.env.NCBI_API_KEY);
  }
  let left = timeout;
  let hiccups = 0;
  let refusals = 0;
  for (;;) {
    signal?.throwIfAborted();
    const leave = await gate.enter();
    const began = Date.now();
    const again = () => hiccups <= retries && left - (Date.now() - began) > TOO_SHORT;
    try {
      const response = await fetch(target, {
        method: body ? "POST" : "GET",
        body,
        headers: {
          Accept: "application/json, text/xml, */*",
          "User-Agent": "reread/1.0",
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(left)]) : AbortSignal.timeout(left),
        cache: "no-store",
      });
      if (response.ok) return await response.text();
      if (response.status === 429) {
        refusals += 1;
        if (refusals > PATIENCE) throw new SourceError(source, "busy");
        const asked = Number(response.headers.get("retry-after")) * 1000;
        gate.rest(Math.min(5000, asked > 0 ? asked : 600 * 2 ** refusals));
        continue;
      }
      hiccups += 1;
      if (response.status < 500 || !again()) {
        const said = await response.text().catch(() => "");
        throw new SourceError(source, "refused", `status ${response.status}`, said.slice(0, 500));
      }
    } catch (error) {
      if (signal?.aborted || error instanceof SourceError) throw error;
      // A source that was silent for the whole limit will rarely answer the second time.
      if ((error as Error).name === "TimeoutError") throw new SourceError(source, "timeout");
      hiccups += 1;
      if (!again()) throw new SourceError(source, "unreachable");
    } finally {
      left -= Date.now() - began;
      leave();
    }
    await pause(500 * hiccups);
  }
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
