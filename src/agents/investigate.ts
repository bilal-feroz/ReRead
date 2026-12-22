/**
 * Sends the agents out. Each has one job, asks its own sources, and hands back
 * facts as soon as it has them; they run side by side where they can.
 */

import { nameCodon, nameFrameshift, rereadCodon, rereadFrame } from "@/genome/effect";
import { exonsIn, kindOf, sizeOf, type Extent } from "@/genome/extent";
import { dayToCompare, periodsOf } from "@/genome/history";
import { indexOf, LONGEST_DRAWN, placeChange, positionAt, type Locus } from "@/genome/locus";
import { describeLetter, messageDecays, nearestJunction, outsideBy, type KnownModel } from "@/genome/model";
import { genomicName } from "@/genome/place";
import { describeQuery, parseQuery, type Query } from "@/genome/query";
import { capital, chromosome, count, endOfMonth, inMonth, number, onDay } from "@/genome/say";
import { panelReviews } from "@/sources/clingen";
import { pastVersion, sameAccession, search, summaries, type VariantRecord } from "@/sources/clinvar";
import { predict } from "@/sources/ensembl";
import { frequency } from "@/sources/gnomad";
import { SourceError, type SourceName } from "@/sources/http";
import { frequencyUrl } from "@/sources/links";
import { papers } from "@/sources/pubmed";
import { proteinMap } from "@/sources/uniprot";

import { cautionsFor, compose, verdictOf } from "./compose";
import { edit, editorIsOn } from "./editor";
import type { AgentId, Effect, Facts, Past, ReadEvent, Subject } from "./facts";
import { geneNamed, lettersOf, messageOf, type Call } from "./genome";
import { followLabs, hasReading } from "./labs";
import { resolve } from "./resolve";
import { snapshotOf, versionOn } from "./versions";

/** Letters fetched on each side of the change, and how many of them are searched for neighbours. */
const REACH = 66;
const NEARBY = 33;
const MOST_PAPERS = 60;

/** Letters in the DNA of the mitochondria. */
const MITOCHONDRIAL = 16_569;

/** Something is missing, and the reader is told so in these words. */
class Gap extends Error {}

type Emit = (event: ReadEvent) => void;

