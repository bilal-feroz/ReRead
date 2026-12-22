"use client";

import { useEffect, useState } from "react";

import type { AgentId } from "@/agents/facts";

/** The card in the middle of the window, or null at the top of the page and on narrow screens. */
export function useActiveCard(cards: number): AgentId | null {
  const [active, setActive] = useState<AgentId | null>(null);
  useEffect(() => {
    if (cards === 0) return;
    const inView = new Set<AgentId>();
    const update = () => setActive(window.scrollY < 80 ? null : ([...inView].at(-1) ?? null));
    const watch = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).dataset.card as AgentId;
          inView.delete(id);
          if (entry.isIntersecting) inView.add(id);
        }
        update();
      },
      { rootMargin: "-38% 0px -52% 0px" },
    );
    for (const element of document.querySelectorAll("[data-card]")) watch.observe(element);
    window.addEventListener("scroll", update, { passive: true });
    return () => {
      watch.disconnect();
      window.removeEventListener("scroll", update);
    };
  }, [cards]);
  return active;
}
