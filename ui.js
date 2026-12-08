// 1. Mix uploaded audio (or synth carrier) with live text, 64-bit register & 42-bit anchor
function buildPcmBuffer(anchorVal) {
  const len = userSample ? userSample.length : 256;
  const samples = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    const rBit = Number((reg64Val >> BigInt(i % 64)) & 1n);
    const aBit = Number((anchorVal >> BigInt(i % 42)) & 1n);
    const txtByte = data.length ? data.at(i % data.length) : 0;
    if (userSample) {
      // Blend real decoded audio sample with subtle magnetic register/text resonance
      const grit = ((txtByte ^ (rBit ? 0x3F : 0) ^ (aBit ? 0x1F : 0)) - 128) >> 3;
      samples.set(Array.of(Math.min(255, Math.max(0, userSample.at(i) + grit))), i);
    } else {
      const carrier = sqBytes.length ? sqBytes.at(i % sqBytes.length) : ((i * 29) & 0xFF);
      samples.set(Array.of(Math.min(255, Math.max(0, ((carrier ^ txtByte) >> 1) + (rBit ? 48 : 0) + (aBit ? 32 : 0)))), i);
    }
  }
  lastPcm = samples;

  // Draw oscilloscope waveform across #pcmCv
  const cv = $("pcmCv"), ctx = cv.getContext("2d"), step = Math.max(1, Math.floor(len / 256));
  ctx.clearRect(0, 0, cv.width, cv.height); ctx.strokeStyle = isLooping ? "#f59e0b" : "#10b981"; ctx.beginPath();
  for (let i = 0, xIdx = 0; i < len; i += step, xIdx++) {
    const x = (xIdx / 256) * cv.width, y = cv.height - (samples.at(i) / 255) * (cv.height - 6) - 3;
    xIdx === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  }
  ctx.stroke();
  $("pcmInfo").textContent = `${userSample ? `Audio Loop (${(len / 8000).toFixed(2)}s)` : "Synth"} · Peak 0x${Math.max(...samples.subarray(0, 256)).toString(16).toUpperCase()}`;
}

// 2. Render 3-row 64-bit interactive register (13 / 13 / 14 // 12 /// 12)
function renderReg64() {
  const container = $("reg64"); container.innerHTML = ""; let bitCursor = 0;
  REG_BLOCKS.forEach(blk => {
    const cell = document.createElement("div"); cell.className = "reg-cell" + (blk.under ? " under" : "");
    if (blk.prefix) { const sep = document.createElement("span"); sep.className = "sep"; sep.textContent = blk.prefix; cell.appendChild(sep); }
    blk.widths.forEach(w => {
      const start = bitCursor, mask = ((1n << BigInt(w)) - 1n) << BigInt(start), slice = Number((reg64Val & mask) >> BigInt(start));
      const el = document.createElement("div"); el.className = "lane"; el.innerHTML = `${w}b:<b>${slice.toString(2).padStart(w, "0")}</b>`;
      el.onclick = () => { reg64Val = (reg64Val & ~mask) | (BigInt((slice + 1) % (1 << w)) << BigInt(start)); run(false); if (!isLooping) triggerResonance(false); };
      cell.appendChild(el); bitCursor += w;
    });
    container.appendChild(cell);
  });
}

// 3. Encode compressed WebP or audio bytes into Base42 URI
function renderStream() {
  if (!sqBytes.length) return;
  let uri = `data:${mediaMime};b42,L${sqBytes.length},`;
  for (let i = 0; i < sqBytes.length; i += 5) {
    let ch = ((sqBytes.slice(i, i + 5).reduce((a, b) => (a << 8n) | BigInt(b), 0n) << 2n) | BigInt(i & 3)) & M42;
    uri += toB42(ch, 7) + SYM.charAt((Number(ch) + i) % 6);
  }
  $("ratio").textContent = `${rawSz}B → ${sqBytes.length}B (${rawSz ? Math.round((1 - sqBytes.length / rawSz) * 100) : 0}% saved)`;
  $("imgCrc").textContent = `MEDIA CRC-42 (11): ${strip0(crc42(sqBytes).toString(16).toUpperCase())}`;
  $("imgB42").value = uri;
}

// 4. WebP image compression pipeline
async function compressImg() {
  if (!bmp) return;
  const sc = QUAL < 40 ? 0.5 : (QUAL < 70 ? 0.75 : 1);
  const c = Object.assign(document.createElement("canvas"), { width: Math.max(16, Math.round(bmp.width * sc)), height: Math.max(16, Math.round(bmp.height * sc)) });
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  sqBytes = new Uint8Array(await (await new Promise(r => c.toBlob(r, "image/webp", QUAL / 100))).arrayBuffer());
  mediaMime = "image/webp"; renderStream(); run(false); if (!isLooping) triggerResonance(false);
}

