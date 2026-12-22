/** Panels about other people and other changes: who carries this one, and what is known around it. */

import type { Panel } from "@/agents/compose";
import type { Neighbour } from "@/agents/facts";
import { BAND_LABEL, type Band } from "@/genome/reading";
import { count, list, number, oneIn } from "@/genome/say";

import { Chip } from "../marks";
import { Drawing } from "./Drawing";
import styles from "./panels.module.css";

type Of<K extends Panel["kind"]> = Extract<Panel, { kind: K }>;

/* -- Who carries it -------------------------------------------------------- */

export function People({ panel }: { panel: Of<"people"> }) {
  const { ancestries } = panel.frequency;
  const seen = ancestries.filter((item) => item.count > 0).sort((a, b) => b.count / b.total - a.count / a.total);
  const none = ancestries.filter((item) => item.count === 0 && item.id !== "remaining").map((item) => item.label);
  const most = Math.max(...seen.map((item) => item.count / item.total));
  return (
    <figure className={styles.panel}>
      <figcaption className={styles.caption}>Share of gene copies that carry it, by ancestry</figcaption>
      <table className={styles.people}>
        <thead className="sr">
          <tr>
            <th scope="col">Ancestry</th>
            <th scope="col">Share</th>
            <th scope="col">One in</th>
          </tr>
        </thead>
        <tbody>
          {seen.map((item) => (
            <tr key={item.id} data-tip={`${item.label}\n${number(item.count)} of ${number(item.total)} gene copies`}>
              <th scope="row">{item.label}</th>
              <td>
                <i style={{ width: `max(2px, ${((100 * item.count) / item.total / most).toFixed(1)}%)` }} />
              </td>
              <td>{oneIn(item.count, item.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {none.length > 0 && <p className={styles.key}>Not seen in people of {list(none)} ancestry</p>}
    </figure>
  );
}

/* -- What is known next door ----------------------------------------------- */

const ORDER: readonly Band[] = ["pathogenic", "conflicting", "uncertain", "benign"];
const MARK = 5;
const PITCH = 7;

export function Nearby({ panel, onPick }: { panel: Of<"nearby">; onPick: (text: string) => void }) {
  const { neighbours, same } = panel;
  const short = neighbours.items.filter((item) => item.last - item.first <= 2 && ORDER.includes(item.band));
  const columns = new Map<number, Neighbour[]>();
  for (const item of short) {
    const middle = Math.round((item.first + item.last) / 2);
    columns.set(middle, [...(columns.get(middle) ?? []), item]);
  }
  for (const items of columns.values()) items.sort((a, b) => ORDER.indexOf(a.band) - ORDER.indexOf(b.band));
  const tallest = Math.max(1, ...[...columns.values()].map((items) => items.length));
  const counts = ORDER.map((band) => ({ band, count: neighbours.items.filter((item) => item.band === band).length }));
  const { from, to } = neighbours;
  const height = tallest * PITCH + 26;
  return (
    <figure className={styles.panel}>
      <Drawing height={height} label={`Known changes letter by letter: ${counts.map((item) => `${item.count} ${BAND_LABEL[item.band].toLowerCase()}`).join(", ")}.`}>
        {(width) => {
          const step = width / (to - from + 1);
          const x = (index: number) => (index - from + 0.5) * step;
          const middle = (from + to) / 2;
          return (
            <>
              {[...columns].map(([index, items]) => (
                <g key={index} transform={`translate(${x(index)} ${height - 26})`}>
                  {items.map((item, level) => (
                    <Mark key={item.id} band={item.band} y={-level * PITCH - PITCH / 2} />
                  ))}
                  <rect
                    className={styles.hit}
                    x={-step / 2}
                    y={-tallest * PITCH}
                    width={step}
                    height={tallest * PITCH + 8}
                    data-tip={`${count(items.length, "known change")} here\n${items
                      .slice(0, 6)
                      .map((item) => `${item.protein ?? item.coding ?? item.name}, ${BAND_LABEL[item.band].toLowerCase()}`)
                      .join("\n")}${items.length > 6 ? `\nand ${items.length - 6} more` : ""}`}
                  />
                </g>
              ))}
              <line x1={0} x2={width} y1={height - 25.5} y2={height - 25.5} className={styles.rule} />
              <path className={styles.pointer} d={`M${x(middle) - 5} ${height - 14} L${x(middle)} ${height - 21} L${x(middle) + 5} ${height - 14}`} />
              <text x={x(middle)} y={height} textAnchor="middle" className={styles.strong}>
                This change
              </text>
              <text x={0} y={height} className={styles.faint}>
                {number(Math.round(middle - from))} letters before
              </text>
              <text x={width} y={height} textAnchor="end" className={styles.faint}>
                {number(Math.round(to - middle))} letters after
              </text>
            </>
          );
        }}
      </Drawing>
      <ul className={styles.legend}>
        {counts.map(({ band, count: amount }) => (
          <li key={band}>
            <Chip band={band} size={11} />
            {BAND_LABEL[band]} <span>{number(amount)}</span>
          </li>
        ))}
      </ul>
      {same.length > 0 && (
        <div className={styles.same}>
          <p className={styles.caption}>Same amino acid</p>
          <ul className={styles.rows}>
            {same.map((item) => (
              <li key={item.id}>
                <button type="button" onClick={() => onPick(`VCV${item.id.padStart(9, "0")}`)}>
                  <Chip band={item.band} />
                  <span className="mono">{item.protein ?? item.coding}</span>
                  <span className={styles.quiet}>
                    {BAND_LABEL[item.band]}, {count(item.stars, "star")}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </figure>
  );
}

/** The same shapes as the chips: square harmful, round harmless, hollow uncertain, split disputed. */
function Mark({ band, y }: { band: Band; y: number }) {
  const half = MARK / 2;
  switch (band) {
    case "pathogenic":
      return <rect x={-half} y={y - half} width={MARK} height={MARK} rx={1} fill="var(--harm)" />;
    case "benign":
      return <circle cx={0} cy={y} r={half + 0.2} fill="var(--harmless)" />;
    case "conflicting":
      return (
        <>
          <rect x={-half} y={y - half} width={MARK} height={MARK} rx={1} fill="var(--uncertain)" stroke="var(--dispute)" />
          <path d={`M${-half} ${y + half} V${y - half} H${half} Z`} fill="var(--dispute)" />
        </>
      );
    default:
      return <rect x={-half + 0.5} y={y - half + 0.5} width={MARK - 1} height={MARK - 1} rx={1} fill="var(--uncertain)" stroke="#6b6f72" />;
  }
}