export async function investigate(
  asked: { text: string; since: string | null },
  emit: Emit,
  signal?: AbortSignal,
): Promise<void> {
  const started = performance.now();
  const today = new Date().toISOString().slice(0, 10);
  const query = parseQuery(asked.text);
  const facts: Partial<Facts> = {};
  let calls = 0;

  const put = <K extends keyof Facts>(key: K, value: Facts[K]) => {
    facts[key] = value;
    emit({ type: "fact", key, value } as ReadEvent);
  };

  const caller =
    (agent: AgentId): Call =>
    async <T>(source: SourceName, what: string, work: () => Promise<T>, url: string | null = null): Promise<T> => {
      const call = (calls += 1);
      const from = performance.now();
      const report = (state: "open" | "ok" | "failed") =>
        emit({ type: "call", call, agent, source, what, url, state, ms: Math.round(performance.now() - from) });
      report("open");
      try {
        const value = await work();
        report("ok");
        return value;
      } catch (error) {
        report("failed");
        throw error;
      }
    };

  /** Runs one agent. A source that fails costs that agent its card, never the whole reading. */
  const send = async (agent: AgentId, note: string, work: (call: Call) => Promise<string>) => {
    emit({ type: "agent", id: agent, state: "working", note });
    try {
      emit({ type: "agent", id: agent, state: "done", note: await work(caller(agent)) });
    } catch (error) {
      if (signal?.aborted) throw error;
      const message = error instanceof SourceError || error instanceof Gap ? error.message : "This part could not be worked out";
      emit({ type: "agent", id: agent, state: "failed", note: message });
    }
  };

  const mode = editorIsOn() ? "claude" : "rules";
  emit({ type: "plan", mode, agents: [{ id: "locate", name: "Where it is", task: "Find the record" }] });
  emit({ type: "agent", id: "locate", state: "working", note: `Looking up ${describeQuery(query) ?? asked.text}` });

  let record: VariantRecord | null = null;
  let subject: Subject;
  try {
    const found = await resolve(query, caller("locate"), signal);
    if (found.kind === "none") {
      emit({ type: "agent", id: "locate", state: "done", note: "No match" });
      emit({ type: "stop", reason: "not-found", message: found.message });
      return;
    }
    if (found.kind === "choices") {
      const { items, main } = found;
      emit({ type: "agent", id: "locate", state: "done", note: `${count(items.length + (main ? 1 : 0), "change")} fit` });
      emit({ type: "choices", asked: describeQuery(query) ?? asked.text, items, main });
      return;
    }
    if (found.kind === "record") {
      record = found.record;
      subject = { ...subjectOf(record), alias: aliasIn(record, query), geneAsked: found.geneAsked };
    } else {
      subject = found.subject;
    }
  } catch (error) {
    if (signal?.aborted) throw error;
    const message = error instanceof SourceError ? error.message : "The lookup failed";
    emit({ type: "agent", id: "locate", state: "failed", note: message });
    emit({ type: "stop", reason: "failed", message: `${message}.` });
    return;
  }

  put("subject", subject);
  const agents = planFor(subject);
  emit({ type: "plan", mode, agents });
  const planned = new Set(agents.map((agent) => agent.id));

  /* Where it is. Several other agents wait for the letters. */
  let model: KnownModel | null = null;
  let locus: Locus | null = null;
  const located = send("locate", "Reading the letters around it", async (call) => {
    const { gene, place, span } = subject;
    if (gene && span?.chr !== "MT") model = await geneNamed(gene, call, signal).catch(() => null);
    if (!place || Math.max(place.ref.length, place.alt.length) > LONGEST_DRAWN) {
      if (!span) return "No exact position on file";
      const extent: Extent = { ...span, bound: span.bound ?? "exact", kind: kindOf(subject.type), model: model?.chr === span.chr ? model : null };
      put("extent", extent);
      const touched = exonsIn(extent);
      if (!touched) return `${capital(chromosome(span.chr))}, ${sizeOf(extent)}`;
      return `${subject.gene}, ${touched[0] === touched[1] ? `exon ${touched[0]}` : `exons ${touched[0]} to ${touched[1]}`}`;
    }
    const strand = model?.strand ?? record?.strand ?? 1;
    const low = Math.max(1, place.position - REACH);
    const high = Math.min(place.chr === "MT" ? MITOCHONDRIAL : Infinity, place.position + place.ref.length - 1 + REACH);
    const start = strand === 1 ? low : high;
    const letters = await lettersOf({ chr: place.chr, strand }, low, high, call, signal);
    const change = placeChange(letters, start, strand, place);
    if (!change) throw new Gap("The letters on file for this change do not match the reference genome");
    locus = { chr: place.chr, strand, start, letters, ...change, model };
    put("locus", locus);
    const at = model ? describeLetter(model, positionAt(locus, locus.at)) : null;
    const single = locus.reference.length === 1 && locus.observed.length === 1;
    if (at?.codon && single) return `${subject.gene}, exon ${at.exon}, codon ${number(at.codon.number)}`;
    if (at?.exon) return `${subject.gene}, exon ${at.exon}`;
    const outside = model ? outsideBy(model, positionAt(locus, locus.at)) : 0;
    if (outside !== 0) return `${outside < 0 ? "Before the start" : "After the end"} of ${gene}`;
    const junction = model ? nearestJunction(model, positionAt(locus, locus.at)) : null;
    return junction ? `${subject.gene}, beside exon ${junction.exon}` : capital(chromosome(place.chr));
  });

  /* What the record said, and the version that was live on the day asked about. */
  let past: Past | null = null;
  const remembered = !record
    ? Promise.resolve()
    : (async () => {
        const known = record!;
        const now = snapshotOf(known);
        const periods = periodsOf(known);
        put("history", { created: known.created, periods, now });
        const { day, chosen }: Pick<Past, "day" | "chosen"> = asked.since
          ? { day: endOfMonth(asked.since, today), chosen: "asked" }
          : dayToCompare(periods, today);
        await send("history", `Finding the version from ${onDay(day)}`, async (call) => {
          past = await pastOn(known, day, chosen, call, signal);
          put("past", past);
          const given = periods.filter(({ band }) => band !== "none").length;
          const readings = given > 0 ? count(given, "reading") : "No reading";
          return past.snapshot
            ? `${readings} since ${inMonth(known.created)}; version ${past.snapshot.version} was live then`
            : `${readings} since ${inMonth(known.created)}`;
        });
        // Without the old version the labs can still be listed as they are today.
        if (!past) {
          past = { day, chosen, snapshot: null, approximate: true, read: [] };
          put("past", past);
        }
      })();

  const reasoned = !record
    ? Promise.resolve()
    : send("reasons", "Comparing what each lab filed", async (call) => {
        const name = subject.transcript && subject.coding ? `${subject.transcript}:${subject.coding}` : null;
        const asking = (what: string, by: Parameters<typeof panelReviews>[0]) =>
          call("ClinGen", what, () => panelReviews(by, signal), "https://erepo.clinicalgenome.org/evrepo/");
        const reviewed = async () => {
          const found = await asking("expert panel reviews", { variation: record!.id });
          return found.length > 0 || !name ? found : asking("reviews under its name", { hgvs: name });
        };
        const [reviews] = await Promise.all([reviewed().catch(() => []), remembered]);
        put("reviews", reviews);
        const rows = followLabs(past?.snapshot ?? null, snapshotOf(record!));
        if (!past?.snapshot) return count(record!.submissions.filter(hasReading).length, "lab filing");
        const joined = rows.filter((row) => row.move === "joined").length;
        const moved = rows.filter((row) => row.move === "moved" && row.before!.band !== row.after!.band).length;
        return joined + moved === 0
          ? "No lab has moved"
          : [joined && `${joined} joined`, moved && `${moved} changed ${moved === 1 ? "its" : "their"} reading`].filter(Boolean).join(", ");
      });

  const worked = !planned.has("effect")
    ? Promise.resolve()
    : send("effect", "Reading the codon and asking the predictors", async (call) => {
        // Ensembl can take half a minute, so what the letters tell is shown without waiting for it.
        const asking = predictionsFor(subject, call, signal);
        const [protein] = await Promise.all([
          subject.gene
            ? call("UniProt", `parts of the ${subject.gene} protein`, () => proteinMap(subject.gene!, signal)).catch(() => null)
            : null,
          located,
        ]);
        const effect: Effect = { predictions: null, protein, codon: null, frame: null, decays: null };
        const placed = model && locus;
        if (model && locus) {
          Object.assign(effect, await rereadGene(model, locus, call, signal));
          put("effect", { ...effect });
        }
        Object.assign(effect, await asking);
        const { predictions, frame } = effect;
        if (!placed && !predictions) throw new Gap(effect.missing ?? "Without the letters around it there is nothing to work from");
        // Without the gene's own letters, Ensembl's account of the codon has to do.
        const codon = (effect.codon ??= frame ? null : (predictions?.codon ?? null));
        put("effect", effect);
        const named = codon ? nameCodon(codon) : frame && shiftsFrame(locus) ? nameFrameshift(frame) : null;
        if (!record && !subject.protein && named) put("subject", (subject = { ...subject, protein: named }));
        if (codon) return codon.from === codon.to ? "The protein stays the same" : `${codon.before} becomes ${codon.after}`;
        if (frame?.swap && !frame.swap.lost && !frame.swap.gained) return "The protein stays the same";
        if (frame) return `The protein changes ${frame.swap ? "at" : "from"} residue ${number(frame.residue)}`;
        return predictions?.consequence ? predictions.consequence.replace(/ variant$/, "") : "Outside the protein code";
      });

  const counted = !planned.has("population")
    ? Promise.resolve()
    : send("population", "Looking for it in the general population", async (call) => {
        const place = subject.place!;
        const found = await call(
          "gnomAD",
          `${place.chr}-${place.position}-${place.ref}-${place.alt}`,
          () => frequency(place, signal),
          frequencyUrl(place),
        );
        put("population", found);
        return found === "absent" ? "Not seen in gnomAD" : `Seen in ${number(found.count)} of ${number(found.total)} copies`;
      });

  const explored = !planned.has("neighbours")
    ? Promise.resolve()
    : send("neighbours", "Listing known changes nearby", async (call) => {
        await located;
        const here = locus;
        if (!here) throw new Gap("The letters around it are missing, so nothing can be placed on them");
        const from = Math.max(0, here.at - NEARBY);
        const to = Math.min(here.letters.length - 1, here.at + Math.max(1, here.reference.length) - 1 + NEARBY);
        const [low, high] = [positionAt(here, from), positionAt(here, to)].sort((a, b) => a - b);
        const term = `${here.chr}[chr] AND ${low}:${high}[chrpos38]`;
        const ids = await call("ClinVar", `changes in ${to - from + 1} letters`, () => search(term, 400, signal), searchUrl(term));
        const found = ids.length === 0 ? [] : await call("ClinVar", `${number(ids.length)} short records`, () => summaries(ids, signal), searchUrl(term));
        const items = found
          .filter((item) => item.id !== subject.id && item.single && item.span && item.span.stop - item.span.start < LONGEST_DRAWN && item.band !== "none")
          .map((item) => {
            const ends = [indexOf(here, item.span!.start), indexOf(here, item.span!.stop)].sort((a, b) => a - b);
            const { id, name, coding, protein, band, stars } = item;
            return { id, name, coding, protein, band, stars, first: ends[0]!, last: ends[1]! };
          })
          .filter((item) => item.last >= from && item.first <= to)
          .sort((a, b) => a.first - b.first);
        put("neighbours", { from, to, total: ids.length, items });
        const harmful = items.filter((item) => item.band === "pathogenic").length;
        return `${number(items.length)} others, ${number(harmful)} harmful`;
      });

  const fetched = !record
    ? Promise.resolve()
    : send("papers", "Collecting the studies the labs cite", async (call) => {
        await Promise.all([remembered, reasoned]);
        const now = snapshotOf(record!);
        const old = new Set(past?.snapshot?.pmids ?? []);
        const all = [...new Set([...now.pmids, ...(facts.reviews ?? []).flatMap((review) => review.pmids)])];
        // New ones first, in case there are more than can be shown.
        const wanted = [...all.filter((id) => !old.has(id)), ...all.filter((id) => old.has(id))].slice(0, MOST_PAPERS);
        const items =
          wanted.length === 0
            ? []
            : await call("PubMed", count(wanted.length, "study", "studies"), () => papers(wanted, signal), `https://pubmed.ncbi.nlm.nih.gov/?term=${wanted.join(",")}`);
        const citedBy = Object.fromEntries(
          items.map((paper) => [paper.id, now.submissions.filter((submission) => submission.pmids.includes(paper.id)).length]),
        );
        put("papers", { total: all.length, items, citedBy });
        const fresh = past?.snapshot ? all.filter((id) => !old.has(id)).length : 0;
        return items.length === 0 ? "None cited" : `${count(all.length, "study", "studies")}, ${number(fresh)} new to the record`;
      });

  const gathered = Promise.all([located, remembered, reasoned, counted, explored, fetched]);

  // The questions and the letter do not wait for the computer predictions, which can be slow and change nothing in them.
  const write = async () => {
    await gathered;
    const day = past?.day ?? today;
    await send("write", mode === "claude" ? "Claude is reading the labs' notes" : "Preparing questions for the clinic", async (call) => {
      if (mode === "claude") {
        const edited = await call("Claude", "the labs' notes", () => edit(facts, day, today, signal), null);
        emit({ type: "edit", edit: edited });
      }
      const questions = compose(facts, day, today).cards.write?.panels[0];
      return questions?.kind === "questions" ? count(questions.items.length, "question") : "Ready";
    });
  };
  const check = async () => {
    await Promise.all([gathered, worked]);
    const day = past?.day ?? today;
    await send("check", "Holding the findings against each other", async () => {
      const verdict = verdictOf(facts, day);
      const rows = facts.history ? followLabs(past?.snapshot ?? null, facts.history.now) : [];
      const cautions = verdict ? cautionsFor(facts, rows, verdict, day, today) : [];
      return cautions.length === 0 ? "Nothing contradicts the reading" : `${count(cautions.length, "caution")}`;
    });
  };
  await Promise.all([write(), check()]);
  emit({ type: "end", ms: Math.round(performance.now() - started) });
}

