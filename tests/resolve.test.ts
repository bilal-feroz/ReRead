/** Names that cannot be right are turned down with the reason, from the bundled genome alone. */
import { describe, expect, it, vi } from "vitest";

import type { Call } from "@/agents/genome";
import { resolve } from "@/agents/resolve";
import { parseQuery } from "@/genome/query";

vi.mock("@/sources/clinvar", async (original) => ({
  ...(await original<typeof import("@/sources/clinvar")>()),
  search: async () => [],
}));

const asked: string[] = [];
const call: Call = async (source, _what, work) => {
  asked.push(source);
  return work();
};

describe("a name that does not fit its gene", () => {
  it.each([
    ["BRCA1 c.5056A>G", "BRCA1 has C at c.5056, not A."],
    ["BRCA1 c.99999A>G", "BRCA1 has no letter c.99999. Its protein code ends at c.5592."],
    ["CFTR c.9000_9002del", "CFTR has no letter c.9000. Its protein code ends at c.4443."],
    ["MYBPC3 c.26-2C>G", "MYBPC3 has A at c.26-2, not C."],
  ])("%s", async (text, reason) => {
    asked.length = 0;
    const answer = await resolve(parseQuery(text), call);
    expect(answer.kind).toBe("none");
    expect(answer.kind === "none" && answer.message).toContain(reason);
    expect(asked).toEqual(["ClinVar"]);
  });
});
