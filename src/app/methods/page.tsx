import type { Metadata } from "next";
import type { ReactNode } from "react";

import drift from "@/data/drift.json";
import places from "@/data/places.json";
import { WORKS, type WorkId } from "@/data/references";
import validation from "@/data/validation.json";
import { number, onDay } from "@/genome/say";
import below from "@/ui/below.module.css";
import { Foot } from "@/ui/Foot";
import { Header } from "@/ui/Header";

import styles from "./methods.module.css";

export const metadata: Metadata = {
  title: "Methods",
  description: "Where ReRead gets its facts, how it rebuilds the past, how that was tested, and what it cannot tell.",
};

const ORDER = Object.keys(WORKS) as WorkId[];

/** Numbered marks that lead to the list at the end. */
function Cite({ works }: { works: WorkId[] }) {
  return (
    <sup className={styles.cite}>
      {works.map((work, index) => (
        <span key={work}>
          {index > 0 && ", "}
          <a href={`#${work}`} aria-label={`Reference ${ORDER.indexOf(work) + 1}`}>
            {ORDER.indexOf(work) + 1}
          </a>
        </span>
      ))}
    </sup>
  );
}

const AGENTS: readonly { name: string; job: string; asks: string }[] = [
  { name: "Locator", job: "Finds the variant and the letters around it", asks: "ClinVar, RefSeq" },
  { name: "Archivist", job: "Lays out every reading the record ever had and opens the version that was live on the day of the report", asks: "ClinVar" },
  { name: "Examiner", job: "Follows each lab from then to now and marks up what changed in its notes", asks: "ClinVar, ClinGen" },
  { name: "Translator", job: "Reads the gene again with the change in it, and collects predictions", asks: "RefSeq, Ensembl, UniProt" },
  { name: "Census", job: "Counts the change among 807,162 people", asks: "gnomAD" },
  { name: "Surveyor", job: "Looks up every change filed on the letters around it", asks: "ClinVar" },
  { name: "Librarian", job: "Fetches the studies the labs cite", asks: "PubMed" },
  { name: "Skeptic", job: "Holds the findings against each other and lists what does not fit", asks: "The other agents" },
  { name: "Scribe", job: "Prepares questions for the clinic and a letter to send", asks: "The other agents" },
];

const checked = validation.moved.of + validation.notMoved.of;
const right = validation.moved.right + validation.notMoved.right;

const named = places.swaps.of + places.others.of;
const placed = places.swaps.right + places.others.right;
const backed = places.differ.filter(({ ensembl }) => ensembl === "ReRead").length;

