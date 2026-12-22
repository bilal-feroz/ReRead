/** Panels that hand something to the reader: what to be careful about, and what to ask. */

import { Printer } from "lucide-react";

import type { Panel } from "@/agents/compose";

import styles from "./panels.module.css";

type Of<K extends Panel["kind"]> = Extract<Panel, { kind: K }>;

export function Cautions({ panel }: { panel: Of<"cautions"> }) {
  return (
    <ul className={styles.cautions}>
      {panel.items.map((item) => (
        <li key={item.title}>
          <h3>{item.title}</h3>
          <p>{item.text}</p>
        </li>
      ))}
    </ul>
  );
}

export function Questions({ panel, onPrint }: { panel: Of<"questions">; onPrint: () => void }) {
  return (
    <div className={styles.panel}>
      <ol className={styles.questions}>
        {panel.items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ol>
      <button type="button" className={styles.action} onClick={onPrint}>
        <Printer size={16} strokeWidth={1.5} aria-hidden />
        Print as a letter
      </button>
    </div>
  );
}
