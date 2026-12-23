/** The shape of the mind map: where each agent's words stand, and how its branch gets there from the change in the middle. */

import type { AgentId } from "@/agents/facts";

export interface Twig {
  id: AgentId;
  /** The side it grows to: -1 left, 1 right. */
  way: -1 | 1;
  /** The box for its question, its answer and its picture. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Width of its picture. */
  picture: number;
}

export interface Tree {
  width: number;
  height: number;
  hub: { x: number; y: number; r: number };
  twigs: Twig[];
  /** One column beside a trunk, for screens too narrow for branches on both sides. */
  narrow: boolean;
}

export interface Branch {
  /** The drawn shape, thick at the middle of the map and thin at the tip. */
  body: string;
  /** The line along its middle. */
  spine: string;
  /** The same line, counted from the corner of the twig's box. */
  within: string;
  /** Length of the bent part, before it runs level under the question. */
  bend: number;
}

/** How far below the top of its box the branch runs, under the question. */
export const LINE = 25;

const WIDE_FROM = 400;
const HUB = 42;
const TALL = 100;
const PITCH = 108;
const WIDEST = 320;

const NARROW_HUB = 36;
const NARROW_TALL = 72;
const NARROW_PITCH = 80;
const NARROW_PICTURE = 104;
const TRUNK = 20;

/** What the record says grows to the left, what the DNA says to the right, and what is made of both at the foot. */
const LEFT: readonly AgentId[] = ["history", "reasons", "papers", "check"];
const RIGHT: readonly AgentId[] = ["locate", "effect", "population", "neighbours", "write"];

export function arrange(ids: readonly AgentId[], width: number): Tree {
  return width < WIDE_FROM ? trunk(ids, width) : fan(ids, width);
}

function fan(ids: readonly AgentId[], width: number): Tree {
  const [left, right] = sides(ids);
  const rows = Math.max(left.length, right.length, 1);
  // The middle of the first and the last branch, so that the one between them runs straight out.
  const centre = rows === 1 ? HUB + 4 : ((rows - 1) * PITCH) / 2 + LINE;
  const top = centre - LINE - ((rows - 1) * PITCH) / 2;
  const height = top + rows * PITCH - (PITCH - TALL);
  const column = Math.floor(Math.min(WIDEST, (width - 2 * HUB - 16) / 2, Math.max(200, width * 0.36)));
  const channel = width - 2 * column;
  const middle = width / 2;
  const place = (list: readonly AgentId[], way: Twig["way"]): Twig[] => {
    const pitch = (rows * PITCH) / Math.max(1, list.length);
    return list.map((id, index) => ({
      id,
      way,
      x: way === 1 ? middle + channel / 2 : middle - channel / 2 - column,
      y: Math.round(top + index * pitch + (pitch - PITCH) / 2),
      width: column,
      height: TALL,
      picture: column,
    }));
  };
  return { width, height, hub: { x: middle, y: centre, r: HUB }, twigs: [...place(left, -1), ...place(right, 1)], narrow: false };
}

/** Both sides, evened out when some agents have nothing to do. The first and the last on a side keep their place. */
function sides(ids: readonly AgentId[]): [AgentId[], AgentId[]] {
  const left = LEFT.filter((id) => ids.includes(id));
  const right = RIGHT.filter((id) => ids.includes(id));
  const move = (from: AgentId[], to: AgentId[]) => to.splice(Math.max(0, to.length - 1), 0, ...from.splice(-2, 1));
  while (right.length - left.length > 1 && right.length > 2) move(right, left);
  while (left.length - right.length > 1) move(left, right);
  return [left, right];
}

function trunk(ids: readonly AgentId[], width: number): Tree {
  const hub = { x: NARROW_HUB, y: NARROW_HUB + 6, r: NARROW_HUB };
  const twigs = ids.map((id, index): Twig => {
    const x = index === 0 ? 2 * NARROW_HUB + 16 : 44;
    return { id, way: 1, x, y: index === 0 ? 0 : 8 + index * NARROW_PITCH, width: width - x, height: NARROW_TALL, picture: NARROW_PICTURE };
  });
  const last = twigs.at(-1);
  return { width, height: Math.max(2 * hub.y, last ? last.y + last.height : 0), hub, twigs, narrow: true };
}

type Point = readonly [x: number, y: number];

export function branchOf({ hub, narrow }: Tree, twig: Twig): Branch {
  const { way } = twig;
  const level = twig.y + LINE;
  const [root, tip] = way === 1 ? [twig.x, twig.x + twig.width] : [twig.x + twig.width, twig.x];
  const end: Point = [root, level];
  const beside = Math.abs(level - hub.y) < hub.r;
  // On a narrow screen the branches share a straight trunk and part from it one by one.
  const down = narrow && !beside;
  const start: Point = [down ? TRUNK : hub.x, hub.y];
  const knee: Point = down ? [TRUNK, level - 20] : start;
  const [one, two]: [Point, Point] = beside
    ? [[hub.x + way * hub.r, hub.y], [root - way * 10, level]]
    : down
      ? [[TRUNK, level - 6], [TRUNK + 8, level]]
      : [[hub.x + way * 3, hub.y + 0.72 * (level - hub.y)], [hub.x + way * 12, level]];

  const steps = 36;
  const curve = Array.from({ length: steps + 1 }, (_, index) => along(knee, one, two, end, index / steps));
  const points = down ? [...Array.from({ length: 12 }, (_, index): Point => [TRUNK, start[1] + ((knee[1] - start[1]) * index) / 12]), ...curve] : curve;
  const reached = [0];
  for (let index = 1; index < points.length; index += 1) reached.push(reached[index - 1]! + apart(points[index - 1]!, points[index]!));
  const bend = reached.at(-1)!;
  points.push([tip, level]);
  const half = [...reached.map((passed) => 1 + 3.5 * (1 - passed / bend) ** 1.5), 1];

  const sideways = points.map((_, index): Point => {
    const [before, after] = [points[Math.max(0, index - 1)]!, points[Math.min(points.length - 1, index + 1)]!];
    const length = apart(before, after) || 1;
    return [-(after[1] - before[1]) / length, (after[0] - before[0]) / length];
  });
  const edge = (sign: 1 | -1) =>
    points.map(([x, y], index) => `${round(x + sign * half[index]! * sideways[index]![0])} ${round(y + sign * half[index]! * sideways[index]![1])}`);
  const line = (dx: number, dy: number) => {
    const at = ([x, y]: Point) => `${round(x - dx)} ${round(y - dy)}`;
    return `M${at(start)} L${at(knee)} C${at(one)} ${at(two)} ${at(end)} L${at([tip, level])}`;
  };
  return { body: `M${[...edge(1), ...edge(-1).reverse()].join(" L")} Z`, spine: line(0, 0), within: line(twig.x, twig.y), bend };
}

function along(a: Point, b: Point, c: Point, d: Point, t: number): Point {
  const u = 1 - t;
  const [p, q, r, s] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  return [p * a[0] + q * b[0] + r * c[0] + s * d[0], p * a[1] + q * b[1] + r * c[1] + s * d[1]];
}

function apart(a: Point, b: Point): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}
