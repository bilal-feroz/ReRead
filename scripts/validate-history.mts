/**
 * Checks the claim everything else rests on: that ReRead's timeline says what
 * ClinVar really said at the time.
 *
 *   npm run data:validate
 *
 * It draws a random sample from ClinVar's own January 2023 archive, half of it
 * from variants whose reading has moved since, asks ReRead what each record
 * said on the day of that release, and compares. The sample is drawn with a
 * fixed seed, so the run can be repeated.
 */

import { createReadStream, writeFileSync } from "node:fs";
import { Readable } from "node:stream";
import { createInterface } from "node:readline";
import { createGunzip } from "node:zlib";

import { periodsOf, readingOn } from "../src/genome/history";
import { bandOf, type Band } from "../src/genome/reading";
import { currentRecords } from "../src/sources/clinvar";

const ARCHIVE = "https://ftp.ncbi.nlm.nih.gov/pub/clinvar/tab_delimited/archive/2023/variant_summary_2023-01.txt.gz";
/** Day the archive's contents were current. */
const RELEASED = "2023-01-05";
const SIZE = 400;
const BATCH = 20;

/** Small seeded generator, so that the same sample is drawn every time. */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

async function* archiveRows(): AsyncGenerator<{ id: string; description: string }> {
  const local = process.argv[2];
  const source = local
    ? createReadStream(local)
    : Readable.fromWeb((await fetch(ARCHIVE)).body as Parameters<typeof Readable.fromWeb>[0]);
  let columns: { id: number; description: number; assembly: number } | null = null;
  for await (const line of createInterface({ input: source.pipe(createGunzip()), crlfDelay: Infinity })) {
    const cells = line.split("\t");
    if (!columns) {
      columns = {
        id: cells.indexOf("VariationID"),
        description: cells.indexOf("ClinicalSignificance"),
        assembly: cells.indexOf("Assembly"),
      };
      continue;
    }
    if (cells[columns.assembly] !== "GRCh38") continue;
    yield { id: cells[columns.id]!, description: cells[columns.description]! };
  }
}

/** Fetches records; a batch that fails is split until every variant has had its own chance. */
async function fetchAll(ids: string[]): Promise<Awaited<ReturnType<typeof currentRecords>>> {
  if (ids.length === 0) return [];
  const found = await currentRecords(ids).catch(() => null);
  if (found && found.length === ids.length) return found;
  if (ids.length === 1) return found ?? [];
  const middle = Math.ceil(ids.length / 2);
  return (await Promise.all([fetchAll(ids.slice(0, middle)), fetchAll(ids.slice(middle))])).flat();
}

const SIDES: readonly Band[] = ["pathogenic", "conflicting", "uncertain", "benign"];

async function main() {
  const { default: movers } = await import("../public/data/movers.json", { with: { type: "json" } });
  const moved = new Set((movers.rows as (string | number)[][]).map((row) => String(row[0])));
  const next = random(20_230_105);
  const pools = { moved: [] as { id: string; description: string }[], any: [] as { id: string; description: string }[] };
  const seen = { moved: 0, any: 0 };

  for await (const row of archiveRows()) {
    if (!SIDES.includes(bandOf(row.description))) continue;
    const pool = moved.has(row.id) ? "moved" : "any";
    seen[pool] += 1;
    if (pools[pool].length < SIZE / 2) pools[pool].push(row);
    else {
      const slot = Math.floor(next() * seen[pool]);
      if (slot < SIZE / 2) pools[pool][slot] = row;
    }
  }

  const sample = [...pools.moved.map((row) => ({ ...row, moved: true })), ...pools.any.map((row) => ({ ...row, moved: false }))];
  const batches = Array.from({ length: Math.ceil(sample.length / BATCH) }, (_, i) => sample.slice(i * BATCH, i * BATCH + BATCH));
  const records = new Map(
    (await Promise.all(batches.map((batch) => fetchAll(batch.map((row) => row.id))))).flat().map((record) => [record.id, record]),
  );

  const misses: object[] = [];
  const tally = { moved: { right: 0, of: 0 }, any: { right: 0, of: 0 } };
  const gone: string[] = [];
  for (const row of sample) {
    const record = records.get(row.id);
    if (!record) {
      gone.push(row.id);
      continue;
    }
    const then = readingOn(periodsOf(record), RELEASED);
    const group = row.moved ? tally.moved : tally.any;
    group.of += 1;
    if (then && then.band === bandOf(row.description)) group.right += 1;
    else misses.push({ id: row.id, archive: row.description, reread: then?.description ?? null, created: record.created, past: record.past });
  }

  const result = {
    run: new Date().toISOString().slice(0, 10),
    archive: ARCHIVE,
    day: RELEASED,
    seed: 20_230_105,
    moved: tally.moved,
    notMoved: tally.any,
    /** Variants whose record ClinVar has since withdrawn or merged into another. */
    gone,
    misses,
  };
  writeFileSync("src/data/validation.json", `${JSON.stringify(result, null, 1)}\n`);
  console.log(JSON.stringify({ ...result, misses: misses.length }, null, 1));
  console.log(misses.slice(0, 12).map((miss) => JSON.stringify(miss)).join("\n"));
}

await main();
