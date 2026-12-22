import type { AgentId } from "@/agents/facts";

/** What each agent is, in a word. */
export const ROLE: Readonly<Record<AgentId, string>> = {
  locate: "Locator",
  history: "Archivist",
  reasons: "Examiner",
  effect: "Translator",
  population: "Census",
  neighbours: "Surveyor",
  papers: "Librarian",
  check: "Skeptic",
  write: "Scribe",
};
