/**
 * Runs the agents on every featured variant and keeps what they found, with
 * the time each thing happened, in public/readings. The letters around each
 * variant also go into src/data/featured-loci.json, so that the start page can
 * show them without waiting for anything.
 *
 *   npm run data:archive            all of them
 *   npm run data:archive -- 531444  only some
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

import type { Facts, ReadEvent, Timed } from "../src/agents/facts";
import { investigate } from "../src/agents/investigate";
import { FEATURED } from "../src/data/featured";

const wanted = process.argv.slice(2);
const chosen = FEATURED.filter((item) => wanted.length === 0 || wanted.includes(item.id));
mkdirSync("public/readings", { recursive: true });
let failures = 0;

/** What went unanswered. ClinVar no longer serves some old versions; the agents look at the next one, so those do not count. */
const gapsIn = (events: Timed[]) =>
  events.flatMap((event) => {
    if (event.type === "stop") return [event.message];
    if (event.type === "agent" && event.state === "failed") return [event.note];
    if (event.type === "call" && event.state === "failed" && !event.what.startsWith("version ")) return [`${event.source}: ${event.what}`];
    return [];
  });

for (const { id, query, since } of chosen) {
  let events: Timed[] = [];
  let complaint = "";
  // One more try if a source was having a bad moment: a saved copy should be whole.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const started = performance.now();
    events = [];
    await investigate({ text: query, since }, (event: ReadEvent) => {
      events.push({ t: Math.round(performance.now() - started), ...event });
    });
    complaint = gapsIn(events).join("; ");
    if (!complaint) break;
  }
  const saved = { saved: new Date().toISOString().slice(0, 10), asked: { text: query, since }, events };
  const text = JSON.stringify(saved);
  // An incomplete reading never replaces a whole one.
  if (complaint) failures += 1;
  else writeFileSync(`public/readings/${id}.json`, text);
  console.log(`${id} ${query}: ${events.length} events, ${Math.round(text.length / 1024)} KB, ${events.at(-1)?.t} ms${complaint ? `, NOT SAVED: ${complaint}` : ""}`);
}

const loci = FEATURED.map(({ id }) => {
  const { events } = JSON.parse(readFileSync(`public/readings/${id}.json`, "utf8")) as { events: Timed[] };
  const fact = <K extends keyof Facts>(key: K) =>
    events.flatMap((event) => (event.type === "fact" && event.key === key ? [event.value as Facts[K]] : [])).at(-1)!;
  return [id, { locus: fact("locus"), band: fact("history").now.band }];
});
writeFileSync("src/data/featured-loci.json", `${JSON.stringify(Object.fromEntries(loci))}\n`);
if (failures > 0) process.exitCode = 1;
