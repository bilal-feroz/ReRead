/**
 * Draws the 20 amino acids from PubChem's 2D structures (public domain).
 *
 *   npm run data:residues
 *
 * Each one is turned so that its backbone lies along the bottom, nitrogen on
 * the left, and its side chain points up, so that two can be compared at a
 * glance. Hydrogens are left out, as chemists do.
 */

import { writeFileSync } from "node:fs";

const CIDS: Readonly<Record<string, number>> = {
  A: 5950, R: 6322, N: 6267, D: 5960, C: 5862, Q: 5961, E: 33032, G: 750, H: 6274, I: 6306,
  L: 6106, K: 5962, M: 6137, F: 6140, P: 145742, S: 5951, T: 6288, W: 6305, Y: 6057, V: 6287,
};

interface Atom {
  x: number;
  y: number;
  element: string;
}

const url = `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/${Object.values(CIDS).join(",")}/SDF?record_type=2d`;
const response = await fetch(url, { headers: { "User-Agent": "reread/1.0" }, signal: AbortSignal.timeout(30_000) });
if (!response.ok) throw new Error(`PubChem answered ${response.status}`);
const records = (await response.text()).split("$$$$").filter((record) => record.includes("V2000"));
const drawings: Record<string, unknown> = {};

for (const record of records) {
  const lines = record.replace(/\r/g, "").replace(/^\n/, "").split("\n");
  const cid = Number(lines[0]);
  const letter = Object.entries(CIDS).find(([, value]) => value === cid)?.[0];
  const header = lines.findIndex((line) => line.includes("V2000"));
  if (!letter || header < 0) throw new Error(`Unexpected record ${lines[0]}`);
  const atomCount = Number(lines[header]!.slice(0, 3));
  const bondCount = Number(lines[header]!.slice(3, 6));
  const atoms: Atom[] = lines.slice(header + 1, header + 1 + atomCount).map((line) => ({
    x: Number(line.slice(0, 10)),
    y: Number(line.slice(10, 20)),
    element: line.slice(31, 34).trim(),
  }));
  const bonds = lines
    .slice(header + 1 + atomCount, header + 1 + atomCount + bondCount)
    .map((line) => [Number(line.slice(0, 3)) - 1, Number(line.slice(3, 6)) - 1, Number(line.slice(6, 9))] as [number, number, number])
    .filter(([a, b]) => atoms[a]!.element !== "H" && atoms[b]!.element !== "H");
  const near = (index: number) => bonds.filter(([a, b]) => a === index || b === index).map(([a, b, order]) => ({ to: a === index ? b : a, order }));

  // The alpha carbon joins a nitrogen and the carboxyl carbon.
  let backbone: { n: number; ca: number; c: number; o: number[] } | null = null;
  atoms.forEach((atom, index) => {
    if (atom.element !== "C" || backbone) return;
    const neighbours = near(index);
    const n = neighbours.find(({ to }) => atoms[to]!.element === "N");
    const c = neighbours.find(
      ({ to }) => atoms[to]!.element === "C" && near(to).filter((next) => atoms[next.to]!.element === "O").length === 2,
    );
    if (n && c) backbone = { n: n.to, ca: index, c: c.to, o: near(c.to).filter((next) => atoms[next.to]!.element === "O").map((next) => next.to) };
  });
  if (!backbone) throw new Error(`No backbone in ${letter}`);
  const { n, ca, c, o } = backbone as { n: number; ca: number; c: number; o: number[] };
  const side = near(ca).find(({ to }) => to !== n && to !== c)?.to ?? null;

  const origin = atoms[ca]!;
  const middle = { x: (atoms[n]!.x + atoms[c]!.x) / 2 - origin.x, y: (atoms[n]!.y + atoms[c]!.y) / 2 - origin.y };
  const up = side === null ? { x: -middle.x, y: -middle.y } : { x: atoms[side]!.x - origin.x, y: atoms[side]!.y - origin.y };
  const turn = Math.PI / 2 - Math.atan2(up.y, up.x);
  const turned = atoms.map(({ x, y, element }) => {
    const [dx, dy] = [x - origin.x, y - origin.y];
    return { x: dx * Math.cos(turn) - dy * Math.sin(turn), y: dx * Math.sin(turn) + dy * Math.cos(turn), element };
  });
  const mirror = turned[n]!.x > turned[c]!.x ? -1 : 1;

  const kept = atoms.map((atom, index) => ({ atom, index })).filter(({ atom }) => atom.element !== "H").map(({ index }) => index);
  const place = new Map(kept.map((index, order) => [index, order]));
  const isBackbone = new Set([n, ca, c, ...o]);
  drawings[letter] = {
    atoms: kept.map((index) => {
      const { x, y, element } = turned[index]!;
      return [Number((x * mirror).toFixed(3)), Number(y.toFixed(3)), element, isBackbone.has(index) ? 1 : 0];
    }),
    bonds: bonds.map(([a, b, order]) => [place.get(a), place.get(b), order]),
  };
}

const missing = Object.keys(CIDS).filter((letter) => !drawings[letter]);
if (missing.length > 0) throw new Error(`Missing ${missing.join(", ")}`);
writeFileSync("src/data/residues.json", `${JSON.stringify(drawings)}\n`);
console.log(`20 drawings, ${Math.round(JSON.stringify(drawings).length / 1024)} KB`);