// 5. Main CRC-42 & 26x26 Biternary matrix update loop
function run(fromCv = false) {
  QUAL = +$("cmp").value;
  if (!fromCv) { OFF = +$("off").value; CX = OFF % 26; CY = Math.floor((OFF * 26) / 42); }
  else { OFF = Math.min(41, Math.floor(((CY * 26 + CX) * 42) / 676)); $("off").value = OFF; }
  const root = pin9(crc42(data) ^ ((reg64Val ^ (reg64Val >> 42n)) & M42)), lines = [`STAMP | ${lace42(root)}`], grid = [toTrits(root)];
  let roll = rot42(root, OFF);
  for (let r = 0; r < 24; r++) {
    const ch = data.slice(r * 4, (r + 1) * 4);
    roll = pin9(rot42(crc42(ch.length ? ch : new Uint8Array(2).fill(r), roll), OFF));
    grid.push(toTrits(roll)); if (r < 6) lines.push(`R${String(r + 1).padStart(2, "0")}   | ${lace42(roll)}`);
  }
  const anchor = pin9(rot42((roll ^ root) & M42, OFF + CX + CY));
  grid.push(toTrits(anchor)); lines.push(`ANCHR | ${lace42(anchor)}`);
  const q = $("searchInp").value.trim(), pure42 = q ? crc42(new TextEncoder().encode(q)) : 0n;
  $("searchMode").textContent = q ? "CRC-42 ALONE" : "Idle";
  $("searchOut").textContent = q ? `${strip0(pure42.toString(16).toUpperCase())} (${pure42.toString(10)})` : "";
  $("offVal").textContent = OFF; $("cx").textContent = CX; $("cy").textContent = CY; $("cmpVal").textContent = QUAL;
  $("stampOut").textContent = lace42(root);
  $("anchrOut").innerHTML = `${grid.at(25).join("")} · ${strip0(anchor.toString(8))}<br><span class="highlight">${binAsTernary(anchor)}</span>`;
  $("sq").textContent = lines.join("\n"); $("cellInfo").textContent = `Tune ${OFF}/41 · (${CX},${CY})=${grid.at(CY).at(CX)}`;
  const ctx = $("cv").getContext("2d"), pal = "#18181b|#10b981|#f59e0b".split("|");
  grid.forEach((row, y) => row.forEach((t, x) => { ctx.fillStyle = pal.at(t); ctx.fillRect(x * 8, y * 8, 8, 8); }));
  ctx.strokeStyle = "#38bdf8"; ctx.strokeRect(CX * 8 + 0.5, 0.5, 7, 207); ctx.strokeRect(0.5, CY * 8 + 0.5, 207, 7);
  renderReg64(); buildPcmBuffer(anchor); if (isLooping) triggerResonance(true);
}

// 6. UI Event Listeners & File Loader (Decodes real audio via WebAudio API)
$("cv").onpointerdown = $("cv").onpointermove = e => { if (e.buttons || e.type === "pointerdown") { const r = $("cv").getBoundingClientRect(); CX = Math.min(25, Math.max(0, Math.floor((e.clientX - r.left) / 8))); CY = Math.min(25, Math.max(0, Math.floor((e.clientY - r.top) / 8))); run(true); } };
$("off").oninput = () => run(false); $("cmp").oninput = () => { run(false); compressImg(); };
$("dirBtn").onclick = e => { LTR = !LTR; e.target.textContent = `Dir: ${LTR ? "L→R (MSB)" : "R→L (LSB)"}`; run(false); };
$("foldBtn").onclick = e => { FOLD ^= 1; e.target.textContent = `Fold: 1-Bit (${FOLD ? "Parity" : "Carry"})`; run(false); };
$("binTernBtn").onclick = e => { BIN_MODE = (BIN_MODE + 1) % 3; e.target.textContent = `Bin→Tern: ${"0/1|0/L-M|0/1/2".split("|").at(BIN_MODE)}`; run(false); };
$("loopBtn").onclick = e => { isLooping = !isLooping; e.target.textContent = `⟳ Loop: ${isLooping ? "On" : "Off"}`; if (isLooping) triggerResonance(true); else if (loopNode) { try { loopNode.stop(); } catch {} loopNode = null; } run(false); };
$("pcmCv").onclick = () => triggerResonance(false);
$("flushBtn").onclick = () => { reg64Val = 0n; run(false); if (!isLooping) triggerResonance(false); };
$("inp").oninput = e => { data = new TextEncoder().encode(e.target.value); run(false); };
$("searchInp").oninput = () => run(false);
$("file").onchange = async e => {
  const f = e.target.files.item(0); if (!f) return; rawSz = f.size;
  const rawBuf = await f.arrayBuffer();
  if (f.type.startsWith("audio/")) {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const decoded = await audioCtx.decodeAudioData(rawBuf.slice(0)), ch0 = decoded.getChannelData(0);
    const step = Math.max(1, Math.floor(decoded.sampleRate / 8000)), maxSmp = Math.min(16000, Math.floor(ch0.length / step));
    userSample = new Uint8Array(maxSmp);
    for (let i = 0; i < maxSmp; i++) userSample.set(Array.of(Math.min(255, Math.max(0, Math.round((ch0.at(i * step) + 1) * 127.5)))), i);
    sqBytes = new Uint8Array(rawBuf).slice(0, 8192); mediaMime = f.type; renderStream(); run(false); triggerResonance(isLooping);
  } else { userSample = null; bmp = await createImageBitmap(f); compressImg(); }
};
$("dlWav").onclick = () => { const len = lastPcm.length, wav = new Uint8Array(44 + len), v = new DataView(wav.buffer), wStr = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); }; wStr(0, "RIFF"); v.setUint32(4, 36 + len, true); v.setUint32(8, 0x20746d66, false); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); wStr(36, "data"); v.setUint32(40, len, true); wav.set(lastPcm, 44); Object.assign(document.createElement("a"), { download: `magnetic_res_t${OFF}.wav`, href: URL.createObjectURL(new Blob(Array.of(wav), { type: "audio/wav" })) }).click(); };
$("dlPng").onclick = () => Object.assign(document.createElement("a"), { download: `b42_t${OFF}.png`, href: $("cv").toDataURL() }).click();
$("dlTxt").onclick = () => Object.assign(document.createElement("a"), { download: `crc42_t${OFF}.txt`, href: URL.createObjectURL(new Blob(Array.of($("sq").textContent + "\n" + $("imgB42").value), { type: "text/plain" })) }).click();
run(false);
