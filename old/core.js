const $ = id => document.getElementById(id), M42 = 0x3FFFFFFFFFFn;
const IMG_DICT = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ", SYM = "+-*/=@";
let LTR = false, FOLD = 0, BIN_MODE = 0, CX = 0, CY = 0, OFF = 0, QUAL = 75, RP = 0n, p = 0x05A29133105n;
for (let i = 0; i < 42; i++) { RP = (RP << 1n) | (p & 1n); p >>= 1n; }

const parseW = s => s.replace(/,/g, "").split("+").map(t => t.trim()).filter(Boolean).flatMap(t => {
  const m = t.match(/^(\d+)\s*[x×]\s*(\d+)$/i);
  return m ? Array(+m.at(1)).fill(+m.at(2)) : Array.of(+t);});
const REG_BLOCKS = [
  { id: "R1A", prefix: "13", widths: parseW("5+5+2+1"), under: false },
  { id: "R1B", prefix: "26", widths: parseW("5+5+2+1"), under: false },
  { id: "R1C", prefix: "38|[39|4]0", widths: parseW("5+5+2+1+1"), under: false },
  { id: "R2C", prefix: "52", widths: parseW("5+5+2"), under: true },
  { id: "R3C", prefix: "64", widths: parseW("5+5+2"), under: true }
];
let reg64Val = 0n, data = new TextEncoder().encode($("inp").value), rawSz = 0, bmp = null, sqBytes = new Uint8Array();
let mediaMime = "image/webp", audioCtx = null, loopNode = null, isLooping = false, userSample = null, lastPcm = new Uint8Array(256);

const strip0 = s => s.replace(/^0+/, "") || "0";
const toRadix = (v, b, len) => Array.from({ length: len }, () => { const r = Number(v % b); v /= b; return r; }).reverse();
const toB42 = (v, len = 7) => toRadix(v & M42, 42n, len).map(r => IMG_DICT.charAt(r)).join("");
const toTrits = v => { const t = toRadix(v & M42, 3n, 26); return LTR ? t : t.reverse(); };
const rot42 = (v, s) => { s = BigInt(((s % 42) + 42) % 42); return ((v << s) | (v >> (42n - s))) & M42; };
const pin9 = v => LTR ? ((0x9n << 38n) | (v >> 4n)) : (((v >> 4n) << 4n) | 0x9n);
const crc42 = (bytes, s = M42) => {
  let c = s & M42;
  for (const b of bytes) { c ^= BigInt(b); for (let i = 0; i < 8; i++) c = (c & 1n) ? ((c >> 1n) ^ RP) : (c >> 1n); }
  return (c ^ M42) & M42;
};
const lace42 = v => `${strip0(v.toString(16).toUpperCase())}:${strip0((v % 1000000000000n).toString(10))}:${FOLD ? (Number(v / 1000000000000n) & 1) : +(v >= 1000000000000n)}`;
const binAsTernary = v => {
  const bits = Array.from({ length: 42 }, (_, i) => Number((v >> BigInt(LTR ? 41 - i : i)) & 1n));
  if (BIN_MODE === 0) return bits.join("");
  if (BIN_MODE === 1) return bits.map(b => (b ? (LTR ? "M" : "L") : "0")).join("");
  return bits.map((b, i) => (b ? ((i % 2) + 1) : 0)).join("");
};
function triggerResonance(loop = false) {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (loopNode) { try { loopNode.stop(); } catch {} loopNode = null; }
    const len = lastPcm.length, buf = audioCtx.createBuffer(1, len, 8000), ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      ch.set(Array.of(((lastPcm.at(i) - 128) / 128) * (loop ? 1 : Math.sin((i / len) * Math.PI)) * 0.5), i);
    }
    const src = audioCtx.createBufferSource(); src.buffer = buf; src.loop = loop; src.connect(audioCtx.destination); src.start();
    if (loop) loopNode = src;
  } catch {}
}
