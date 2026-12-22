/** A change has to be found under whatever name ClinVar files it, and nothing else may be shown in its place. */
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Call } from "@/agents/genome";
import { resolve } from "@/agents/resolve";
import { parseQuery } from "@/genome/query";
import * as clinvar from "@/sources/clinvar";
import type { Summary, VariantRecord } from "@/sources/clinvar";

interface Entry extends Summary {
  /** Every name the full record lists. */
  names: string[];
  /** Words the text search finds it by, though they are about another change. */
  mentions: string[];
}
const { shelf, opened } = vi.hoisted(() => ({ shelf: [] as Entry[], opened: [] as string[] }));

vi.mock("@/sources/clinvar", async (original) => {
  const record = ({ id, name, gene, transcript, coding, protein, names }: Entry) =>
    ({ id, name, gene, transcript, coding, protein, names }) as unknown as VariantRecord;
  const open = (ids: readonly string[]) => {
    opened.push(...ids);
    return shelf.filter((entry) => ids.includes(entry.id)).map(record);
  };
  return {
    ...(await original<typeof import("@/sources/clinvar")>()),
    /** Finds words anywhere in a record, or records at a place, as ClinVar does. */
    search: async (term: string) => {
      const place = /^(\w+)\[chr\] AND (\d+)(?::(\d+))?\[chrpos38\]$/.exec(term);
      if (place) {
        const [low, high] = [Number(place[2]), Number(place[3] ?? place[2])];
        return shelf.filter(({ span }) => span && span.chr === place[1] && span.start <= high && span.stop >= low).map((entry) => entry.id);
      }
      const [, gene, words] = /^(?:(\w+)\[gene\] AND )?"?([^"]+)"?$/.exec(term)!;
      return shelf
        .filter((entry) => (!gene || entry.gene === gene) && [entry.name, ...entry.names, ...entry.rsids, ...entry.mentions].some((text) => text.includes(words!)))
        .map((entry) => entry.id);
    },
    summaries: async (ids: readonly string[]) => shelf.filter((entry) => ids.includes(entry.id)),
    currentRecord: async (id: string) => open([id])[0] ?? null,
    currentRecords: async (ids: readonly string[]) => open(ids),
  };
});
vi.mock("@/sources/refseq", async (original) => ({
  ...(await original<typeof import("@/sources/refseq")>()),
  geneModel: async (gene: string) =>
    gene === "GBA" || gene === "GBA1"
      ? { gene: "GBA1", transcript: "NM_000157.4", ensembl: "", chr: "1", strand: -1, exons: [[1, 9000]], cds: [1, 9000] }
      : null,
}));

function entry(id: string, name: string, more: Partial<Entry> = {}): Entry {
  const [, transcript = null, gene = null, coding = null, protein = null] =
    /^(N[MR]_[\d.]+)\((\w+)\):(\S+)(?: \((p\..+)\))?$/.exec(name) ?? [];
  const { spdi } = more;
  const span = spdi ? { chr: "17", start: spdi.position, stop: spdi.position + Math.max(0, spdi.ref.length - 1) } : null;
  return {
    id, name, gene, transcript, coding, protein, type: "", description: "Pathogenic", band: "pathogenic", stars: 1,
    single: true, rsids: [], span, spdi: null, names: [], mentions: [], ...more,
  };
}
const together = (id: string, name: string, more: Partial<Entry>) => entry(id, name, { single: false, ...more });

const call: Call = async (_source, _what, work) => work();
async function look(text: string): Promise<string> {
  const answer = await resolve(parseQuery(text), call);
  if (answer.kind === "record") return answer.record.id;
  if (answer.kind === "choices") return answer.items.map((item) => item.id).join(" or ");
  return answer.kind === "unfiled" ? "unfiled" : answer.message;
}
beforeEach(() => {
  shelf.length = 0;
  opened.length = 0;
});

