/** Finds the version of a ClinVar record that was live on a given day. */

import type { VariantRecord } from "@/sources/clinvar";

import type { Snapshot } from "./facts";

export function snapshotOf(record: VariantRecord): Snapshot {
  const { version, updated, description, band, reviewStatus, stars, evaluated, tumour, submissions, pmids } = record;
  return { version, updated, description, band, reviewStatus, stars, evaluated, tumour, submissions, pmids };
}

const PROBES = 5;
const WAVES = 4;

/**
 * Versions carry their own dates, so the right one can be searched for. Each
 * round reads a few evenly spaced versions at once and keeps the gap the day
 * falls in. Some old versions can no longer be served; the nearest one that can
 * is used instead and marked as approximate.
 */
export async function versionOn(
  record: Pick<VariantRecord, "version" | "updated" | "created"> & { snapshot: Snapshot },
  day: string,
  fetchVersion: (version: number) => Promise<VariantRecord | null>,
): Promise<{ snapshot: Snapshot | null; approximate: boolean; read: { version: number; updated: string }[] }> {
  if (record.updated <= day) return { snapshot: record.snapshot, approximate: false, read: [] };
  if (day < record.created) return { snapshot: null, approximate: false, read: [] };

  const known = new Map<number, VariantRecord>();
  const missing = new Set<number>();
  let below = 0;
  let above = record.version;
  for (let wave = 0; wave < WAVES; wave += 1) {
    const open: number[] = [];
    for (let version = below + 1; version < above; version += 1) if (!missing.has(version)) open.push(version);
    if (open.length === 0) break;
    const answers = await Promise.all(
      spread(open, PROBES).map(async (version) => [version, await fetchVersion(version).catch(() => null)] as const),
    );
    for (const [version, answer] of answers) {
      if (answer) known.set(version, answer);
      else missing.add(version);
    }
    // One that came out after the day settles it for all later ones. When a lab withdraws,
    // a version can carry an earlier date than the one before it, so this is settled first.
    above = Math.min(record.version, ...numbersOf(known, (updated) => updated > day));
    below = Math.max(0, ...numbersOf(known, (updated, version) => updated <= day && version < above));
  }

  const read = [...known.values()].map(({ version, updated }) => ({ version, updated })).sort((a, b) => a.version - b.version);
  // Any version between the two that could not be read might be the right one.
  const certain = above - below === 1;
  const best = known.get(below) ?? known.get(above);
  if (best) return { snapshot: snapshotOf(best), approximate: !certain || below === 0, read };
  return { snapshot: null, approximate: true, read };
}

function numbersOf(known: ReadonlyMap<number, VariantRecord>, wanted: (updated: string, version: number) => boolean): number[] {
  return [...known.values()].filter(({ updated, version }) => wanted(updated, version)).map(({ version }) => version);
}

/** Up to `count` items, evenly spaced and never the same one twice. */
export function spread<T>(items: readonly T[], count: number): T[] {
  if (items.length <= count) return [...items];
  return Array.from({ length: count }, (_, i) => items[Math.floor(((i + 0.5) * items.length) / count)]!);
}
