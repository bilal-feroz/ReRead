import Link from "next/link";

import { Lookup, type LookupProps } from "./Lookup";
import { Wordmark } from "./marks";
import styles from "./header.module.css";

export function Header({ lookup }: { lookup?: LookupProps }) {
  return (
    <header className={styles.header} data-reading={lookup ? true : undefined}>
      <Link href="/" className={styles.home} aria-label="ReRead, start page">
        <Wordmark />
      </Link>
      {lookup ? (
        <div className={styles.lookup}>
          <Lookup {...lookup} compact />
        </div>
      ) : (
        <nav className={styles.nav} aria-label="Main">
          <Link href="/#how">How it works</Link>
          <Link href="/#moved">The numbers</Link>
          <Link href="/#genes">Genes</Link>
          <Link href="/methods">Methods</Link>
        </nav>
      )}
    </header>
  );
}
