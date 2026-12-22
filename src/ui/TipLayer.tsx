"use client";

/** One tooltip for every mark on the page that carries a `data-tip`. The first line is its title. */

import { useEffect, useState } from "react";

import styles from "./tiplayer.module.css";

interface Shown {
  lines: string[];
  x: number;
  y: number;
  below: boolean;
}

export function TipLayer() {
  const [shown, setShown] = useState<Shown | null>(null);
  useEffect(() => {
    const show = (event: Event) => {
      const mark = (event.target as Element | null)?.closest?.("[data-tip]");
      if (!mark) return setShown(null);
      const box = mark.getBoundingClientRect();
      const below = box.top < 120;
      const x = Math.min(window.innerWidth - 140, Math.max(140, box.left + box.width / 2));
      setShown({ lines: mark.getAttribute("data-tip")!.split("\n"), x, y: below ? box.bottom : box.top, below });
    };
    const hide = () => setShown(null);
    document.addEventListener("pointerover", show);
    document.addEventListener("focusin", show);
    document.addEventListener("focusout", hide);
    window.addEventListener("scroll", hide, { passive: true, capture: true });
    return () => {
      document.removeEventListener("pointerover", show);
      document.removeEventListener("focusin", show);
      document.removeEventListener("focusout", hide);
      window.removeEventListener("scroll", hide, { capture: true });
    };
  }, []);
  if (!shown) return null;
  return (
    <div className={styles.tip} data-below={shown.below || undefined} style={{ left: shown.x, top: shown.y }} aria-hidden>
      {shown.lines.map((line, index) => (
        <p key={index}>{line}</p>
      ))}
    </div>
  );
}
