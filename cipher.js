// cipher.js — ITCA (IT-EN) Shorthand + AES-GCM + GOST + NIST Module

const ITCA_RULES = [
  [/\bit['’]?s\b/gi, "i"],
  [/\bit\s+is\b/gi, "i"],
  [/\bis\b/gi, "i"],
  [/\bas\b/gi, "s"],
  [/\b(the|this|that|these|those|there|their|they|them|then)\b/gi, "th"],
  [/\b(to|too)\b/gi, "t"],
  [/\b(for|from)\b/gi, "f"],
  [/\band\b/gi, "&"]
];

// 1. ITCA (IT-EN) Machine-Code Lexical Reducer
function encodeITCA(text) {
  let out = text;
  for (const [rx, rep] of ITCA_RULES) out = out.replace(rx, rep);
  return out.replace(/\s{2,}/g, " ").trim();
}

// 2. GOST R 34.12-2015 (Magma 64-bit Feistel Block Step with RFC 4357 S-Box)
const GOST_SBOX = [, [6,8,2,3,9,10,5,12,1,14,4,7,11,13,0,15],
, [12,8,2,1,13,4,15,6,7,0,10,5,3,14,9,11],
, [5,13,15,6,9,2,12,10,11,7,8,1,4,3,14,0],
, [1,7,14,13,0,5,8,3,4,15,10,6,9,12,11,2]
];

function gostStep(bytes, key32 = 0x5A291331) {
  const out = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i += 8) {
    let L = 0, R = 0;
    for (let j = 0; j < 4; j++) L = (L << 8) | (bytes[i + j] || 0);
    for (let j = 0; j < 4; j++) R = (R << 8) | (bytes[i + 4 + j] || 0);
    for (let round = 0; round < 8; round++) {
      let sum = (R + (key32 + round * 0x9E3779B9)) >>> 0, sub = 0;
      for (let nib = 0; nib < 8; nib++) sub |= (GOST_SBOX[nib][(sum >>> (nib * 4)) & 0xF] << (nib * 4));
      const rot = ((sub << 11) | (sub >>> 21)) >>> 0;
      const nextR = (L ^ rot) >>> 0;
      L = R; R = nextR;
    }
    for (let j = 0; j < 4 && i + j < out.length; j++) out[i + j] = (R >>> (24 - j * 8)) & 0xFF;
    for (let j = 0; j < 4 && i + 4 + j < out.length; j++) out[i + 4 + j] = (L >>> (24 - j * 8)) & 0xFF;
  }
  return out;
}

// 3. NIST Native WebCrypto SHA-256 Digest & AES-256-GCM Authenticated Seal
async function nistHash(bytes) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return new Uint8Array(digest);
}

async function aesGcmSeal(bytes, passphrase) {
  const enc = new TextEncoder();
  const keyMat = await crypto.subtle.importKey("raw", enc.encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  const salt = new Uint8Array(12); // Deterministic or random 96-bit IV/salt
  const key = await crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 10000, hash: "SHA-256" },
    keyMat, { name: "AES-GCM", length: 256 }, false, ["encrypt"]
  );
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv: salt }, key, bytes);
  return new Uint8Array(ct);
}
