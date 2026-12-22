import type { Ref } from "react";

import { FEATURED, type Featured } from "@/data/featured";
import type { Query } from "@/genome/query";
import { inMonth } from "@/genome/say";

import styles from "./hero.module.css";
import { Lookup } from "./Lookup";
import { Chip } from "./marks";

export interface HeroProps {
  ref: Ref<HTMLDivElement>;
  text: string;
  since: string | null;
  place: string | null;
  /** The address was that of pasted DNA, which is never kept. */
  forgotten: boolean;
  onText: (text: string) => void;
  onSince: (since: string | null) => void;
  onAsk: (query: Query, text: string) => void;
  onPoint: (example: Featured | null) => void;
  onExample: (example: Featured) => void;
  onSample: () => void;
}

export function Hero({ ref, text, since, place, forgotten, onText, onSince, onAsk, onPoint, onExample, onSample }: HeroProps) {
  return (
    <div ref={ref} className={styles.hero}>
      <div className={styles.words}>
        <h1 className={styles.title}>Your DNA stays the same. What it means can change</h1>
        <p className={styles.lede}>
          Enter the variant from an old genetic report. ReRead finds what science said about it that day, what it says
          now, and which evidence moved it.
        </p>
        <Lookup
          text={text}
          since={since}
          onText={onText}
          onSince={onSince}
          onAsk={onAsk}
          place={place}
          idle={forgotten ? "Pasted DNA is never stored, so it is gone from here. Paste it again to see it" : undefined}
        />
        <div className={styles.examples}>
          <h2>Or open a real one</h2>
          <ul>
            {FEATURED.map((example) => (
              <li key={example.id}>
                <button
                  type="button"
                  onClick={() => onExample(example)}
                  onPointerEnter={() => onPoint(example)}
                  onPointerLeave={() => onPoint(null)}
                  onFocus={() => onPoint(example)}
                  onBlur={() => onPoint(null)}
                  aria-label={`${example.label}: ${example.story}. Report from ${inMonth(`${example.since}-01`)}`}
                >
                  <span className={styles.name}>{example.label}</span>
                  <span className={styles.moves}>
                    <Chip band={example.then} />
                    <Chip band={example.now} />
                  </span>
                  <span className={styles.story}>{example.story}</span>
                </button>
              </li>
            ))}
            <li>
              <button type="button" onClick={onSample}>
                <span className={styles.name}>Raw DNA, a sample</span>
                <span className={`mono ${styles.raw}`} aria-hidden>
                  ACGT
                </span>
                <span className={styles.story}>Two letters differ. Do they matter?</span>
              </button>
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
