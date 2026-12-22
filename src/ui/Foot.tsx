/** What ReRead cannot do, and where everything on it comes from. */

import Link from "next/link";

import below from "./below.module.css";
import styles from "./foot.module.css";
import { Wordmark } from "./marks";

const LIMITS = [
  {
    title: "Not a diagnosis",
    text: "ReRead shows what public records say about a variant. What that means for one person depends on their history and their family, and is for a doctor or genetic counsellor to say.",
  },
  {
    title: "Only what is on file",
    text: "ClinVar holds what labs choose to submit. A lab that has changed its mind without filing it does not show up here, and neither does evidence nobody has published.",
  },
  {
    title: "What leaves your browser",
    text: "Pasted DNA never does. The name of a variant is sent to the databases that hold its record. There are no accounts and no trackers.",
  },
];

const SOURCES = [
  { name: "ClinVar", url: "https://www.ncbi.nlm.nih.gov/clinvar/" },
  { name: "ClinGen", url: "https://clinicalgenome.org/" },
  { name: "RefSeq", url: "https://www.ncbi.nlm.nih.gov/refseq/" },
  { name: "gnomAD", url: "https://gnomad.broadinstitute.org/" },
  { name: "Ensembl", url: "https://www.ensembl.org/" },
  { name: "UniProt", url: "https://www.uniprot.org/" },
  { name: "PubMed", url: "https://pubmed.ncbi.nlm.nih.gov/" },
];

export function Limits() {
  return (
    <section className={below.section}>
      <div className={styles.limits}>
        {LIMITS.map((limit) => (
          <div key={limit.title}>
            <h2>{limit.title}</h2>
            <p>{limit.text}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

export function Foot() {
  return (
    <footer className={styles.foot}>
      <Link href="/" className={styles.home} aria-label="ReRead, start page">
        <Wordmark />
      </Link>
      <p>
        Evidence from{" "}
        {SOURCES.map((source, index) => (
          <span key={source.name}>
            {index > 0 && (index === SOURCES.length - 1 ? " and " : ", ")}
            <a href={source.url} target="_blank" rel="noreferrer">
              {source.name}
            </a>
          </span>
        ))}
      </p>
      <nav aria-label="More">
        <Link href="/methods">How it works</Link>
        <a href="https://github.com/bilal-feroz/ReRead" target="_blank" rel="noreferrer">
          Source code
        </a>
      </nav>
    </footer>
  );
}
