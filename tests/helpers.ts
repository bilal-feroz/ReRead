import { readFileSync } from "node:fs";
import path from "node:path";

import { Reference, type ReferenceIndex } from "@/genome/align";

/** The reference that ships with the app, read from disk instead of the network. */
export function loadReference(): Reference {
  const folder = path.resolve(import.meta.dirname, "../public/data");
  const index = JSON.parse(readFileSync(path.join(folder, "reference.json"), "utf8")) as ReferenceIndex;
  return new Reference(index, new Uint8Array(readFileSync(path.join(folder, "reference.bin"))));
}
