// A small animated-GIF encoder (GIF89a, one global 256-colour palette,
// looping forever). Frames are palette indices; the palette comes from
// `buildPalette` below.

class ByteWriter {
  private buf = new Uint8Array(1 << 16);
  length = 0;
  byte(v: number): void {
    if (this.length === this.buf.length) {
      const next = new Uint8Array(this.buf.length * 2);
      next.set(this.buf);
      this.buf = next;
    }
    this.buf[this.length++] = v & 0xff;
  }
  word(v: number): void {
    this.byte(v);
    this.byte(v >> 8);
  }
  bytes(arr: ArrayLike<number>): void {
    for (let i = 0; i < arr.length; i++) this.byte(arr[i]!);
  }
  text(s: string): void {
    for (let i = 0; i < s.length; i++) this.byte(s.charCodeAt(i));
  }
  result(): Uint8Array {
    return this.buf.slice(0, this.length);
  }
}

/**
 * GIF LZW for 8-bit indices: variable code size from 9 to 12 bits, a clear
 * code when the table fills. Returns the packed bytes (not yet split into
 * sub-blocks).
 */
export function lzwEncode(indices: Uint8Array, minCodeSize = 8): Uint8Array {
  const clear = 1 << minCodeSize;
  const end = clear + 1;
  const out = new ByteWriter();
  let codeSize = minCodeSize + 1;
  let nextCode = end + 1;
  // Dictionary: (prefix code << 8 | byte) → code.
  let dict = new Map<number, number>();
  let bitBuf = 0;
  let bitCount = 0;
  const emit = (code: number) => {
    bitBuf |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      out.byte(bitBuf & 0xff);
      bitBuf >>>= 8;
      bitCount -= 8;
    }
  };

  emit(clear);
  if (indices.length === 0) {
    emit(end);
    if (bitCount > 0) out.byte(bitBuf & 0xff);
    return out.result();
  }
  let prefix = indices[0]!;
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i]!;
    const key = (prefix << 8) | k;
    const found = dict.get(key);
    if (found !== undefined) {
      prefix = found;
      continue;
    }
    emit(prefix);
    if (nextCode < 4096) {
      dict.set(key, nextCode++);
      // The decoder widens one code later than the encoder adds, so widen
      // once the next code no longer fits.
      if (nextCode > 1 << codeSize && codeSize < 12) codeSize++;
    } else {
      emit(clear);
      dict = new Map();
      codeSize = minCodeSize + 1;
      nextCode = end + 1;
    }
    prefix = k;
  }
  emit(prefix);
  emit(end);
  if (bitCount > 0) out.byte(bitBuf & 0xff);
  return out.result();
}

export type GifOptions = {
  width: number;
  height: number;
  /** 256 × RGB. */
  palette: Uint8Array;
  /** Frame delay in hundredths of a second. */
  delayCs: number;
};

export function encodeGif(frames: Uint8Array[], opts: GifOptions): Uint8Array {
  const { width, height, palette, delayCs } = opts;
  if (palette.length !== 768) throw new Error("palette must be 256 RGB entries");
  const w = new ByteWriter();
  w.text("GIF89a");
  w.word(width);
  w.word(height);
  w.byte(0xf7); // global colour table, 8 bits per colour, 256 entries
  w.byte(0); // background colour index
  w.byte(0); // pixel aspect ratio
  w.bytes(palette);
  // Loop forever (NETSCAPE2.0 application extension).
  w.bytes([0x21, 0xff, 0x0b]);
  w.text("NETSCAPE2.0");
  w.bytes([0x03, 0x01, 0x00, 0x00, 0x00]);

  for (const frame of frames) {
    if (frame.length !== width * height) throw new Error("frame size mismatch");
    // Graphic control extension: delay, no transparency.
    w.bytes([0x21, 0xf9, 0x04, 0x00]);
    w.word(delayCs);
    w.bytes([0x00, 0x00]);
    // Image descriptor: full frame, no local colour table.
    w.byte(0x2c);
    w.word(0);
    w.word(0);
    w.word(width);
    w.word(height);
    w.byte(0);
    w.byte(8); // LZW minimum code size
    const data = lzwEncode(frame, 8);
    for (let i = 0; i < data.length; i += 255) {
      const chunk = data.subarray(i, Math.min(i + 255, data.length));
      w.byte(chunk.length);
      w.bytes(chunk);
    }
    w.byte(0); // block terminator
  }
  w.byte(0x3b); // trailer
  return w.result();
}

// ---- Adaptive palette ---------------------------------------------------------
// The fixed cube bands Tidepool's dark, smooth meadows badly, so frames are
// kept as 15-bit colour and the palette is chosen at the end: a coarse
// 4×4×4 cube (so every hue, like a rare species colour, has somewhere to go)
// plus the 192 most common colours of the whole recording.

/** RGBA bytes → 15-bit colours (5 bits per channel). */
export function toRgb15(rgba: Uint8ClampedArray | Uint8Array): Uint16Array {
  const n = rgba.length >> 2;
  const out = new Uint16Array(n);
  for (let p = 0, q = 0; p < n; p++, q += 4) {
    out[p] = ((rgba[q]! >> 3) << 10) | ((rgba[q + 1]! >> 3) << 5) | (rgba[q + 2]! >> 3);
  }
  return out;
}

const expand5 = (v: number) => (v << 3) | (v >> 2);

export function buildPalette(frames: Uint16Array[]): { palette: Uint8Array; lut: Uint8Array } {
  const counts = new Uint32Array(1 << 15);
  for (const f of frames) for (let i = 0; i < f.length; i++) counts[f[i]!]!++;

  const colours: number[] = []; // packed 0xRRGGBB
  const seen = new Set<number>();
  const add = (r: number, g: number, b: number) => {
    const c = (r << 16) | (g << 8) | b;
    if (!seen.has(c)) {
      seen.add(c);
      colours.push(c);
    }
  };
  for (let r = 0; r < 4; r++)
    for (let g = 0; g < 4; g++) for (let b = 0; b < 4; b++) add(r * 85, g * 85, b * 85);

  const used: number[] = [];
  for (let c = 0; c < counts.length; c++) if (counts[c]! > 0) used.push(c);
  used.sort((a, b) => counts[b]! - counts[a]!);
  for (const c of used) {
    if (colours.length >= 256) break;
    add(expand5(c >> 10), expand5((c >> 5) & 31), expand5(c & 31));
  }

  const palette = new Uint8Array(768);
  colours.forEach((c, i) => {
    palette[i * 3] = c >> 16;
    palette[i * 3 + 1] = (c >> 8) & 0xff;
    palette[i * 3 + 2] = c & 0xff;
  });

  // Nearest palette entry for every 15-bit colour that appears.
  const lut = new Uint8Array(1 << 15);
  for (const c of used) {
    const r = expand5(c >> 10);
    const g = expand5((c >> 5) & 31);
    const b = expand5(c & 31);
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < colours.length; i++) {
      const dr = palette[i * 3]! - r;
      const dg = palette[i * 3 + 1]! - g;
      const db = palette[i * 3 + 2]! - b;
      // Weighted for the eye: green matters most, blue least.
      const d = 2 * dr * dr + 4 * dg * dg + 3 * db * db;
      if (d < bestD) {
        bestD = d;
        best = i;
        if (d === 0) break;
      }
    }
    lut[c] = best;
  }
  return { palette, lut };
}

export function applyLut(frame: Uint16Array, lut: Uint8Array): Uint8Array {
  const out = new Uint8Array(frame.length);
  for (let i = 0; i < frame.length; i++) out[i] = lut[frame[i]!]!;
  return out;
}
