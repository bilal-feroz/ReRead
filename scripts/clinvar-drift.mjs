/**
 * How often does ClinVar change its mind?
 *
 * Streams two complete ClinVar releases from NCBI, lines them up by variation
 * ID and counts what happened to every variant in between. Nothing is sampled
 * and nothing large is written to disk: both files are read, unzipped and
 * counted on the fly, one worker each.
 *
 *   npm run data:drift
 *
 * Writes src/data/drift.json           the totals
 *        public/data/drift-genes.json  the same for each gene
 *        public/data/movers.json       every variant that crossed between
 *                                      "uncertain" and "pathogenic", either way
 */

import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { createGunzip } from "node:zlib";

const BASE = "https://ftp.ncbi.nlm.nih.gov/pub/clinvar/tab_delimited";
const RELEASES = {
  then: { url: `${BASE}/archive/2023/variant_summary_2023-01.txt.gz`, label: "January 2023" },
  now: { url: `${BASE}/variant_summary.txt.gz`, label: null },
};

/** Categories, in the order the tables below use. 0 means "not in this release". */
const ABSENT = 0;
const PATHOGENIC = 1;
const UNCERTAIN = 2;
const BENIGN = 3;
const CONFLICTING = 4;
const OTHER = 5;
const NAMES = ["absent", "pathogenic", "uncertain", "benign", "conflicting", "other"];

/** ClinVar variation IDs are small integers; this leaves room to grow. */
const MAX_ID = 12_000_000;

function category(text) {
  const value = text.toLowerCase();
  if (value.includes("conflicting")) return CONFLICTING;
  let pathogenic = false;
  let benign = false;
  let uncertain = false;
  for (const raw of value.split(/[;,/|]/)) {
    const term = raw.trim();
    if (term === "pathogenic" || term === "likely pathogenic") pathogenic = true;
    else if (term === "benign" || term === "likely benign") benign = true;
    else if (term === "uncertain significance") uncertain = true;
  }
  if (Number(pathogenic) + Number(benign) + Number(uncertain) > 1) return CONFLICTING;
  if (pathogenic) return PATHOGENIC;
  if (benign) return BENIGN;
  if (uncertain) return UNCERTAIN;
  return OTHER;
}

function stars(status) {
  if (status.includes("practice guideline")) return 4;
  if (status.includes("expert panel")) return 3;
  if (status.includes("conflicting")) return 1;
  if (status.includes("multiple submitters")) return 2;
  if (status.includes("single submitter")) return 1;
  return 0;
}

