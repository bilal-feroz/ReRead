"use client";

import { useLayoutEffect, useState, type RefObject } from "react";

export interface Room {
  top: number;
  bottom: number;
}

/** The free stretch between the first and the last child of an element that covers the window. */
export function useRoom(ref: RefObject<HTMLElement | null>): Room | null {
  const [room, setRoom] = useState<Room | null>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => {
      const [first, last] = [element.firstElementChild, element.lastElementChild];
      if (!first || !last) return;
      const top = Math.round(first.getBoundingClientRect().bottom);
      const bottom = Math.round(first === last ? element.getBoundingClientRect().bottom - 124 : last.getBoundingClientRect().top);
      setRoom((known) => (known?.top === top && known.bottom === bottom ? known : { top, bottom }));
    };
    const size = new ResizeObserver(measure);
    const watch = () => {
      size.disconnect();
      size.observe(element);
      for (const child of element.children) size.observe(child);
      measure();
    };
    const children = new MutationObserver(watch);
    children.observe(element, { childList: true });
    watch();
    return () => {
      size.disconnect();
      children.disconnect();
    };
  }, [ref]);
  return room;
}