/** The state of a record on a day, as a fact. */
export async function pastOn(
  record: VariantRecord,
  day: string,
  chosen: Past["chosen"],
  call: (source: SourceName, what: string, work: () => Promise<VariantRecord | null>, url: string) => Promise<VariantRecord | null>,
  signal?: AbortSignal,
): Promise<Past> {
  const { version, updated, created, accession } = record;
  const { snapshot, approximate, read } = await versionOn({ version, updated, created, snapshot: snapshotOf(record) }, day, (wanted) =>
    call(
      "ClinVar",
      `version ${wanted} of ${version}`,
      () => pastVersion(accession, wanted, signal),
      `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=clinvar&rettype=vcv&id=${accession}.${wanted}`,
    ),
  );
  return { day, chosen, snapshot, approximate, read };
}

function subjectOf(record: VariantRecord): Subject {
  const { id, accession, name, gene, geneName, transcript, coding, protein, type, consequence, rsid, place, span } = record;
  return { id, accession, name, gene, geneName, transcript, coding, protein, type, consequence, rsid, place, span };
}

/** The name in the question, when it counts along another transcript than the page does. */
function aliasIn(record: VariantRecord, query: Query): Subject["alias"] {
  if (query.kind !== "change" || query.change === record.coding || query.change === record.protein) return null;
  const name = record.names.find((item) => /^N[MP]_/.test(item) && item.endsWith(`:${query.change}`) && !sameAccession(item, record.transcript));
  return name ? { coding: query.change, transcript: name.split(":")[0]! } : null;
}

