# ReRead

**DNA test results can go out of date. ReRead checks yours.**

Years ago, a lab may have called a change in your DNA "uncertain". The report has stayed the same ever since. The science has not. Type in the change, and ReRead shows what labs said then, what they say today, and why it changed.

**Try it: [reread-chi.vercel.app](https://reread-chi.vercel.app)**. No report at hand? Open one of the real cases on the start page.

![The answer for BRCA1 c.5056C>T. The headline says "This result has changed". Below it, "Uncertain" from a report of March 2022 is struck out, and an arrow leads to "Likely harmful" today. A 3D double helix has one red letter. On the right, a mind map: nine questions branch out from the changed letter, each with its answer and a small picture.](docs/reading.jpg)

Made for [GenomeX: Decoding the Blueprint of Life](https://genomex.devpost.com/). ReRead shows what public records say. It is not a diagnosis and not medical advice.

## How to use it

1. **Type the change from your report**, for example `BRCA1 c.5056C>T`, and the month of the report if you know it.
2. **Nine agents check the public records.** Each one answers a single question: What did it say before? Why do labs say so? What does the change do inside a cell? You watch their mind map grow, one branch after another.
3. **See the old answer and today's answer side by side**, with a short summary in plain words. Every line opens to the evidence behind it. At the end there are questions for your clinic and a letter to print.

![The start page: "DNA test results can go out of date. Check yours", a field for the change and the date of the report, and four real cases to open. Beside it, the double helix with one red letter.](docs/start.jpg)

## Why it matters

A genetic test finds a change in your DNA, and a lab decides whether it is harmful, harmless or uncertain. Later more people are tested and more experiments are done, and labs change their minds. The public record is updated. The report in the drawer is not.

We compared two complete copies of ClinVar, the public record where labs file their answers. Of the 665,327 changes that were uncertain in January 2023, **about 1 in 7 is called something else today**:

| December 2026 | Changes | Share |
|---|---:|---:|
| Still uncertain | 565,992 | 85.1% |
| Labs disagree | 67,691 | 10.2% |
| Harmless or likely harmless | 17,472 | 2.6% |
| Harmful or likely harmful | 5,518 | 0.8% |
| Gone, or another kind of answer | 8,654 | 1.3% |

It goes the other way too: 2,141 changes that were called harmful then are uncertain now. Counted per patient the share is larger, because some changes are found in many people. One laboratory later reclassified 24.9% of the uncertain results it had reported [21]. And there is no common rule for who has to look again, or who tells the patient [22, 23].

![A field of 1,000 marks, each standing for 665 changes that were uncertain in January 2023. About 1 in 7 has changed: most of those are now disputed between labs, some are harmless and a few are harmful.](docs/numbers.jpg)

## What you will find

**Colour means one thing.** White is uncertain, red is harmful, blue is harmless, and half black means that labs disagree. The letter in the 3D model, the timeline and the lists all use the same four. Drag the marker along the timeline, and the letter takes the colour it had on that day.

**Plain words first, official words beside them.** "Likely harmful" is what ClinVar calls "Likely pathogenic". ReRead shows both, so nothing gets lost on the way to the clinic.

**The labs' own notes, marked up.** What a lab struck out of its explanation since your report, and what it added. Below that, the rules an expert panel applied, with their weight.

![The question "Why do labs say so?", opened from the map. A lab's note is marked up like a proof: struck-out passages are gone, underlined ones are new. Below, the rules an expert panel applied.](docs/evidence.jpg)

**The change itself, atom by atom.** What happens to the protein, and what five computer models expect from it.

![The helix with its atoms coloured by element, beside the swap from histidine to tyrosine and five computer predictions.](docs/protein.jpg)

**Raw DNA works too.** Paste 20 to 24,000 letters from any of 157 genes often tested for inherited disease. They are compared inside your browser and never sent anywhere.

![311 letters of DNA, recognised as BRCA1 with 2 differences: one harmless, one likely harmful.](docs/dna.jpg)

You can also enter:

| | For example |
|---|---|
| A gene and a change | `BRCA1 c.5056C>T`, `HBB E7V`, `CFTR F508del` |
| An rs number | `rs334` |
| A ClinVar number | `VCV000531444` |
| A place in the genome (GRCh38) | `17-43067626-G-A`, `m.3243A>G` |
| A gene | `PALB2` |

## Is it right?

We tested the two things that matter most.

**Does it get the past right?** ClinVar keeps its monthly releases, so this can be checked. We drew 400 changes at random from the release of January 2023, half of them changes whose answer has moved since. ReRead rebuilt the answer of 5 January 2023 for each from today's record alone, and we compared it with the old file.

| | Agree with the old file |
|---|---|
| Moved since then | 200 of 200 |
| Did not move | 197 of 197 |
| Withdrawn since, could not be checked | 3 |

With no miss in 397, the true error rate in such a half-and-half mix is below 0.8%, with 95% confidence. Repeat it with `npm run data:validate`, which takes about a minute and a half.

**Does it find the right letter?** For 16,332 changes in 157 genes, ReRead worked out the place in the genome from the name alone. It found the place ClinVar has on file for 16,314 of them, including every one of the 8,786 swapped letters. In 17 of the 18 cases that differ, Ensembl puts the name where ReRead does. Another 1,335 lie outside the letters that come with the app and were left out. Repeat it with `npm run data:places`, which takes about nine minutes.

## How it works inside

From here on it gets technical. The official word for a change is a variant, and a reading is the answer a lab files for it.

### Nine agents, one question each

An agent here is a small program with one question to answer and its own sources to ask. They work side by side and hand back facts as soon as they have them. The page is put together from those facts, so a swapped letter, a missing one, a splice site and a change nobody has filed each get a different page. They report on a mind map that builds itself while they read. An agent gets its branch when it sets off, and a light moves to whichever one has news. Every dot on a branch is a real request: hollow while it is out, filled once it is answered, crossed out if no answer came. Point at one to see what was asked and how long it took. The map tells the news one piece at a time so that it can be followed, and it never shows anything before it has happened.

![The mind map half grown. The changed letter of BRCA1 is in the middle, some branches already carry an answer and a small picture, and a white light stands on the agent whose answer is just coming in.](docs/agents.jpg)

| Agent | Job | Asks |
|---|---|---|
| Locator | Finds the variant and the letters around it | ClinVar, RefSeq |
| Archivist | Lays out every reading the record ever had, and opens the version that was live on the day of the report | ClinVar |
| Examiner | Follows each lab from then to now and marks up what changed in its notes | ClinVar, ClinGen |
| Translator | Reads the gene again with the change in it, and collects predictions | RefSeq, Ensembl, UniProt |
| Census | Counts the change among 807,162 people | gnomAD |
| Surveyor | Looks up every change filed on the letters around it | ClinVar |
| Librarian | Fetches the studies the labs cite | PubMed |
| Skeptic | Holds the findings against each other and lists what does not fit | the others |
| Scribe | Prepares the questions and the letter | the others |

### Finding the variant

The same change can carry several names. Reports count its letters along different transcripts, a missing letter in a repeat can be written at either end, and genes get renamed: GBA is GBA1 today. So a name that ClinVar does not know proves nothing. Before ReRead says that nobody has filed a change, it works out where the change lies in the genome and looks for records of exactly that change there.

One name can also mean several changes. ReRead first reads it along the gene's main transcript. Nobody has filed BRCA1 c.1505_1506del there, but along ten other transcripts the same name belongs to c.4958_4959del, which is pathogenic. In such a case ReRead does not choose. It shows both and asks for the transcript printed on the report.

The letters and exons of 157 genes come with the app. For every other gene they are read from RefSeq, or from Ensembl if RefSeq does not answer.

### Going back to the day of the report

A ClinVar record keeps a list of its own former readings, each with the last day it was in place. Laid end to end they give the reading on any day since the record was made, from a single request. The labs' notes from that day sit in old versions of the record, so ReRead searches for the version that was live then and opens it. Many old versions carry a date that was put on them later: one from 2019 can say 2022. In the records we looked at, this stops after 18 March 2022. The filings inside kept their own dates, so versions up to that day are placed by their newest filing.

If the date of the report is not known, ReRead compares today with the last day on which ClinVar stood on another side, or with three years ago if it never did. The timeline then says "Compared with" instead of "Your report".

### Finding what moved it

ReRead pairs each lab's filing from then with its filing now and marks up the two notes like a proofreader. It also lists the evidence codes of the ACMG and AMP guidelines [2] that a note names, and which of them are new. It never applies a rule itself: if no lab or expert panel wrote it down, it is not on the page.

### Pasted DNA stays in the browser

Pasted letters are compared with the reference genome on your own machine: short exact matches vote for a place, and a Smith-Waterman alignment [17] settles every letter. Only the names of the differences are looked up.

### The molecule

Each atom sits where the fibre-diffraction model of B-DNA puts it [20], 36 degrees and 3.38 ångström from one base pair to the next. The surfaces are computed from those atoms once and shipped as meshes: about 70,000 triangles for each base pair in focus. Every frame draws 5.6 million, at a steady 144 frames per second on a laptop with an RTX 3050. When the view comes to rest, 144 exposures from slightly different points on the lens are averaged into one picture with true depth of field and soft shadows, and then drawing stops. Slower machines give up detail step by step, and it still runs without a graphics card.

## What it cannot tell

- What a variant means for one person. That takes a medical and a family history, and a professional who knows both.
- What a lab has concluded but not filed. ClinVar holds only what labs choose to submit.
- Whether the newer reading is right. ReRead shows that it moved, and on what grounds.
- Whether a letter in pasted DNA is a real difference or a reading error. A clinical lab has to confirm it.
- Much about large deletions, repeats and rearrangements. They are shown as a stretch of the gene, not letter by letter.
- How a change behaves together with others. Every variant is read on its own.

## Run it

You need Node 22.12 or newer. No key and no account.

```bash
npm install
npm run dev
```

Then open http://localhost:3000. The examples on the start page are saved copies of readings made on 22 December 2026, labelled as such, and work even when a database is down. Everything else is read live and takes 10 to 40 seconds; the answer itself is there after the first few.

`npm run check` runs the types, the linter and 375 tests. `npm run build` and `npm start` serve the finished site.

Two things are optional. Their settings go into `.env.local`, a copy of `.env.example`:

- `NCBI_API_KEY` raises the limit for ClinVar and PubMed from 3 to 10 requests a second. Worth having for a public site.
- Claude can explain in plain words why a reading moved. Sign in on your own machine and set `REREAD_CLAUDE=on`, or set a key:

```bash
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
```

### Where things are

| Folder | What is in it |
|---|---|
| `src/agents` | The nine agents, what they hand over, and how a page is composed from it |
| `src/genome` | Names, coordinates, alignment, codons and the history of a reading, all without a network |
| `src/sources` | One file per public database, behind one shared rate limiter |
| `src/scene` | The atoms, the sculpting, the porcelain and the camera |
| `src/ui` | The screens |
| `scripts` | Rebuilds every data file in the repository from its public source |

## Use of AI

- **Building it.** ReRead was built with Claude Code, an AI coding assistant by Anthropic. It wrote most of the code and text in this repository, to Bilal Feroz's brief.
- **Inside it.** The nine agents are ordinary programs. By default no language model is involved. If whoever runs ReRead switches Claude on, it reads the labs' notes and explains in plain words why a reading moved. It never decides a reading. Ordinary code checks its text first: a quote has to stand word for word in the note it is credited to, a number has to appear in the facts, and what fails is left out. The card says when Claude wrote it.

## Prior work and credits

ReRead was written from scratch for GenomeX. The idea grew out of [VariantPulse](https://github.com/bilal-feroz/VariantPulse), an earlier project by Bilal Feroz and Awaiz Ahmed. No code was copied from it. What carried over is the question it asked, the rule that a reading is only ever compared by ordinary code and never decided by a language model, and four of the example variants.

The facts come from [ClinVar](https://www.ncbi.nlm.nih.gov/clinvar/) and [PubMed](https://pubmed.ncbi.nlm.nih.gov/) (National Library of Medicine), the [ClinGen](https://clinicalgenome.org/) Evidence Repository, [RefSeq](https://www.ncbi.nlm.nih.gov/refseq/) [24] (NCBI), [gnomAD](https://gnomad.broadinstitute.org/) 4.1, [Ensembl](https://www.ensembl.org/) and [UniProt](https://www.uniprot.org/). None of them endorses ReRead. The predictions by CADD and SpliceAI are free for non-commercial use only.

The atom coordinates are the table of Arnott, Campbell-Smith and Chandrasekaran in the CRC Handbook of Biochemistry and Molecular Biology, third edition, 1976. The amino acid structures are from [PubChem](https://pubchem.ncbi.nlm.nih.gov/). Colours are developed with the [Khronos PBR Neutral](https://github.com/KhronosGroup/ToneMapping/tree/main/PBR_Neutral) tone mapper. The typeface is [Atkinson Hyperlegible Next](https://www.brailleinstitute.org/freefont/) by the Braille Institute, the icons are from [Lucide](https://lucide.dev/), and the 3D view uses [three.js](https://threejs.org/).

## References

1. Landrum MJ, Chitipiralla S, Brown GR, et al. [ClinVar: improvements to accessing data](https://pubmed.ncbi.nlm.nih.gov/31777943/). Nucleic Acids Research, 2020.
2. Richards S, Aziz N, Bale S, et al. [Standards and guidelines for the interpretation of sequence variants (ACMG and AMP)](https://pubmed.ncbi.nlm.nih.gov/25741868/). Genetics in Medicine, 2015.
3. Rehm HL, Berg JS, Brooks LD, et al. [ClinGen: the Clinical Genome Resource](https://pubmed.ncbi.nlm.nih.gov/26014595/). New England Journal of Medicine, 2015.
4. Morales J, Pujar S, Loveland JE, et al. [A joint NCBI and EMBL-EBI transcript set for clinical genomics and research](https://pubmed.ncbi.nlm.nih.gov/35388217/). Nature, 2022.
5. Nagy E, Maquat LE. [A rule for termination-codon position within intron-containing genes](https://pubmed.ncbi.nlm.nih.gov/9644970/). Trends in Biochemical Sciences, 1998.
6. Zamyatnin AA. [Protein volume in solution](https://pubmed.ncbi.nlm.nih.gov/4566650/). Progress in Biophysics and Molecular Biology, 1972.
7. Dyer SC, Austine-Orimoloye O, Azov AG, et al. [Ensembl 2025](https://pubmed.ncbi.nlm.nih.gov/39656687/). Nucleic Acids Research, 2025.
8. McLaren W, Gil L, Hunt SE, et al. [The Ensembl Variant Effect Predictor](https://pubmed.ncbi.nlm.nih.gov/27268795/). Genome Biology, 2016.
9. Cheng J, Novati G, Pan J, et al. [Accurate proteome-wide missense variant effect prediction with AlphaMissense](https://pubmed.ncbi.nlm.nih.gov/37733863/). Science, 2023.
10. Rentzsch P, Schubach M, Shendure J, Kircher M. [CADD-Splice: improving genome-wide variant effect prediction using deep learning-derived splice scores](https://pubmed.ncbi.nlm.nih.gov/33618777/). Genome Medicine, 2021.
11. Pejaver V, Byrne AB, Feng BJ, et al. [Calibration of computational tools for missense variant pathogenicity classification](https://pubmed.ncbi.nlm.nih.gov/36413997/). American Journal of Human Genetics, 2022.
12. Adzhubei IA, Schmidt S, Peshkin L, et al. [A method and server for predicting damaging missense mutations](https://pubmed.ncbi.nlm.nih.gov/20354512/). Nature Methods, 2010.
13. Vaser R, Adusumalli S, Leng SN, et al. [SIFT missense predictions for genomes](https://pubmed.ncbi.nlm.nih.gov/26633127/). Nature Protocols, 2016.
14. Jaganathan K, Kyriazopoulou Panagiotopoulou S, McRae JF, et al. [Predicting splicing from primary sequence with deep learning](https://pubmed.ncbi.nlm.nih.gov/30661751/). Cell, 2019.
15. Chen S, Francioli LC, Goodrich JK, et al. [A genomic mutational constraint map using variation in 76,156 human genomes](https://pubmed.ncbi.nlm.nih.gov/38057664/). Nature, 2024.
16. UniProt Consortium. [UniProt: the Universal Protein Knowledgebase in 2025](https://pubmed.ncbi.nlm.nih.gov/39552041/). Nucleic Acids Research, 2025.
17. Smith TF, Waterman MS. [Identification of common molecular subsequences](https://pubmed.ncbi.nlm.nih.gov/7265238/). Journal of Molecular Biology, 1981.
18. den Dunnen JT, Dalgleish R, Maglott DR, et al. [HGVS recommendations for the description of sequence variants: 2016 update](https://pubmed.ncbi.nlm.nih.gov/26931183/). Human Mutation, 2016.
19. 1000 Genomes Project Consortium. [A global reference for human genetic variation](https://pubmed.ncbi.nlm.nih.gov/26432245/). Nature, 2015.
20. Arnott S, Hukins DWL. [Optimised parameters for A-DNA and B-DNA](https://pubmed.ncbi.nlm.nih.gov/5040245/). Biochemical and Biophysical Research Communications, 1972.
21. Mersch J, Brown N, Pirzadeh-Miller S, et al. [Prevalence of variant reclassification following hereditary cancer genetic testing](https://pubmed.ncbi.nlm.nih.gov/30264118/). JAMA, 2018.
22. David KL, Best RG, Brenman LM, et al. [Patient re-contact after revision of genomic test results: points to consider (ACMG)](https://pubmed.ncbi.nlm.nih.gov/30578420/). Genetics in Medicine, 2019.
23. Deignan JL, Chung WK, Kearney HM, et al. [Points to consider in the reevaluation and reanalysis of genomic test results (ACMG)](https://pubmed.ncbi.nlm.nih.gov/31015575/). Genetics in Medicine, 2019.
24. Goldfarb T, Kodali VK, Pujar S, et al. [NCBI RefSeq: reference sequence standards through 25 years of curation and annotation](https://pubmed.ncbi.nlm.nih.gov/39526381/). Nucleic Acids Research, 2025.