const SECTIONS: readonly { id: string; title: string; body: ReactNode }[] = [
  {
    id: "agents",
    title: "Nine agents, one job each",
    body: (
      <>
        <p>
          An agent here is a small program with one question to answer and its own sources to ask. They work side by side
          and hand back facts as soon as they have them. The page is put together from those facts on your side, so it looks
          different for a splice site, a missing letter or a change nobody has filed.
        </p>
        <p>
          Their mind map grows as they read, and a light moves to whichever agent has news. Every dot on a branch is a real
          request: hollow while it is out, filled once it is answered, crossed out if no answer came. When several answers
          come in at once, the map tells them one after another, so that they can be followed.
        </p>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Agent</th>
              <th scope="col">Job</th>
              <th scope="col">Asks</th>
            </tr>
          </thead>
          <tbody>
            {AGENTS.map((agent) => (
              <tr key={agent.name}>
                <th scope="row">{agent.name}</th>
                <td>{agent.job}</td>
                <td>{agent.asks}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </>
    ),
  },
  {
    id: "finding",
    title: "Finding the variant",
    body: (
      <>
        <p>
          The same change can carry several names. Reports count its letters along different transcripts, a missing letter
          in a repeat can be written at either end, and genes get renamed: GBA is GBA1 today. So a name that ClinVar does
          not know proves nothing. Before ReRead says that nobody has filed a change, it works out where the change lies in
          the genome and looks for records of exactly that change there.
        </p>
        <p>
          One name can also mean several changes. ReRead first reads it along the gene&apos;s main transcript. Nobody has
          filed BRCA1 c.1505_1506del there, but along ten other transcripts the same name belongs to c.4958_4959del, which
          is pathogenic. In such a case ReRead does not choose. It shows both and asks for the transcript printed on the
          report.
        </p>
        <p>
          The letters and exons of 157 genes come with the page. For every other gene they are read from RefSeq
          <Cite works={["refseq"]} />, or from Ensembl if RefSeq does not answer.
        </p>
        <p>
          We tested this with {number(named)} changes in those 157 genes that ClinVar has both a name and a place for.
          From the name alone, ReRead found the same place for {number(placed)}, among them{" "}
          {places.swaps.right === places.swaps.of ? "every one" : number(places.swaps.right)} of the{" "}
          {number(places.swaps.of)} swapped letters. In {backed} of the {places.differ.length} cases that differ, Ensembl
          puts the name where ReRead does. Another {number(places.beyond)} lie outside the letters that come with the page
          and were left out. The test was last run on {onDay(places.run)} and can be repeated with{" "}
          <code>npm run data:places</code>.
        </p>
      </>
    ),
  },
  {
    id: "past",
    title: "Going back to the day of the report",
    body: (
      <>
        <p>
          A ClinVar record
          <Cite works={["clinvar"]} /> keeps a list of its own former readings, each with the last day it was in place. Laid
          end to end they give the reading on any day since the record was made.
        </p>
        <p>
          The evidence behind a past reading is harder to get. It sits in old versions of the record. Versions carry their
          own dates, so ReRead searches for the one that was live on the day and opens it. ClinVar can no longer serve some
          early versions of busy records. Then the nearest one it can serve is used, and the page says so.
        </p>
        <p>
          Many old versions carry a date that was put on them later: one from 2019 can say 2022. In the records we looked at,
          this stops after 18 March 2022. The filings inside kept their own dates, so ReRead places versions up to that day by
          their newest filing. A filing that was withdrawn around the day of the report can then be missed.
        </p>
        <p>
          Without a date, ReRead compares today with the last day on which ClinVar stood on another side, or with three years
          ago if it never did.
        </p>
      </>
    ),
  },
  {
    id: "moved-it",
    title: "Finding what moved it",
    body: (
      <>
        <p>
          Each lab files its answer, called a reading here, with a note that explains it. ReRead pairs each lab&apos;s filing from then with its
          filing now and marks up the two notes the way a proofreader would: what was struck out, what was written in. It
          also lists the evidence codes of the ACMG and AMP guidelines
          <Cite works={["acmg"]} /> that a note names, and which of them are new. Where a ClinGen expert panel has reviewed
          the variant
          <Cite works={["clingen"]} />, the rules it applied are shown with their weight.
        </p>
        <p>ReRead never applies a rule itself. If no lab wrote it down, it is not on the page.</p>
      </>
    ),
  },
  {
    id: "effect",
    title: "What the change does",
    body: (
      <>
        <p>
          The effect on the protein is worked out from the letters of the gene&apos;s MANE Select transcript
          <Cite works={["mane"]} />, codon by codon. A new stop that lies more than about 50 letters before the last exon
          junction usually means that the cell destroys the message, so little or no protein is made
          <Cite works={["decay"]} />. The amino acids are drawn from their structures, with volumes measured in solution
          <Cite works={["volumes"]} />.
        </p>
        <p>
          Computer predictions come from Ensembl
          <Cite works={["ensembl", "vep"]} />. The limits are the ones their authors or ClinGen recommend. Between them, a
          prediction counts as undecided.
        </p>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Predictor</th>
              <th scope="col">Points to harm</th>
              <th scope="col">Points to no effect</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">
                AlphaMissense
                <Cite works={["alphamissense"]} />
              </th>
              <td>above 0.564</td>
              <td>below 0.34</td>
            </tr>
            <tr>
              <th scope="row">
                CADD
                <Cite works={["cadd", "calibration"]} />
              </th>
              <td>25.3 or more</td>
              <td>22.7 or less</td>
            </tr>
            <tr>
              <th scope="row">
                PolyPhen-2
                <Cite works={["polyphen"]} />
              </th>
              <td>above 0.908</td>
              <td>0.446 or less</td>
            </tr>
            <tr>
              <th scope="row">
                SIFT
                <Cite works={["sift"]} />
              </th>
              <td>below 0.05</td>
              <td>0.05 or more</td>
            </tr>
            <tr>
              <th scope="row">
                SpliceAI
                <Cite works={["spliceai"]} />
              </th>
              <td>0.5 or more</td>
              <td>below 0.2</td>
            </tr>
          </tbody>
        </table>
        <p>
          How common a change is comes from gnomAD
          <Cite works={["gnomad"]} />, and the parts of a protein from UniProt
          <Cite works={["uniprot"]} />. A prediction is weak evidence, and no reading on this site is changed by one.
        </p>
      </>
    ),
  },
  {
    id: "dna",
    title: "Reading pasted DNA",
    body: (
      <>
        <p>
          The letters of 157 genes that are often tested for inherited disease come with the page, taken from the GRCh38
          reference genome. Pasted DNA is compared with them inside the browser, on both strands and in two forms: the gene
          as it stands in the genome, and the message a cell makes from it, with the introns cut out. Short exact matches
          vote for a place. A Smith-Waterman alignment
          <Cite works={["alignment"]} /> around that place then settles every letter.
        </p>
        <p>
          Differences are named by the HGVS rules
          <Cite works={["hgvs"]} />, and only those names are looked up. Any two people differ in millions of letters, and a
          typical genome differs from the reference at 4.1 to 5.0 million places
          <Cite works={["genomes"]} />, so a difference by itself means nothing yet.
        </p>
      </>
    ),
  },
  {
    id: "molecule",
    title: "The molecule",
    body: (
      <>
        <p>
          Nothing in the helix is drawn by eye. Each atom sits where the fibre-diffraction model of B-DNA puts it
          <Cite works={["helix"]} />: 36 degrees and 3.38 ångström from one base pair to the next. The backbone and the
          bases are smooth surfaces computed from those atoms, and the letters are the real ones around the variant. Press
          Show atoms to see the atoms themselves.
        </p>
        <p>
          It is still a model at rest. Real DNA bends, moves and is wrapped around proteins, and one changed letter hardly
          alters its shape. The colour stands for a reading. Under a microscope there would be nothing to see.
        </p>
      </>
    ),
  },
  {
    id: "test",
    title: "Does it get the past right?",
    body: (
      <>
        <p>
          This can be tested, because ClinVar keeps its complete monthly releases. We drew 400 variants at random from the
          release of January 2023, half of them variants whose reading has moved since. ReRead then rebuilt the reading of{" "}
          {onDay(validation.day)} for each from today&apos;s record alone, without seeing the old file.
        </p>
        <dl className={styles.results}>
          <div>
            <dt>Moved since then</dt>
            <dd>
              {validation.moved.right} of {validation.moved.of}
            </dd>
          </div>
          <div>
            <dt>Did not move</dt>
            <dd>
              {validation.notMoved.right} of {validation.notMoved.of}
            </dd>
          </div>
          <div>
            <dt>Withdrawn, could not be checked</dt>
            <dd>{validation.gone.length}</dd>
          </div>
        </dl>
        <p>
          {right === checked
            ? `All ${checked} agree with the old file. With no miss in ${checked}, the true error rate is below ${(300 / checked).toFixed(1)}% with 95% confidence.`
            : `${right} of ${checked} agree with the old file.`}{" "}
          The test was last run on {onDay(validation.run)} and can be repeated with <code>npm run data:validate</code>.
        </p>
      </>
    ),
  },
  {
    id: "study",
    title: "How often readings move",
    body: (
      <>
        <p>
          The study on the start page lines up two complete ClinVar releases by variation number: {drift.then.label} with{" "}
          {number(drift.then.variants)} variants and {drift.now.label} with {number(drift.now.variants)}. Nothing is
          sampled. Pathogenic and likely pathogenic count as one side, benign and likely benign as the other. A record that
          carries both, or that ClinVar marks as conflicting, counts as “labs disagree”.
        </p>
        <p>
          It shows that readings move, not that the newer one is right. A move to “labs disagree” often means that one more
          lab filed its view. Counted per person the share is larger, because some variants are found in many people: one
          laboratory later reclassified 24.9% of the uncertain results it had reported
          <Cite works={["mersch"]} />. And there is no common rule for who has to look again, or who tells the patient
          <Cite works={["recontact", "reevaluation"]} />.
        </p>
      </>
    ),
  },
  {
    id: "claude",
    title: "Where a language model is used",
    body: (
      <>
        <p>
          By default, nowhere. Whoever runs ReRead can add a key for Claude, a language model by Anthropic. Claude then
          reads the labs&apos; notes and explains in plain words why the reading moved. It never decides a reading.
        </p>
        <p>
          Its text is checked by ordinary code before anyone sees it. A quote has to stand word for word in the note it is
          credited to, a number has to appear in the facts, and a reading the record never had is not let through. What
          fails is left out. The card says when Claude wrote it.
        </p>
      </>
    ),
  },
  {
    id: "limits",
    title: "What it cannot tell",
    body: (
      <ul className={styles.list}>
        <li>What a variant means for one person. That takes a medical and a family history, and a professional who knows both.</li>
        <li>What a lab has concluded but not filed. ClinVar holds only what labs choose to submit.</li>
        <li>Anything about large deletions, repeats or rearrangements beyond what the record says. They are shown as a stretch of the gene, not letter by letter.</li>
        <li>Whether a letter in pasted DNA is a real difference or a reading error. A clinical lab has to confirm it.</li>
        <li>How a change behaves together with others. Every variant is read on its own.</li>
      </ul>
    ),
  },
];

export default function Methods() {
  return (
    <div className={styles.page}>
      <Header />
      <main className={styles.main}>
        <header className={styles.head}>
          <h1>How ReRead works</h1>
          <p>
            ReRead answers one question. Has the reading of this change in DNA moved since the report was written, and what
            moved it? Everything it says comes from a public record and can be followed back to it.
          </p>
        </header>
        <nav className={styles.contents} aria-label="On this page">
          <ol>
            {SECTIONS.map((section) => (
              <li key={section.id}>
                <a href={`#${section.id}`}>{section.title}</a>
              </li>
            ))}
            <li>
              <a href="#references">References</a>
            </li>
          </ol>
        </nav>
        <article className={styles.article}>
          {SECTIONS.map((section) => (
            <section key={section.id} id={section.id}>
              <h2>{section.title}</h2>
              {section.body}
            </section>
          ))}
          <section id="references">
            <h2>References</h2>
            <ol className={styles.references}>
              {ORDER.map((id) => (
                <li key={id} id={id}>
                  {WORKS[id].authors}{" "}
                  <a href={WORKS[id].url} target="_blank" rel="noreferrer" className={below.link}>
                    {WORKS[id].title}
                  </a>
                  . {WORKS[id].where}
                </li>
              ))}
            </ol>
            <p>
              Live data: ClinVar, PubMed and RefSeq (National Library of Medicine), ClinGen Evidence Repository, gnomAD 4.1,
              Ensembl and UniProt. The atom coordinates are the table of Arnott, Campbell-Smith and Chandrasekaran in the CRC
              Handbook of Biochemistry and Molecular Biology, third edition, 1976. The amino acid structures are from
              PubChem.
            </p>
          </section>
        </article>
      </main>
      <Foot />
    </div>
  );
}
