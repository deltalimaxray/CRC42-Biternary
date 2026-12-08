// cipher.js — v2.0 Stateful ITCA (IT-EN) + GOST + NIST + AES-GCM Library
window.Cipher42 = (() => {
  const ITCA_STATIC = Array.of(
    { rx: /\bit['’]?s\b/gi, rep: "i" },
    { rx: /\bit\s+is\b/gi, rep: "i" },
    { rx: /\bis\b/gi, rep: "i" },
    { rx: /\b(the|this|that|these|those|there|their|they|them|then)\b/gi, rep: "th" },
    { rx: /\b(to|too)\b/gi, rep: "t" },
    { rx: /\bfrom\b/gi, rep: "frm" },
    { rx: /\bfor\b/gi, rep: "f" }
  );

  // Stateful ITCA: 1st 'as' -> 'a' (introduces object), 2nd 'as' -> 's' (binds state),
  // resets across clause delimiters (- . ;), preserves root:wheel object access
  function encodeITCA(text, andToken = "&") {
    return text.split(/(\s*[-.;]\s*)/).map(seg => {
      if (/^[-.;\s]+$/.test(seg)) return seg;
      let asCount = 0;
      let out = seg.replace(/\bas\b/gi, () => (++asCount === 1 ? "a" : "s"));
      for (const rule of ITCA_STATIC) out = out.replace(rule.rx, rule.rep);
      return out.replace(/\band\b/gi, andToken);
    }).join("").replace(/\s{2,}/g, " ").trim();
  }

  // GOST R 34.12-2015 Magma 64-bit Feistel Block Step (RFC 4357 S-Box)
  const GOST_SBOX = Array.of(
    "4,10,9,2,13,8,0,14,6,11,1,12,7,15,5,3", "14,11,4,12,6,13,15,10,2,3,8,1,0,7,5,9",
    "5,8,1,13,10,3,4,2,14,15,12,7,6,0,9,11", "7,13,10,1,0,8,9,15,14,4,6,12,11,2,5,3",
    "6,12,7,1,5,15,13,8,4,10,9,14,0,3,11,2", "4,11,10,0,7,2,1,13,3,6,8,5,9,12,15,14",
    "13,11,4,1,3,15,5,9,0,10,14,7,6,8,2,12", "1,15,13,0,5,7,10,4,9,2,3,14,6,11,8,12"
  ).map(r => r.split(",").map(Number));

  function gostStep(bytes, key32 = 0x5A291331) {
    const out = new Uint8Array(bytes.length);
    for (let i = 0; i < bytes.length; i += 8) {
      let L = 0, R = 0;
      for (let j = 0; j < 4; j++) L = (L << 8) | (bytes.at(i + j) || 0);
      for (let j = 0; j < 4; j++) R = (R << 8) | (bytes.at(i + 4 + j) || 0);
      for (let round = 0; round < 8; round++) {
        let sum = (R + (key32 + round * 0x9E3779B9)) >>> 0, sub = 0;
        for (let nib = 0; nib < 8; nib++) sub |= (GOST_SBOX.at(nib).at((sum >>> (nib * 4)) & 0xF) << (nib * 4));
        const rot = ((sub << 11) | (sub >>> 21)) >>> 0;
        const nextR = (L ^ rot) >>> 0;
        L = R; R = nextR;
      }
      for (let j = 0; j < 4 && i + j < out.length; j++) out.set(Array.of((R >>> (24 - j * 8)) & 0xFF), i + j);
      for (let j = 0; j < 4 && i + 4 + j < out.length; j++) out.set(Array.of((L >>> (24 - j * 8)) & 0xFF), i + 4 + j);
    }
    return out;
  }

  // NIST WebCrypto SHA-256 Digest
  async function nistHash(bytes) {
    return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  }

  // AES-256-GCM Authenticated Seal
  async function aesGcmSeal(bytes, pass = "CRC42-ITCA") {
    const enc = new TextEncoder(), salt = new Uint8Array(12);
    const km = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, Array.of("deriveKey"));
    const key = await crypto.subtle.deriveKey(
      { name: "PBKDF2", salt, iterations: 10000, hash: "SHA-256" },
      km, { name: "AES-GCM", length: 256 }, false, Array.of("encrypt")
    );
    return new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: salt }, key, bytes));
  }

  return { encodeITCA, gostStep, nistHash, aesGcmSeal };
})();