describe("a change filed in ClinVar", () => {
  it("is found under another transcript's name, past the combinations it is part of", async () => {
    shelf.push(
      together("1", "G6PD A- ", { gene: "G6PD", mentions: ["c.563C>T"] }),
      together("2", "NM_001360016.2(G6PD):c.[563C>T;1311C>T]", { gene: "G6PD", mentions: ["c.563C>T"] }),
      entry("100057", "NM_000402.4(G6PD):c.653C>T (p.Ser218Phe)", { names: ["NM_000402.4:c.653C>T", "NM_001360016.2:c.563C>T"] }),
    );
    expect(await look("G6PD c.563C>T")).toBe("100057");
    expect(await look("NM_000402.4:c.653C>T")).toBe("100057");
  });

  it("is not confused with a record that only mentions its name", async () => {
    shelf.push(
      entry("481238", "NM_000051.4(ATM):c.5186T>C (p.Leu1729Pro)", { mentions: ["c.7271T>G"] }),
      entry("3047", "NM_000051.4(ATM):c.496+5G>A", { mentions: ["c.7271T>G"] }),
      entry("3023", "NM_000051.4(ATM):c.7271T>G (p.Val2424Gly)", { rsids: ["rs28904921"] }),
    );
    expect(await look("ATM c.7271T>G")).toBe("3023");
    shelf.pop();
    expect(await look("ATM c.7271T>G")).toBe("unfiled");
  });

  it("is found by its dbSNP number only if the number is its own", async () => {
    shelf.push(
      together("226007", "NM_000130.5(F5):c.1601=", { rsids: ["rs6025"] }),
      entry("1940", "NM_198578.4(LRRK2):c.6055G>A", { rsids: ["rs34637584"], mentions: ["rs6025"] }),
      entry("642", "NM_000130.5(F5):c.1601G>A (p.Arg534Gln)", { rsids: ["rs6025"] }),
    );
    expect(await look("rs6025")).toBe("642");
    expect(await look("rs34637584")).toBe("1940");
    expect(await look("rs99")).toBe("ClinVar has nothing filed under rs99.");
  });

  it("is found by its place when no name fits", async () => {
    // ClinVar writes a change inside a repeat with the whole repeat.
    shelf.push(
      entry("17677", "NM_007294.4(BRCA1):c.5382insC", { spdi: { position: 43057063, ref: "GGGG", alt: "GGGGG" } }),
      entry("9", "NM_007294.4(BRCA1):c.5267del", { spdi: { position: 43057063, ref: "GGGG", alt: "GGG" } }),
    );
    expect(await look("BRCA1 c.5266dup")).toBe("17677");
    expect(await look("17-43057062-T-TG")).toBe("17677");
    expect(await look("chr17:43057065 G>GG")).toBe("17677");
  });

  it("is found by a protein name that cuts a frameshift short, but not by a similar one", async () => {
    shelf.push(
      entry("17662", "NM_007294.4(BRCA1):c.68_69del (p.Glu23ValfsTer17)", { mentions: ["p.Glu23fs"] }),
      entry("8", "NM_007294.4(BRCA1):c.67G>C (p.Glu23Gln)", { mentions: ["p.Glu23fs", "p.Glu23Ter"] }),
    );
    expect(await look("BRCA1 p.Glu23fs")).toBe("17662");
    expect(await look("BRCA1 p.Glu23Ter")).toContain("nothing filed for BRCA1 p.Glu23Ter");
  });

  it("is found by a name the gene no longer has", async () => {
    shelf.push(entry("4290", "NM_000157.4(GBA1):c.1226A>G (p.Asn409Ser)"));
    const answer = await resolve(parseQuery("GBA c.1226A>G"), call);
    expect(answer).toMatchObject({ kind: "record", record: { id: "4290" }, geneAsked: "GBA" });
    const plain = await resolve(parseQuery("GBA1 c.1226A>G"), call);
    expect(plain.kind === "record" && plain.geneAsked).toBeUndefined();
  });

  it("is offered as a choice when several records are about it", async () => {
    shelf.push(entry("1", "NM_007294.4(BRCA1):c.5056C>T (p.His1686Tyr)"), entry("2", "NM_007294.4(BRCA1):c.5056C>T (p.His1686Tyr)"));
    expect(await look("BRCA1 c.5056C>T")).toBe("1 or 2");
    expect(opened).toEqual([]);
  });
});

