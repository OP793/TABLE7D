// Draws scripts/fixtures/sample-poster.png: a clearly fictional poster for the demo venue
// "The Placeholder Arms", used by the smoke test. Plain Node: a 5x7 pixel font + a PNG encoder.
//   node scripts/make-sample-poster.ts
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { deflateSync } from 'node:zlib';

const GLYPHS: Record<string, string[]> = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  C: ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  G: ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.###.'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['.###.', '..#..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  N: ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '#.#.#', '.#.#.'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  '3': ['####.', '....#', '....#', '.###.', '....#', '....#', '####.'],
  '5': ['#####', '#....', '#....', '####.', '....#', '....#', '####.'],
  '£': ['..##.', '.#..#', '.#...', '###..', '.#...', '.#...', '#####'],
  '-': ['.....', '.....', '.....', '.###.', '.....', '.....', '.....'],
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
};

type RGB = [number, number, number];
const WIDTH = 900;
const HEIGHT = 1200;
const BACKGROUND: RGB = [22, 26, 44];
const CREAM: RGB = [250, 240, 205];
const AMBER: RGB = [255, 190, 60];

const LINES: { text: string; scale: number; colour: RGB; gapAfter: number }[] = [
  { text: 'THE PLACEHOLDER ARMS', scale: 6, colour: CREAM, gapAfter: 110 },
  { text: 'EVERY NIGHT', scale: 10, colour: CREAM, gapAfter: 70 },
  { text: '£3 PINTS', scale: 15, colour: AMBER, gapAfter: 70 },
  { text: '5PM - CLOSE', scale: 10, colour: CREAM, gapAfter: 110 },
  { text: 'STUDENTS WELCOME', scale: 6, colour: CREAM, gapAfter: 80 },
  { text: 'DEMO POSTER', scale: 4, colour: AMBER, gapAfter: 0 },
];

const pixels = new Uint8Array(WIDTH * HEIGHT * 3);
for (let i = 0; i < WIDTH * HEIGHT; i++) pixels.set(BACKGROUND, i * 3);

function fillRect(x: number, y: number, w: number, h: number, colour: RGB) {
  for (let row = y; row < y + h; row++) {
    for (let col = x; col < x + w; col++) pixels.set(colour, (row * WIDTH + col) * 3);
  }
}

const totalHeight = LINES.reduce((sum, line) => sum + 7 * line.scale + line.gapAfter, 0);
let y = Math.round((HEIGHT - totalHeight) / 2);
for (const line of LINES) {
  const width = (line.text.length * 6 - 1) * line.scale;
  let x = Math.round((WIDTH - width) / 2);
  for (const char of line.text) {
    const glyph = GLYPHS[char];
    if (!glyph) throw new Error(`no glyph for ${JSON.stringify(char)}`);
    glyph.forEach((row, r) => {
      [...row].forEach((cell, c) => {
        if (cell === '#') fillRect(x + c * line.scale, y + r * line.scale, line.scale, line.scale, line.colour);
      });
    });
    x += 6 * line.scale;
  }
  y += 7 * line.scale + line.gapAfter;
}
// A thin amber frame.
fillRect(30, 30, WIDTH - 60, 6, AMBER);
fillRect(30, HEIGHT - 36, WIDTH - 60, 6, AMBER);
fillRect(30, 30, 6, HEIGHT - 60, AMBER);
fillRect(WIDTH - 36, 30, 6, HEIGHT - 60, AMBER);

// PNG: 8-bit RGB, one filter byte (0) per row, zlib-compressed.
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Uint8Array): Buffer {
  const typed = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const out = Buffer.alloc(8 + data.length + 4);
  out.writeUInt32BE(data.length, 0);
  typed.copy(out, 4);
  out.writeUInt32BE(crc32(typed), 8 + data.length);
  return out;
}
const header = Buffer.alloc(13);
header.writeUInt32BE(WIDTH, 0);
header.writeUInt32BE(HEIGHT, 4);
header.set([8, 2, 0, 0, 0], 8);
const raw = Buffer.alloc(HEIGHT * (WIDTH * 3 + 1));
for (let row = 0; row < HEIGHT; row++) {
  raw[row * (WIDTH * 3 + 1)] = 0;
  raw.set(pixels.subarray(row * WIDTH * 3, (row + 1) * WIDTH * 3), row * (WIDTH * 3 + 1) + 1);
}
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', header),
  chunk('IDAT', deflateSync(raw, { level: 9 })),
  chunk('IEND', new Uint8Array()),
]);

const out = join(import.meta.dirname, 'fixtures', 'sample-poster.png');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, png);
console.log(`wrote ${out} (${png.length} bytes)`);
