/**
 * Sculpts the five pieces every helix is assembled from and writes them where
 * the page can load them.
 *
 *   npm run data:sculptures
 *
 * The first file holds two lighter versions, enough to show the helix at once.
 * The second holds the finest, which replaces them near the point of interest.
 */

import { writeFileSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";

import { pack, type PieceName } from "../src/scene/pack";
import { sculptBackbone, sculptBase, type Sculpture } from "../src/scene/sculpt";

const FILES: { file: string; details: { detail: number; step: number }[] }[] = [
  { file: "helix.bin", details: [{ detail: 2, step: 0.27 }, { detail: 1, step: 0.17 }] },
  { file: "helix-fine.bin", details: [{ detail: 0, step: 0.105 }] },
];

const only = process.argv[2];
for (const { file, details } of FILES) {
  if (only && only !== file) continue;
  const pieces: { name: PieceName; detail: number; sculpture: Sculpture }[] = [];
  for (const { detail, step } of details) {
    pieces.push({ name: "backbone", detail, sculpture: sculptBackbone(step) });
    for (const base of ["A", "C", "G", "T"] as const) {
      pieces.push({ name: base, detail, sculpture: sculptBase(base, step) });
    }
  }
  const bytes = pack(pieces);
  writeFileSync(path.join("public/scene", file), bytes);
  const summary = pieces.map((p) => `${p.name}${p.detail}:${p.sculpture.index.length / 3}`).join(" ");
  console.log(`${file} ${(bytes.length / 1024).toFixed(0)} KB (${(gzipSync(bytes).length / 1024).toFixed(0)} KB gzipped)  triangles ${summary}`);
}
