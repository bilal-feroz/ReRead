import type { Ref } from "react";
import { ArrowRight } from "lucide-react";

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

const SHOWN = 4;

export function Hero({ ref, text, since, place, forgotten, onText, onSince, onAsk, onPoint, onExample, onSample }: HeroProps) {
  return (
    <div ref={ref} className={styles.hero}>
      <div className={styles.words}>
        <h1 className={styles.title}>
          DNA test results can go out of date. <span>Check yours</span>
        </h1>
        <p className={styles.lede}>
          Years ago, a lab may have called a change in your DNA uncertain. Science may know better by now. ReRead shows
          what was said then, what is said today, and why it changed.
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
          <h2>No report at hand? Open a real case</h2>
          <ul>
            {FEATURED.slice(0, SHOWN).map((example) => (
              <li key={example.id}>
                <button
                  type="button"
                  onClick={() => onExample(example)}
                  onPointerEnter={() => onPoint(example)}
                  onPointerLeave={() => onPoint(null)}
                  onFocus={() => onPoint(example)}
                  onBlur={() => onPoint(null)}
                  aria-label={`${example.what}, ${example.gene}. ${inMonth(`${example.since}-01`)}: ${example.was}. Today: ${example.is}`}
                >
                  <span className={styles.name}>
                    {example.what} <span className={`mono ${styles.gene}`}>{example.gene}</span>
                  </span>
                  <span className={styles.move}>
                    <span>
                      <Chip band={example.then} />
                      {example.was}
                    </span>
                    <ArrowRight size={14} strokeWidth={1.75} aria-hidden />
                    <span>
                      <Chip band={example.now} />
                      {example.is}
                    </span>
                  </span>
                </button>
              </li>
            ))}
            <li>
              <button type="button" onClick={onSample}>
                <span className={styles.name}>
                  Raw DNA <span className={`mono ${styles.gene}`}>ACGT</span>
                </span>
                <span className={styles.move}>
                  <span>Paste letters, or try a sample</span>
                </span>
              </button>
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