/** What the predictors say, or why they say nothing. */
async function predictionsFor(subject: Subject, call: Call, signal?: AbortSignal): Promise<Pick<Effect, "predictions" | "missing">> {
  const { transcript, coding, place } = subject;
  if (!transcript || !coding) return { predictions: null };
  const asking = (what: string, name: string) =>
    call("Ensembl", what, () => predict(name, signal, transcript), "https://www.ensembl.org/Homo_sapiens/Tools/VEP");
  try {
    const predictions = await asking("computer predictions", `${transcript}:${coding}`).catch((error: unknown) => {
      // It knows no names for letters before or after a transcript, only their place.
      if (place && error instanceof SourceError && error.reason === "refused") return asking("predictions for that place", genomicName(place.chr, place));
      throw error;
    });
    // Two versions of a transcript can count their letters differently, so the place has to agree with ClinVar's.
    const elsewhere = predictions?.span && subject.span && !samePlace(predictions.span, subject.span);
    return elsewhere ? { predictions: null, missing: "Ensembl puts this change in another place" } : { predictions };
  } catch (error) {
    return { predictions: null, missing: error instanceof SourceError ? error.message : "Ensembl could not be read" };
  }
}

function shiftsFrame(locus: Locus | null): boolean {
  return locus !== null && (locus.observed.length - locus.reference.length) % 3 !== 0;
}

