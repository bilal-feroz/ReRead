/** Where the molecule stands on the page, and what it is called for people who cannot see it. */

import type { AgentId } from "@/agents/facts";
import { positionAt, type Locus } from "@/genome/locus";
import { capital } from "@/genome/say";
import { RISE } from "@/scene/bdna";
import type { StageView } from "@/scene/stage";

import type { Room } from "./useRoom";

/** Kept in step with --sheet-width and the breakpoints in globals.css. */
export const NARROW = 1120;
const sheetWidth = (width: number) => (width <= 1360 ? 456 : 508) + 24;

/** Height of the stage on narrow screens; the same sum as in molecule.module.css. */
const stageHeight = (height: number) => Math.min(460, Math.max(300, height * 0.46));

/** Ångström from the axis up to the edge of the helix, and down to where the letters start. */
const ABOVE = 10.8;
const BELOW = 11.4;

export interface Ground {
  /** Size of the canvas, and how much of its width the sheet leaves free. */
  width: number;
  height: number;
  open: number;
  /** The free stretch from top to bottom. */
  room: Room;
}

/** The part of the window the molecule can have beside the sheet, or above it on narrow screens. */
export function groundFor(window: { width: number; height: number }, measured: Room | null): Ground {
  const narrow = window.width <= NARROW;
  const height = narrow ? stageHeight(window.height) : window.height;
  return {
    width: window.width,
    height,
    open: narrow ? window.width : window.width - sheetWidth(window.width),
    room: !narrow && measured ? measured : { top: narrow ? 56 : 330, bottom: height - (narrow ? 4 : 124) },
  };
}

/**
 * How the molecule is held while an agent's findings are open: close for what the
 * change does, from further off for its neighbours, and always small enough to
 * stand in its room together with the row of letters below it. The letters carry
 * no more than the open findings call for.
 */
export function poseFor(
  active: AgentId | null,
  { width, height, open, room }: Ground,
): { view: Partial<StageView>; dots: boolean; acids: boolean } {
  const free = room.bottom - room.top;
  const acids = active === "effect";
  const dots = active === "neighbours" && free > 320;
  const strip = dots ? 136 : acids ? 84 : 60;
  const letters = active === "effect" ? 13 : active === "neighbours" ? Math.max(20, open / 27) : 21;
  const wanted = Math.min(open / letters, 74) / RISE;
  const scale = Math.max(4.5, Math.min(wanted, (free - strip) / (ABOVE + BELOW)));
  const spare = Math.max(0, free - strip - scale * (ABOVE + BELOW));
  return {
    dots,
    acids,
    view: {
      span: width / (scale * RISE),
      yaw: active === "effect" ? 21 : 25,
      pitch: 12,
      roll: 0,
      spin: active === "effect" ? 184 : 172,
      anchorX: open / 2 / width,
      anchorY: (room.top + spare * 0.45 + scale * ABOVE) / height,
      aperture: active === "neighbours" ? 0.9 : 1.5,
    },
  };
}

/** The place a helix belongs to: another place means another helix. */
export function arrivalOf(locus: Locus): string {
  return `${locus.chr}:${positionAt(locus, locus.at)}`;
}

/** How far the letters can be slid by hand. */
export function limitsOf(letters: readonly { at: number }[]): [number, number] {
  return [Math.max(letters[0]?.at ?? 0, -33), Math.min(letters.at(-1)?.at ?? 0, 33)];
}

export function stageLabel(gene: string | null, change: { reference: string; observed: string } | null): string {
  if (!change) return "A stretch of DNA as a double helix.";
  const [before, after] = [change.reference || "nothing", change.observed || "nothing"];
  return `${capital(gene ?? "a stretch of")} DNA as a double helix, with ${before} changed to ${after}.`;
}
