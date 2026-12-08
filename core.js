// core.js — v2.0 Pure Math & Codec Library (CRC42 · Offset · Ternary↔Binary · Register · Base42 · CD/Audio)
window.Lib42 = (() => {
  const M42 = 0x3FFFFFFFFFFn;
  const B42_DICT = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const SYM = "+-*/=@";
  let RP = 0n, poly = 0x05A29133105n;
  for (let i = 0; i < 42; i++) { RP = (RP << 1n) | (poly & 1n); poly >>= 1n; }

  const strip0 = s => s.replace(/^0+/, "") || "0";

  // 1. Core 42-bit CRC & Phase Offset Rotation
  function crc42(bytes, seed = M42) {
    let c = seed & M42;
    for (const b of bytes) {
      c ^= BigInt(b);
      for (let i = 0; i < 8; i++) c = (c & 1n) ? ((c >> 1n) ^ RP) : (c >> 1n);
    }
    return (c ^ M42) & M42;
  }

  function rot42(val, offset) {
    const s = BigInt(((offset % 42) + 42) % 42);
    return ((val << s) | (val >> (42n - s))) & M42;
  }

  function pinSync(val, msb = false) {
    return msb ? ((0x9n << 38n) | (val >> 4n)) : (((val >> 4n) << 4n) | 0x9n);
  }

  // 2. Ternary <-> Binary & Directional Conversions
  function toTrits(val, msb = false) {
    let v = val & M42;
    const t = Array.from({ length: 26 }, () => { const r = Number(v % 3n); v /= 3n; return r; }).reverse();
    return msb ? t : t.reverse();
  }

  function tritsToBinary(trits, msb = false) {
    let acc = 0n;
    const ordered = msb ? trits : trits.slice().reverse();
    for (const t of ordered) acc = (acc * 3n + BigInt(t % 3)) & M42;
    return acc;
  }

  function formatBiternary(val, msb = false, mode = 0) {
    const bits = Array.from({ length: 42 }, (_, i) => Number((val >> BigInt(msb ? 41 - i : i)) & 1n));
    if (mode === 0) return bits.join("");
    if (mode === 1) return bits.map(b => (b ? (msb ? "M" : "L") : "0")).join("");
    return bits.map((b, i) => (b ? ((i % 2) + 1) : 0)).join("");
  }

  // 3. Biternary Register Parser (Supports 2x5 / 2×5 multiplier notation)
  function parseWidths(spec) {
    return spec.replace(/,/g, "").split("+").map(t => t.trim()).filter(Boolean).flatMap(t => {
      const m = t.match(/^(\d+)\s*[x×]\s*(\d+)$/i);
      return m ? Array(+m.at(1)).fill(+m.at(2)) : Array.of(+t);
    });
  }

  // 4. Base42 Media Codec & CD 2352B Packet Helper
  function encodeBase42(bytes, mime = "application/octet-stream", tag = "VBR") {
    let out = `data:${mime};b42,${tag},L${bytes.length},`;
    for (let i = 0; i < bytes.length; i += 5) {
      let ch = ((bytes.slice(i, i + 5).reduce((a, b) => (a << 8n) | BigInt(b), 0n) << 2n) | BigInt(i & 3)) & M42;
      let n = ch;
      const chars = Array.from({ length: 7 }, () => { const r = Number(n % 42n); n /= 42n; return B42_DICT.charAt(r); }).reverse().join("");
      out += chars + SYM.charAt((Number(ch) + i) % 6);
    }
    return out;
  }

  function decodeBase42(uri) {
    const m = uri.trim().match(/^data:([^;]+);b42,[^,]*,L(\d+),(.+)$/);
    if (!m) return null;
    const len = +m.at(2), body = m.at(3), out = new Uint8Array(len);
    for (let i = 0, p = 0; p + 8 <= body.length && i < len; p += 8, i += 5) {
      let v = 0n;
      for (let k = 0; k < 7; k++) v = v * 42n + BigInt(Math.max(0, B42_DICT.indexOf(body.charAt(p + k))));
      v >>= 2n;
      for (let j = 4; j >= 0; j--) { if (i + j < len) out.set(Array.of(Number(v & 0xFFn)), i + j); v >>= 8n; }
    }
    return { mime: m.at(1), bytes: out };
  }

  return { M42, strip0, crc42, rot42, pinSync, toTrits, tritsToBinary, formatBiternary, parseWidths, encodeBase42, decodeBase42 };
})();