/** A change inside a repeat can be written at either end of it, so some distance is allowed. */
const REPEAT = 100;

function samePlace(a: NonNullable<Subject["span"]>, b: NonNullable<Subject["span"]>): boolean {
  return a.chr === b.chr && a.start <= b.stop + REPEAT && b.start <= a.stop + REPEAT;
}

function planFor(subject: Subject): { id: AgentId; name: string; task: string }[] {
  const filed = subject.id !== null;
  const small = Boolean(subject.place && Math.max(subject.place.ref.length, subject.place.alt.length) <= LONGEST_DRAWN);
  const nuclear = subject.place?.chr !== "MT";
  const consequence = subject.consequence ?? "";
  const effect = /frameshift|nonsense|stop/i.test(consequence)
    ? "Re-read the protein from the changed letter"
    : /splice/i.test(consequence)
      ? "Check the mark where the message is cut"
      : "Work out what changes in the protein";
  const plan: ({ id: AgentId; name: string; task: string } | false)[] = [
    { id: "locate", name: "Where it is", task: "Find the letter in the genome" },
    filed && { id: "history", name: "What the record said", task: "Go back to the day of the report" },
    filed && { id: "reasons", name: "Why the labs read it this way", task: "Compare every lab, then and now" },
    small && nuclear && { id: "effect", name: "What it does", task: effect },
    small && nuclear && { id: "population", name: "Who carries it", task: `Count it among ${number(807_162)} people` },
    small && { id: "neighbours", name: "What is known next door", task: "Look up every change around it" },
    filed && { id: "papers", name: "What the labs cite", task: "Fetch the studies behind the reading" },
    { id: "check", name: "What doesn't fit", task: "Hold the findings against each other" },
    { id: "write", name: "What to ask", task: "Prepare questions and a letter" },
  ];
  return plan.filter((agent) => agent !== false);
}

/** Reads the gene again with the change in it. */
async function rereadGene(
  model: KnownModel,
  locus: Locus,
  call: Call,
  signal?: AbortSignal,
): Promise<Pick<Effect, "codon" | "frame" | "decays">> {
  const none = { codon: null, frame: null, decays: null };
  // An insertion sits before a letter; at the very end of an exon that letter belongs to the intron.
  const label = /^c\.(\d+)$/.exec(describeLetter(model, positionAt(locus, locus.at)).label)?.[1];
  if (!label) return none;
  const coding = await messageOf(model, call, signal);
  const at = Number(label) - 1;
  if (!coding || coding.slice(at, at + locus.reference.length) !== locus.reference) return none;
  if (locus.reference.length === 1 && locus.observed.length === 1) {
    const codon = rereadCodon(coding, at, locus.observed);
    const stops = codon && codon.to === "*" && codon.from !== "*";
    return { codon, frame: null, decays: stops ? messageDecays(model, (codon.number - 1) * 3) : null };
  }
  const frame = rereadFrame(coding, at, locus.reference, locus.observed);
  const early = frame && frame.untilStop !== null && (!frame.swap || frame.swap.gained.includes("*"));
  return {
    codon: null,
    frame,
    decays: early
      ? messageDecays(model, (frame.residue - 1 + frame.untilStop!) * 3 - (locus.observed.length - locus.reference.length))
      : null,
  };
}

function searchUrl(term: string): string {
  return `https://www.ncbi.nlm.nih.gov/clinvar/?term=${encodeURIComponent(term)}`;
}
