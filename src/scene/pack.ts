/**
 * The binary format the sculpted pieces travel in: a small JSON header, then
 * one block of quantised vertices and one of indices per piece. Positions and
 * normals are 16-bit, which is finer than a thousandth of an ångström.
 */

import type { Sculpture } from "./sculpt";

/** Largest coordinate any piece reaches, in Å; positions are stored as a fraction of it. */
export const EXTENT = 16;

export type PieceName = "backbone" | "A" | "C" | "G" | "T";

interface PieceHeader {
  name: PieceName;
  detail: number;
  vertices: number;
  indices: number;
  offset: number;
}

export interface PackedPiece {
  name: PieceName;
  /** 0 is the finest. */
  detail: number;
  /** Normalised 16-bit positions, as a fraction of `EXTENT`. */
  position: Int16Array;
  normal: Int16Array;
  /** Occlusion and element index, one byte each, per vertex. */
  surface: Uint8Array;
  index: Uint16Array;
}

const align = (n: number) => (n + 3) & ~3;

export function pack(pieces: readonly { name: PieceName; detail: number; sculpture: Sculpture }[]): Uint8Array {
  const headers: PieceHeader[] = [];
  let offset = 0;
  for (const { name, detail, sculpture } of pieces) {
    const vertices = sculpture.position.length / 3;
    if (vertices > 65_535) throw new Error(`${name} has ${vertices} vertices, too many for 16-bit indices`);
    headers.push({ name, detail, vertices, indices: sculpture.index.length, offset });
    offset += align(vertices * 6) * 2 + align(vertices * 2) + align(sculpture.index.length * 2);
  }
  const header = new TextEncoder().encode(JSON.stringify(headers));
  const start = align(4 + header.length);
  const bytes = new Uint8Array(start + offset);
  new DataView(bytes.buffer).setUint32(0, header.length, true);
  bytes.set(header, 4);

  pieces.forEach(({ sculpture }, n) => {
    const { vertices, indices, offset: at } = headers[n]!;
    let cursor = start + at;
    const position = new Int16Array(bytes.buffer, cursor, vertices * 3);
    cursor += align(vertices * 6);
    const normal = new Int16Array(bytes.buffer, cursor, vertices * 3);
    cursor += align(vertices * 6);
    const surface = new Uint8Array(bytes.buffer, cursor, vertices * 2);
    cursor += align(vertices * 2);
    const index = new Uint16Array(bytes.buffer, cursor, indices);
    for (let i = 0; i < vertices * 3; i += 1) {
      position[i] = Math.round((sculpture.position[i]! / EXTENT) * 32_767);
      normal[i] = Math.round(sculpture.normal[i]! * 32_767);
    }
    for (let v = 0; v < vertices; v += 1) {
      surface[v * 2] = Math.round(sculpture.occlusion[v]! * 255);
      surface[v * 2 + 1] = sculpture.element.subarray(v * 4, v * 4 + 4).indexOf(255);
    }
    index.set(sculpture.index);
  });
  return bytes;
}

export function unpack(buffer: ArrayBuffer): PackedPiece[] {
  const length = new DataView(buffer).getUint32(0, true);
  const headers = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, length))) as PieceHeader[];
  const start = align(4 + length);
  return headers.map(({ name, detail, vertices, indices, offset }) => {
    let cursor = start + offset;
    const position = new Int16Array(buffer, cursor, vertices * 3);
    cursor += align(vertices * 6);
    const normal = new Int16Array(buffer, cursor, vertices * 3);
    cursor += align(vertices * 6);
    const surface = new Uint8Array(buffer, cursor, vertices * 2);
    cursor += align(vertices * 2);
    return { name, detail, position, normal, surface, index: new Uint16Array(buffer, cursor, indices) };
  });
}
