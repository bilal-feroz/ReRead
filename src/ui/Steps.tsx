/** The whole idea in three steps, each drawn with the marks the reading itself uses. */

import { ArrowRight } from "lucide-react";

import below from "./below.module.css";
import { Chip, Struck } from "./marks";
import styles from "./steps.module.css";

/** When each of the nine agents set off and how long it took, from the saved reading of BRCA1 c.5056C>T. */
const LANES: readonly (readonly [number, number])[] = [[0, 8], [8, 88], [8, 88], [8, 27], [8, 7], [8, 25], [8, 92], [96, 2], [98, 2]];

export function Steps() {
  return (
    <section id="how" className={below.section}>
      <h2 className={below.title}>How it works</h2>
      <ol className={styles.steps}>
        <li>
          <div className={styles.figure} aria-hidden>
            <span className={`mono ${styles.change}`}>
              BRCA1 c.5056<Struck>C</Struck>
              <ArrowRight size={18} strokeWidth={1.75} />
              <b>T</b>
            </span>
          </div>
          <h3>Type the change from your report</h3>
          <p>
            A genetic report names the exact letters that differ. This one says that in the gene BRCA1, a C has become a T.
            Raw DNA works too.
          </p>
        </li>
        <li>
          <div className={styles.figure} aria-hidden>
            <span className={styles.lanes}>
              {LANES.map(([left, width], index) => (
                <i key={index} style={{ marginLeft: `${left}%`, width: `${width}%` }} />
              ))}
            </span>
          </div>
          <h3>Nine agents check the public records</h3>
          <p>
            Each one answers a single question. What did labs say then? What do they say now? Who changed their mind? What does
            the change do inside a cell?
          </p>
        </li>
        <li>
          <div className={styles.figure} aria-hidden>
            <span className={styles.answer}>
              <Chip band="uncertain" size={16} />
              <Struck>Uncertain</Struck>
              <ArrowRight size={18} strokeWidth={1.75} />
              <Chip band="pathogenic" size={16} />
              <b>Likely harmful</b>
            </span>
          </div>
          <h3>See what changed, and why</h3>
          <p>
            You get the old answer, today’s answer and the evidence between them, with questions to take to your clinic and
            a letter you can print.
          </p>
        </li>
      </ol>
    </section>
  );
}
