// Compact pure-TS ISO/IEC 18004 QR Code matrix generator (Byte Mode, ECC Level L, Versions 1–6).
// Zero external dependencies, 100% SSR-safe.

interface VersionSpec {
  version: number;
  size: number;
  totalCodewords: number;
  ecCodewords: number;
  dataCodewords: number;
  alignment: number[];
}

const VERSIONS: VersionSpec[] = [
  { version: 1, size: 21, totalCodewords: 26, ecCodewords: 7, dataCodewords: 19, alignment: [] },
  { version: 2, size: 25, totalCodewords: 44, ecCodewords: 10, dataCodewords: 34, alignment: [6, 18] },
  { version: 3, size: 29, totalCodewords: 70, ecCodewords: 15, dataCodewords: 55, alignment: [6, 22] },
  { version: 4, size: 33, totalCodewords: 100, ecCodewords: 20, dataCodewords: 80, alignment: [6, 26] },
  { version: 5, size: 37, totalCodewords: 134, ecCodewords: 26, dataCodewords: 108, alignment: [6, 30] },
  { version: 6, size: 41, totalCodewords: 172, ecCodewords: 36, dataCodewords: 136, alignment: [6, 34] },
];

// GF(256) exp/log tables with primitive polynomial 0x11d
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i += 1) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEcc(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGeneratorPoly(ecCount);
  const rem = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i += 1) {
    const factor = data[i] ^ rem[0];
    rem.copyWithin(0, 1);
    rem[ecCount - 1] = 0;
    for (let j = 0; j < ecCount; j += 1) {
      rem[j] ^= gfMul(gen[j + 1], factor);
    }
  }
  return rem;
}

function encodeBytesToUtf8(text: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text);
  }
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    bytes.push(text.charCodeAt(i) & 0xff);
  }
  return new Uint8Array(bytes);
}

function encodeCodewords(text: string): { spec: VersionSpec; codewords: number[] } {
  let bytes = encodeBytesToUtf8(text);
  // Version 6 Level L holds up to 134 bytes in byte mode (136 - 2 header/len bytes)
  if (bytes.length > 134) bytes = bytes.slice(0, 134);
  const spec = VERSIONS.find((v) => v.dataCodewords >= bytes.length + 2) ?? VERSIONS[VERSIONS.length - 1];

  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i -= 1) bits.push((val >> i) & 1);
  };

  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, 8);
  for (const b of bytes) pushBits(b, 8);

  const maxBits = spec.dataCodewords * 8;
  const term = Math.min(4, maxBits - bits.length);
  for (let i = 0; i < term; i += 1) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j += 1) byte = (byte << 1) | bits[i + j];
    data.push(byte);
  }
  const pads = [0xec, 0x11];
  let padIdx = 0;
  while (data.length < spec.dataCodewords) {
    data.push(pads[padIdx % 2]);
    padIdx += 1;
  }

  // Version 6 uses 2 RS blocks of (68 data, 18 ec); Versions 1-5 use 1 RS block
  if (spec.version === 6) {
    const b1 = new Uint8Array(data.slice(0, 68));
    const b2 = new Uint8Array(data.slice(68, 136));
    const e1 = rsComputeEcc(b1, 18);
    const e2 = rsComputeEcc(b2, 18);
    const out: number[] = [];
    for (let i = 0; i < 68; i += 1) {
      out.push(b1[i], b2[i]);
    }
    for (let i = 0; i < 18; i += 1) {
      out.push(e1[i], e2[i]);
    }
    return { spec, codewords: out };
  }

  const ecc = rsComputeEcc(new Uint8Array(data), spec.ecCodewords);
  return { spec, codewords: [...data, ...Array.from(ecc)] };
}

function drawFinder(matrix: number[][], reserved: boolean[][], r: number, c: number) {
  for (let dr = -1; dr <= 7; dr += 1) {
    for (let dc = -1; dc <= 7; dc += 1) {
      const rr = r + dr;
      const cc = c + dc;
      if (rr < 0 || cc < 0 || rr >= matrix.length || cc >= matrix.length) continue;
      reserved[rr][cc] = true;
      const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
      if (!inOuter) {
        matrix[rr][cc] = 0;
        continue;
      }
      const isBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
      const isCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
      matrix[rr][cc] = isBorder || isCenter ? 1 : 0;
    }
  }
}