/** The gene in the variant's own name, which is the one the variant is described against. */
function geneOf(name, symbols) {
  const named = /^[^(]*\(([A-Za-z0-9-]+)\):/.exec(name);
  if (named) return named[1];
  return symbols.split(/[;,]/)[0].trim();
}

/* -- Worker: read one release --------------------------------------------- */

async function readRelease({ url, keepNames }) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  const lastModified = response.headers.get("last-modified");
  const total = Number(response.headers.get("content-length"));

  const cat = new Uint8Array(new SharedArrayBuffer(MAX_ID));
  const star = new Uint8Array(new SharedArrayBuffer(MAX_ID));
  const geneIndex = new Uint16Array(new SharedArrayBuffer(MAX_ID * 2));
  const genes = [""];
  const geneIds = new Map([["", 0]]);
  /** id → [name, last evaluated], only for categories the mover list needs. */
  const names = [];

  let columns = null;
  let carry = Buffer.alloc(0);
  let rows = 0;
  let bytes = 0;
  let reported = 0;

  const source = Readable.fromWeb(response.body);
  source.on("data", (chunk) => {
    bytes += chunk.length;
    const percent = Math.floor((bytes / total) * 10) * 10;
    if (percent > reported) {
      reported = percent;
      parentPort.postMessage({ progress: percent });
    }
  });

  const handle = (line) => {
    // Byte offsets of each column, so only the ones needed are decoded.
    const starts = [0];
    for (let i = line.indexOf(9); i !== -1; i = line.indexOf(9, i + 1)) starts.push(i + 1);
    const field = (index) =>
      line.toString("utf8", starts[index], index + 1 < starts.length ? starts[index + 1] - 1 : line.length);

    if (!columns) {
      const header = line.toString("utf8").replace(/^#/, "").trim().split("\t");
      const at = (name) => {
        const index = header.indexOf(name);
        if (index === -1) throw new Error(`No column "${name}" in ${url}`);
        return index;
      };
      columns = {
        name: at("Name"),
        gene: at("GeneSymbol"),
        significance: at("ClinicalSignificance"),
        evaluated: at("LastEvaluated"),
        review: at("ReviewStatus"),
        id: at("VariationID"),
      };
      return;
    }

    const id = Number(field(columns.id));
    // One row per assembly: the classification is the same on both, so the first is enough.
    if (!Number.isInteger(id) || id <= 0 || id >= MAX_ID || cat[id] !== ABSENT) return;
    rows += 1;

    const value = category(field(columns.significance));
    cat[id] = value;
    star[id] = stars(field(columns.review));

    const name = field(columns.name);
    const gene = geneOf(name, field(columns.gene));
    let index = geneIds.get(gene);
    if (index === undefined) {
      index = genes.length < 65_535 ? genes.push(gene) - 1 : 0;
      geneIds.set(gene, index);
    }
    geneIndex[id] = index;

    if (keepNames && (value === PATHOGENIC || value === UNCERTAIN)) {
      names.push([id, name, field(columns.evaluated)]);
    }
  };

  for await (const chunk of source.pipe(createGunzip({ chunkSize: 1 << 20 }))) {
    const buffer = carry.length > 0 ? Buffer.concat([carry, chunk]) : chunk;
    let start = 0;
    for (let end = buffer.indexOf(10, start); end !== -1; end = buffer.indexOf(10, start)) {
      if (end > start) handle(buffer.subarray(start, end));
      start = end + 1;
    }
    carry = Buffer.from(buffer.subarray(start));
  }
  if (carry.length > 0) handle(carry);

  return { cat, star, geneIndex, genes, names, rows, lastModified, bytes };
}

/* -- Main: line the two releases up --------------------------------------- */

function run(name, options) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(fileURLToPath(import.meta.url), {
      workerData: options,
      resourceLimits: { maxOldGenerationSizeMb: 4096 },
    });
    worker.on("message", (message) => {
      if (message.progress) console.log(`${name}: ${message.progress}%`);
      else resolve(message);
    });
    worker.on("error", reject);
  });
}

