"use client";

import { useLayoutEffect, useState, useSyncExternalStore, type RefObject } from "react";

/** Width of an element, known before the first paint and kept up to date. */
export function useWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => setWidth(element.clientWidth);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(element);
    return () => watch.disconnect();
  }, [ref]);
  return width;
}

const listen = (notify: () => void) => {
  window.addEventListener("resize", notify);
  return () => window.removeEventListener("resize", notify);
};

/** Size of the window as "1440x900", so that it only changes when the size does. */
export function useViewport(): { width: number; height: number } {
  const size = useSyncExternalStore(
    listen,
    () => `${window.innerWidth}x${window.innerHeight}`,
    () => "1440x900",
  );
  const [width, height] = size.split("x").map(Number) as [number, number];
  return { width, height };
}
