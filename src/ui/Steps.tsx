/** The whole idea in three steps, each drawn with the marks the reading itself uses. */

import { ArrowRight } from "lucide-react";

import below from "./below.module.css";
import { branchOf, LINE } from "./branches";
import { Chip, Struck } from "./marks";
import styles from "./steps.module.css";

/** The mind map in small: which side each of the nine branches grows to, and how many requests ran along it in the saved reading of BRCA1 c.5056C>T. */
const BRANCHES: readonly (readonly [way: -1 | 1, requests: number])[] = [[-1, 11], [-1, 1], [-1, 1], [-1, 0], [1, 3], [1, 2], [1, 1], [1, 2], [1, 0]];
const SMALL = { width: 520, height: 200, hub: { x: 260, y: 100, r: 40 }, reach: 150 };

function SmallMap() {
  const { width, height, hub, reach } = SMALL;
  const tree = { width, height, hub, twigs: [], narrow: false };
  const placed = BRANCHES.map(([way, requests], index) => {
    const side = BRANCHES.filter(([other]) => other === way).length;
    const at = BRANCHES.slice(0, index).filter(([other]) => other === way).length;
    const line = hub.y + (at - (side - 1) / 2) * (height / 5);
    const twig = { id: "locate" as const, way, x: way === 1 ? width - reach : 0, y: line - LINE, width: reach, height: 0, picture: 0 };
    return { way, requests, line, body: branchOf(tree, twig).body };
  });
  return (
    <svg className={styles.map} viewBox={`0 0 ${width} ${height}`} width={width * 0.52} height={height * 0.52}>
      {placed.map(({ way, requests, line, body }, index) => (
        <g key={index}>
          <path d={body} />
          {Array.from({ length: requests }, (_, dot) => (
            <circle key={dot} cx={(way === 1 ? width - reach : reach) + way * (6 + dot * 12)} cy={line} r={4.4} />
          ))}
        </g>
      ))}
      <circle cx={hub.x} cy={hub.y} r={hub.r} />
      <rect x={hub.x - 16} y={hub.y - 18} width={32} height={36} rx={6} />
      <text x={hub.x} y={hub.y + 9} textAnchor="middle">
        T
      </text>
    </svg>
  );
}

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
            <SmallMap />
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
