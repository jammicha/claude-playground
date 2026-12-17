import { describe, expect, it } from "vitest";
import {
  applyLut,
  buildPalette,
  encodeGif,
  lzwEncode,
  toRgb15,
} from "../src/export/gif";

const greyPalette = () => Uint8Array.from({ length: 768 }, (_, i) => Math.floor(i / 3));

// Reference GIF LZW decoder (straight from the spec), to round-trip the encoder.
function lzwDecode(data: Uint8Array, minCodeSize: number): number[] {
  const clear = 1 << minCodeSize;
  const end = clear + 1;
  let codeSize = minCodeSize + 1;
  let table: number[][] = [];
  const reset = () => {
    table = [];
    for (let i = 0; i < clear; i++) table.push([i]);
    table.push([], []);
    codeSize = minCodeSize + 1;
  };
  reset();
  const out: number[] = [];
  let bit = 0;
  const read = () => {
    let code = 0;
    for (let i = 0; i < codeSize; i++, bit++) {
      if (data[bit >> 3]! & (1 << (bit & 7))) code |= 1 << i;
    }
    return code;
  };
  let prev: number[] | null = null;
  while (bit + codeSize <= data.length * 8) {
    const code = read();
    if (code === clear) {
      reset();
      prev = null;
      continue;
    }
    if (code === end) break;
    let entry: number[];
    if (code < table.length) entry = table[code]!;
    else if (prev) entry = [...prev, prev[0]!];
    else throw new Error("bad code " + code);
    out.push(...entry);
    if (prev) {
      table.push([...prev, entry[0]!]);
      if (table.length === 1 << codeSize && codeSize < 12) codeSize++;
    }
    prev = entry;
  }
  return out;
}

function unblock(gif: Uint8Array, start: number): { data: Uint8Array; next: number } {
  const parts: number[] = [];
  let i = start;
  while (gif[i] !== 0) {
    const n = gif[i]!;
    parts.push(...gif.subarray(i + 1, i + 1 + n));
    i += n + 1;
  }
  return { data: Uint8Array.from(parts), next: i + 1 };
}

describe("lzwEncode", () => {
  it("round-trips short, repetitive and noisy input", () => {
    const cases: Uint8Array[] = [
      Uint8Array.from([7]),
      new Uint8Array(5000).fill(3),
      Uint8Array.from({ length: 3000 }, (_, i) => (i * 7) % 13),
    ];
    for (const c of cases) expect(lzwDecode(lzwEncode(c), 8)).toEqual([...c]);
  });

  it("survives the 4,096-code table reset", () => {
    // Pseudo-random bytes fill the dictionary several times over.
    let s = 12345;
    const noisy = Uint8Array.from({ length: 60_000 }, () => {
      s = (s * 1103515245 + 12345) >>> 0;
      return (s >>> 16) & 0xff;
    });
    expect(lzwDecode(lzwEncode(noisy), 8)).toEqual([...noisy]);
  });
});

describe("encodeGif", () => {
  it("writes a looping GIF89a whose frames decode back", () => {
    const w = 4;
    const h = 3;
    const frames = [new Uint8Array(w * h).fill(1), Uint8Array.from({ length: w * h }, (_, i) => i)];
    const gif = encodeGif(frames, { width: w, height: h, palette: greyPalette(), delayCs: 8 });
    expect(new TextDecoder().decode(gif.subarray(0, 6))).toBe("GIF89a");
    expect(gif[6]).toBe(4);
    expect(gif[8]).toBe(3);
    expect(new TextDecoder().decode(gif.subarray(13 + 768 + 3, 13 + 768 + 14))).toBe("NETSCAPE2.0");
    expect(gif[gif.length - 1]).toBe(0x3b);

    // Walk the frames: GCE (8 bytes) + descriptor (10) + min code size + blocks.
    let i = 13 + 768 + 19;
    const decoded: number[][] = [];
    while (gif[i] === 0x21) {
      expect(gif[i + 1]).toBe(0xf9);
      expect(gif[i + 4]! | (gif[i + 5]! << 8)).toBe(8);
      i += 8;
      expect(gif[i]).toBe(0x2c);
      i += 10;
      const min = gif[i++]!;
      const { data, next } = unblock(gif, i);
      decoded.push(lzwDecode(data, min));
      i = next;
    }
    expect(decoded).toEqual(frames.map((f) => [...f]));
  });

  it("rejects a frame of the wrong size", () => {
    expect(() =>
      encodeGif([new Uint8Array(5)], { width: 2, height: 2, palette: greyPalette(), delayCs: 5 }),
    ).toThrow();
  });
});

describe("adaptive palette", () => {
  it("keeps the common colours exactly and gives rare hues a near match", () => {
    const px = (r: number, g: number, b: number, n: number) =>
      Array.from({ length: n }, () => [r, g, b, 255]).flat();
    // A dark-green meadow gradient plus one tiny red creature.
    const rgba = Uint8Array.from([
      ...px(16, 40, 24, 500),
      ...px(24, 64, 32, 400),
      ...px(32, 88, 40, 300),
      ...px(230, 60, 60, 3),
    ]);
    const frame = toRgb15(rgba);
    const { palette, lut } = buildPalette([frame]);
    const idx = applyLut(frame, lut);
    const rgb = (i: number) => [...palette.subarray(i * 3, i * 3 + 3)];
    // Common colours survive to within 5-bit precision.
    const [r0, g0, b0] = rgb(idx[0]!);
    expect(Math.abs(r0! - 16) + Math.abs(g0! - 40) + Math.abs(b0! - 24)).toBeLessThan(12);
    // The red creature stays red.
    const [rr, rg, rb] = rgb(idx[1200]!);
    expect(rr).toBeGreaterThan(150);
    expect(rg).toBeLessThan(110);
    expect(rb).toBeLessThan(110);
  });
});
