import { expect, it } from "vitest";

import { DESCRIBED, knownFor } from "@/data/genes-in-words";

import { loadReference } from "./helpers";

it("describes every gene that comes with the app, once each, and no other", () => {
  expect([...DESCRIBED].sort()).toEqual(loadReference().index.genes.map((gene) => gene.gene).sort());
  expect(knownFor("BRCA1")).toBe("breast and ovarian cancer");
  expect(knownFor("NOT-A-GENE")).toBeNull();
});