async function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const started = Date.now();
  const [then, now] = await Promise.all([
    run("then", { url: RELEASES.then.url, keepNames: false }),
    run("now", { url: RELEASES.now.url, keepNames: true }),
  ]);

  const matrix = NAMES.map(() => NAMES.map(() => 0));
  /** Uncertain in the first release, split by its star rating then. */
  const byStars = Array.from({ length: 5 }, () => NAMES.map(() => 0));
  const byGene = new Map();
  const totals = { then: NAMES.map(() => 0), now: NAMES.map(() => 0) };

  for (let id = 1; id < MAX_ID; id += 1) {
    const before = then.cat[id];
    const after = now.cat[id];
    if (before === ABSENT && after === ABSENT) continue;
    matrix[before][after] += 1;
    totals.then[before] += before === ABSENT ? 0 : 1;
    totals.now[after] += after === ABSENT ? 0 : 1;
    if (before !== UNCERTAIN) continue;
    byStars[then.star[id]][after] += 1;
    // The gene as named today, so a renamed gene is not counted twice. "-" and descriptions of regions are not genes.
    const gene = after === ABSENT ? then.genes[then.geneIndex[id]] : now.genes[now.geneIndex[id]];
    if (!gene || !/^[A-Z][A-Za-z0-9-]*$/.test(gene)) continue;
    const row = byGene.get(gene) ?? [0, 0, 0, 0, 0];
    row[0] += 1;
    if (after === PATHOGENIC) row[1] += 1;
    else if (after === BENIGN) row[2] += 1;
    else if (after === CONFLICTING) row[3] += 1;
    else if (after === UNCERTAIN) row[4] += 1;
    byGene.set(gene, row);
  }

  const movers = [];
  for (const [id, name, evaluated] of now.names) {
    const before = then.cat[id];
    const after = now.cat[id];
    const up = before === UNCERTAIN && after === PATHOGENIC;
    const down = before === PATHOGENIC && after === UNCERTAIN;
    if (!up && !down) continue;
    const date = new Date(evaluated);
    movers.push([
      id,
      now.genes[now.geneIndex[id]],
      name,
      up ? 1 : -1,
      now.star[id],
      Number.isNaN(date.getTime()) ? null : `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`,
    ]);
  }
  // Strongest review first, then most recent, then by ID so the file is stable.
  movers.sort((a, b) => b[4] - a[4] || String(b[5]).localeCompare(String(a[5])) || a[0] - b[0]);

  const genes = [...byGene]
    .filter(([, row]) => row[0] >= 25)
    .sort((a, b) => b[1][0] - a[1][0] || a[0].localeCompare(b[0]))
    .map(([gene, row]) => [gene, ...row]);

  const released = new Date(now.lastModified);
  const result = {
    about:
      "Every variant in two complete ClinVar releases, matched by variation ID. Rebuild with `npm run data:drift`.",
    then: { release: "2023-01", label: RELEASES.then.label, url: RELEASES.then.url, variants: then.rows },
    now: {
      release: released.toISOString().slice(0, 10),
      label: released.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }),
      url: RELEASES.now.url,
      variants: now.rows,
    },
    categories: NAMES,
    /** matrix[then][now] */
    matrix,
    totals,
    uncertainByStars: byStars,
  };

  mkdirSync(path.join(root, "src/data"), { recursive: true });
  mkdirSync(path.join(root, "public/data"), { recursive: true });
  writeFileSync(path.join(root, "src/data/drift.json"), `${JSON.stringify(result, null, 1)}\n`);
  const genesFile = JSON.stringify({
    then: result.then.release,
    now: result.now.release,
    columns: ["gene", "uncertainThen", "nowPathogenic", "nowBenign", "nowConflicting", "stillUncertain"],
    rows: genes,
  });
  writeFileSync(path.join(root, "public/data/drift-genes.json"), `${genesFile}\n`);
  const moversFile = JSON.stringify({
    then: result.then.release,
    now: result.now.release,
    columns: ["variationId", "gene", "name", "direction", "stars", "evaluated"],
    rows: movers,
  });
  writeFileSync(path.join(root, "public/data/movers.json"), `${moversFile}\n`);

  const u = matrix[UNCERTAIN];
  const known = u.reduce((sum, n) => sum + n, 0);
  console.log(`\nMatched in ${Math.round((Date.now() - started) / 1000)} s`);
  console.log(`then ${then.rows.toLocaleString()} variants, now ${now.rows.toLocaleString()} (${result.now.release})`);
  console.table(Object.fromEntries(NAMES.map((n, i) => [n, Object.fromEntries(NAMES.map((m, j) => [m, matrix[i][j]]))])));
  console.log(`uncertain then: ${known.toLocaleString()}; now pathogenic ${u[PATHOGENIC]}, benign ${u[BENIGN]}, conflicting ${u[CONFLICTING]}`);
  console.log(`movers ${movers.length}, genes ${genes.length}, sha ${createHash("sha1").update(moversFile).digest("hex").slice(0, 10)}`);
}

if (isMainThread) {
  await main();
} else {
  parentPort.postMessage(await readRelease(workerData));
}
