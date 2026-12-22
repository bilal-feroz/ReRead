"use client";

import { useRef, type ReactNode } from "react";

import { useWidth } from "../useWidth";

/** An SVG drawn at the size it is shown, so that its text keeps its size on every screen. */
export function Drawing({ height, label, children }: { height: number; label: string; children: (width: number) => ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const width = useWidth(box);
  return (
    <div ref={box}>
      <svg width="100%" height={height} role="img" aria-label={label} style={{ display: "block", overflow: "visible" }}>
        {width > 0 && children(width)}
      </svg>
    </div>
  );
}
