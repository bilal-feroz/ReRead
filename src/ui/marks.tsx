/** The small set of marks ReRead is built from: glaze chips and a proofreader's signs. */

import type { ReactNode } from "react";

import { BAND_LABEL, type Band } from "@/genome/reading";

import styles from "./marks.module.css";

/** A chip of glaze. Shape says the same as colour: square harmful, round harmless, hollow uncertain, split disputed. */
export function Chip({ band, size = 12, label }: { band: Band; size?: number; label?: boolean }) {
  return (
    <>
      <span className={styles.chip} data-band={band} style={{ width: size, height: size }} aria-hidden />
      {label && <span className="sr">{BAND_LABEL[band]}</span>}
    </>
  );
}

/** Struck out by hand: a rule drawn through the words. */
export function Struck({ children, drawn = true }: { children: ReactNode; drawn?: boolean }) {
  return (
    <s className={styles.struck} data-drawn={drawn || undefined}>
      {children}
    </s>
  );
}

/** The sign for "insert this here". */
export function Caret({ size = 14 }: { size?: number }) {
  return (
    <svg className={styles.caret} width={size} height={size * 0.62} viewBox="0 0 16 10" aria-hidden>
      <path d="M1.4 9 8 1.4 14.6 9" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="miter" />
    </svg>
  );
}

/** Dots under words that a proofreader first struck and then let stand. */
export function Stet({ children }: { children: ReactNode }) {
  return <span className={styles.stet}>{children}</span>;
}

/** "Read" with "Re" written in over a caret. */
export function Wordmark() {
  return (
    <span className={styles.wordmark}>
      <span className={styles.insert} aria-hidden>
        <span>Re</span>
        <Caret size={11} />
      </span>
      <span aria-hidden>Read</span>
      <span className="sr">ReRead</span>
    </span>
  );
}
