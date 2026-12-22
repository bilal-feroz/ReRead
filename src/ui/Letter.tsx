"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";

import styles from "./letter.module.css";

/** A plain letter on its own page. It exists only while it is being printed. */
export function Letter({ lines, onDone }: { lines: readonly string[]; onDone: () => void }) {
  useEffect(() => {
    document.body.classList.add("print-letter");
    const finish = () => onDone();
    window.addEventListener("afterprint", finish, { once: true });
    window.print();
    return () => {
      window.removeEventListener("afterprint", finish);
      document.body.classList.remove("print-letter");
    };
  }, [onDone]);

  return createPortal(
    <div className={styles.letter} data-letter>
      {lines.map((line, index) => (
        <p key={index}>{line}</p>
      ))}
      <p className={styles.sign}>Name, date of birth and signature</p>
    </div>,
    document.body,
  );
}