describe("a name that means one change on the main transcript and another elsewhere", () => {
  // Real: nobody has filed the first two, and along lesser transcripts of BRCA1 their names belong to other changes.
  const elsewhere = (id: string, name: string, ...names: string[]) => shelf.push(entry(id, name, { names }));
  const ask = async (text: string) => resolve(parseQuery(text), call);

  it("is never read as the other change without asking", async () => {
    elsewhere("1", "NM_007294.4(BRCA1):c.4958_4959del (p.Val1653fs)", "NM_007294.4:c.4958_4959del", "NM_001408461.1:c.1505_1506del", "NM_001408462.1:c.1505_1506del");
    const answer = await ask("BRCA1 c.1505_1506del");
    expect(answer).toMatchObject({
      kind: "choices",
      main: { gene: "BRCA1", transcript: "NM_007294.4", change: "c.1505_1506del" },
      items: [{ id: "1", coding: "c.4958_4959del", along: ["NM_001408461.1", "NM_001408462.1"] }],
    });
    expect(await look("NM_007294.4(BRCA1):c.1505_1506del")).toBe("unfiled");
    expect(await look("NM_001408461.1(BRCA1):c.1505_1506del")).toBe("1");
  });

  it("is the other change when the main transcript has another letter there", async () => {
    elsewhere("1", "NM_007294.4(BRCA1):c.5084T>A (p.Phe1695Tyr)", "NM_001407968.1:c.1506T>A", "NM_001407968.1:c.1505T>A");
    expect((await ask("BRCA1 c.1505T>A")).kind).toBe("choices");
    expect(await look("BRCA1 c.1506T>A")).toBe("1");
  });

  it("is told apart by the amino acid when it names the protein", async () => {
    elsewhere("1", "NM_007294.4(BRCA1):c.5000A>G (p.Lys1667Arg)", "NP_009225.1:p.Lys1667Arg", "NP_001394837.1:p.His1686Arg", "NP_001394837.1:p.Lys1686Arg");
    expect(await ask("BRCA1 p.H1686R")).toMatchObject({ kind: "choices", main: { change: "p.His1686Arg" }, items: [{ along: ["NP_001394837.1"] }] });
    expect(await look("BRCA1 p.K1686R")).toBe("1");
  });

  it("is settled by a record that names the main transcript itself", async () => {
    // ClinVar titles this one after a longer transcript than the main one.
    shelf.push(entry("100057", "NM_000402.4(G6PD):c.653C>T (p.Ser218Phe)", { names: ["NP_000393.4:p.Ser218Phe", "NP_001346945.1:p.Ser188Phe"] }));
    vi.spyOn(clinvar, "currentRecords").mockResolvedValueOnce([
      { id: "100057", transcript: "NM_001360016.2", coding: "c.563C>T", protein: "p.Ser188Phe", names: shelf[0]!.names } as VariantRecord,
    ]);
    expect(await look("G6PD S188F")).toBe("100057");
  });
});

describe("a change nobody has filed", () => {
  it("is placed on the forward strand, whichever way its gene is read", async () => {
    const place = async (text: string) => {
      const answer = await resolve(parseQuery(text), call);
      return answer.kind === "unfiled" ? answer.subject : null;
    };
    expect(await place("BRCA1 c.5056C>T")).toMatchObject({
      id: null,
      name: "NM_007294.4(BRCA1):c.5056C>T",
      type: "single nucleotide variant",
      place: { chr: "17", position: 43067626, ref: "G", alt: "A" },
      span: { chr: "17", start: 43067626, stop: 43067626 },
    });
    expect(await place("BRCA1 c.68_69del")).toMatchObject({
      type: "small change",
      place: { chr: "17", position: 43124027, ref: "ACT", alt: "A" },
      span: { chr: "17", start: 43124027, stop: 43124029 },
    });
  });

  it("is not looked up on a transcript that counts its letters otherwise", async () => {
    shelf.push(entry("100057", "NM_000402.4(G6PD):c.653C>T (p.Ser218Phe)", { names: ["NM_001360016.2:c.563C>T"] }));
    expect(await look("NM_001360016.2(G6PD):c.653C>T")).toMatch(/^G6PD has [AGT] at c\.653, not C\./);
  });
});