function drawAlignment(matrix: number[][], reserved: boolean[][], r: number, c: number) {
  for (let dr = -2; dr <= 2; dr += 1) {
    for (let dc = -2; dc <= 2; dc += 1) {
      reserved[r + dr][c + dc] = true;
      const isEdge = Math.abs(dr) === 2 || Math.abs(dc) === 2;
      const isCenter = dr === 0 && dc === 0;
      matrix[r + dr][c + dc] = isEdge || isCenter ? 1 : 0;
    }
  }
}

// Precomputed BCH format bits for Level L (01) and Mask 0 (000) -> 0x77C4
const FORMAT_BITS_L_MASK0 = 0x77c4;

export function generateQrMatrix(text: string): boolean[][] {
  const { spec, codewords } = encodeCodewords(text);
  const n = spec.size;
  const matrix = Array.from({ length: n }, () => Array<number>(n).fill(0));
  const reserved = Array.from({ length: n }, () => Array<boolean>(n).fill(false));

  drawFinder(matrix, reserved, 0, 0);
  drawFinder(matrix, reserved, 0, n - 7);
  drawFinder(matrix, reserved, n - 7, 0);

  for (let i = 8; i < n - 8; i += 1) {
    reserved[6][i] = true;
    matrix[6][i] = i % 2 === 0 ? 1 : 0;
    reserved[i][6] = true;
    matrix[i][6] = i % 2 === 0 ? 1 : 0;
  }

  for (const ar of spec.alignment) {
    for (const ac of spec.alignment) {
      if ((ar === 6 && ac === 6) || (ar === 6 && ac === n - 7) || (ar === n - 7 && ac === 6)) continue;
      drawAlignment(matrix, reserved, ar, ac);
    }
  }

  // Dark module
  reserved[4 * spec.version + 9][8] = true;
  matrix[4 * spec.version + 9][8] = 1;

  // Reserve format info slots
  for (let i = 0; i < 9; i += 1) {
    reserved[8][i] = true;
    reserved[i][8] = true;
  }
  for (let i = 0; i < 8; i += 1) {
    reserved[8][n - 1 - i] = true;
    reserved[n - 1 - i][8] = true;
  }

  // Place data + ECC bits in zigzag columns (Mask 0: (r + c) % 2 === 0)
  const bitStream: number[] = [];
  for (const cw of codewords) {
    for (let i = 7; i >= 0; i -= 1) bitStream.push((cw >> i) & 1);
  }
  let bitIdx = 0;
  let goingUp = true;
  for (let col = n - 1; col >= 1; col -= 2) {
    if (col === 6) col -= 1;
    for (let step = 0; step < n; step += 1) {
      const r = goingUp ? n - 1 - step : step;
      for (let dx = 0; dx < 2; dx += 1) {
        const c = col - dx;
        if (reserved[r][c]) continue;
        const bit = bitIdx < bitStream.length ? bitStream[bitIdx] : 0;
        bitIdx += 1;
        matrix[r][c] = (r + c) % 2 === 0 ? bit ^ 1 : bit;
      }
    }
    goingUp = !goingUp;
  }

  // Write format info (Level L, Mask 0)
  for (let i = 0; i < 15; i += 1) {
    const bit = (FORMAT_BITS_L_MASK0 >> i) & 1;
    if (i < 6) matrix[i][8] = bit;
    else if (i < 8) matrix[i + 1][8] = bit;
    else matrix[n - 15 + i][8] = bit;

    if (i < 8) matrix[8][n - 1 - i] = bit;
    else if (i < 9) matrix[8][15 - i] = bit;
    else matrix[8][14 - i] = bit;
  }

  return matrix.map((row) => row.map((cell) => cell === 1));
}
