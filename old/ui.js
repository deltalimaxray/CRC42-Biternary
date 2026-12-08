let DISC_CBR = false; // false = Variable Bit Rate (VBR), true = 2352-byte Disc Sector CBR
let ATRAC_ON = false, DISC_MINS = 74;
const PKT_FIELDS = [
  { name: "SYNC", bytes: 12 }, { name: "HDR", bytes: 3 }, { name: "MODE", bytes: 1 },
  { name: "DATA", bytes: 2048 }, { name: "EDC", bytes: 4 }, { name: "ZERO", bytes: 8 }, { name: "ECC", bytes: 276 }
];

function renderPacket2352(activeBytes = 0) {
  const box = $("pkt2352");
  if (!box) return;
  box.innerHTML = "";
  const sectors = Math.max(1, Math.ceil((activeBytes || 2048) / 2048));
  PKT_FIELDS.forEach(f => {
    const el = document.createElement("div");
    el.className = "lane";
    el.innerHTML = `${f.name}:<b>${f.bytes}B</b>`;
    box.appendChild(el);
  });
  const totalSec = DISC_MINS * 60 * 75;
  const capMB = ((totalSec * 2352) / 1048576).toFixed(1);
  const userMB = ((totalSec * 2048) / 1048576).toFixed(1);
  const atracMin = ATRAC_ON ? DISC_MINS * 5 : DISC_MINS;
  $("discStats").textContent = `${DISC_MINS}m Disc = ${totalSec.toLocaleString()} sectors · Raw: ${capMB}MB (User: ${userMB}MB) · Used: ${sectors} pkt${ATRAC_ON ? ` · ATRAC 5:1 (~${atracMin}m)` : ""}`;
}

function applyAtracSubband(buf) {
  // MiniDisc-style 3-band sub-band energy masking (Low + Mid + High)
  const out = new Uint8Array(buf.length);
  for (let i = 0; i < buf.length; i++) {
    const prev = i > 0 ? buf.at(i - 1) : 128;
    const cur = buf.at(i);
    const low = (prev + cur) >> 1;
    const high = cur - low;
    const threshold = (100 - QUAL) >> 2;
    const qHigh = Math.abs(high) < threshold ? 0 : (high & ~3);
    out.set(Array.of(Math.min(255, Math.max(0, low + qHigh))), i);
  }
  return out;
}

// 1. Mix uploaded audio (or synth carrier) with live text, register & anchor
function buildPcmBuffer(anchorVal) {
  const len = userSample ? userSample.length : 256;
  const samples = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    const rBit = Number((reg64Val >> BigInt(i % 64)) & 1n);
    const aBit = Number((anchorVal >> BigInt(i % 42)) & 1n);
    const txtByte = data.length ? data.at(i % data.length) : 0;
    if (userSample) {
      const grit = ((txtByte ^ (rBit ? 0x3F : 0) ^ (aBit ? 0x1F : 0)) - 128) >> 3;
      samples.set(Array.of(Math.min(255, Math.max(0, userSample.at(i) + grit))), i);
    } else {
      const carrier = sqBytes.length ? sqBytes.at(i % sqBytes.length) : ((i * 29) & 0xFF);
      samples.set(Array.of(Math.min(255, Math.max(0, ((carrier ^ txtByte) >> 1) + (rBit ? 48 : 0) + (aBit ? 32 : 0)))), i);
    }
  }
  lastPcm = samples;

  // Draw waveform + Disc 2352-byte packet luminance brightness bar
  const cv = $("pcmCv"), ctx = cv.getContext("2d"), step = Math.max(1, Math.floor(len / 256));
  const avgLum = Math.round(samples.reduce((a, b) => a + b, 0) / len);
  ctx.fillStyle = DISC_CBR ? `rgba(16, 185, 129, ${(avgLum / 255) * 0.28})` : "#09090b";
  ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.strokeStyle = isLooping ? "#f59e0b" : "#10b981"; ctx.beginPath();
  for (let i = 0, xIdx = 0; i < len; i += step, xIdx++) {
    const x = (xIdx / 256) * cv.width, y = cv.height - (samples.at(i) / 255) * (cv.height - 6) - 3;
    xIdx === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  }
  ctx.stroke();
  $("pcmInfo").textContent = `${DISC_CBR ? `CBR 2352B · Lum:${avgLum}` : `VBR ${QUAL}%`} · Peak 0x${Math.max(...samples.subarray(0, 256)).toString(16).toUpperCase()}`;
}

// 2. Render 3-row interactive register (13 / 26 / 38|[39|4]0 // 52 /// 64)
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

// 3. Encode VBR or 2352-byte CBR Disc Packets into Base42 URI
function renderStream() {
  if (!sqBytes.length) return;
  let payload = sqBytes;
  if (DISC_CBR) {
    // Pad or slice into exact 2352-byte Red Book CD sector multiples
    const sectors = Math.max(1, Math.ceil(sqBytes.length / 2352));
    payload = new Uint8Array(sectors * 2352);
    payload.set(sqBytes.subarray(0, payload.length));
  }
  const tag = DISC_CBR ? `CBR2352x${payload.length / 2352}` : `VBR${QUAL}`;
  let uri = `data:${mediaMime};b42,${tag},L${payload.length},`;
  for (let i = 0; i < payload.length; i += 5) {
    let ch = ((payload.slice(i, i + 5).reduce((a, b) => (a << 8n) | BigInt(b), 0n) << 2n) | BigInt(i & 3)) & M42;
    uri += toB42(ch, 7) + SYM.charAt((Number(ch) + i) % 6);
  }
  $("ratio").textContent = `${rawSz}B → ${payload.length}B (${tag})`;
  $("imgCrc").textContent = `MEDIA CRC-42 (11): ${strip0(crc42(payload).toString(16).toUpperCase())}`;
  $("imgB42").value = uri;
  renderPacket2352(payload.length); 
}

// 4. Live VBR Media Compressor (Compresses Image OR Audio when slider moves)
async function compressMedia() {
  if (userSample) {
    // Variable Bit Rate (VBR) audio decimation + bit-depth quantization driven by QUAL (5..100%)
    const stride = DISC_CBR ? 1 : Math.max(1, Math.round((105 - QUAL) / 14));
    const qShift = DISC_CBR ? 0 : Math.max(0, Math.floor((100 - QUAL) / 18));
    const outLen = Math.max(64, Math.floor(userSample.length / stride));
    let vbrBuf = new Uint8Array(outLen);
    for (let i = 0; i < outLen; i++) {
      if (ATRAC_ON) vbrBuf = applyAtracSubband(vbrBuf);
      const s = userSample.at(i * stride);
      vbrBuf.set(Array.of(((s >> qShift) << qShift) & 0xFF), i);
    }
    sqBytes = vbrBuf; mediaMime = "audio/pcm-vbr";
    renderStream(); 
    run(false);
    return;
  }
  if (!bmp) return;
  const sc = DISC_CBR ? 1 : (QUAL < 40 ? 0.5 : (QUAL < 70 ? 0.75 : 1));
  const c = Object.assign(document.createElement("canvas"), { width: Math.max(16, Math.round(bmp.width * sc)), height: Math.max(16, Math.round(bmp.height * sc)) });
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  sqBytes = new Uint8Array(await (await new Promise(r => c.toBlob(r, "image/webp", QUAL / 100))).arrayBuffer());
  mediaMime = "image/webp"; renderStream(); run(false);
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

// 6. Event Listeners
if ($("navToggle")) $("navToggle").onclick = () => $("sideNav").classList.toggle("open");
$("cv").onpointerdown = $("cv").onpointermove = e => { if (e.buttons || e.type === "pointerdown") { const r = $("cv").getBoundingClientRect(); CX = Math.min(25, Math.max(0, Math.floor((e.clientX - r.left) / 8))); CY = Math.min(25, Math.max(0, Math.floor((e.clientY - r.top) / 8))); run(true); } };
$("off").oninput = () => run(false);
$("cmp").oninput = () => { QUAL = +$("cmp").value; compressMedia(); };
$("dirBtn").onclick = e => { LTR = !LTR; e.target.textContent = `Dir: ${LTR ? "L→R (MSB)" : "R→L (LSB)"}`; run(false); };
$("foldBtn").onclick = e => { FOLD ^= 1; e.target.textContent = `Fold: 1-Bit (${FOLD ? "Parity" : "Carry"})`; run(false); };
$("binTernBtn").onclick = e => { BIN_MODE = (BIN_MODE + 1) % 3; e.target.textContent = `Bin→Tern: ${"0/1|0/L-M|0/1/2".split("|").at(BIN_MODE)}`; run(false); };
if ($("modeBtn")) $("modeBtn").onclick = e => { DISC_CBR = !DISC_CBR; e.target.textContent = `Mode: ${DISC_CBR ? "Disc 2352B" : "VBR"}`; compressMedia(); };
if ($("atracBtn")) $("atracBtn").onclick = e => { ATRAC_ON = !ATRAC_ON; e.target.textContent = `ATRAC: ${ATRAC_ON ? "On (5:1)" : "Off"}`; compressMedia(); };
if ($("discMinBtn")) $("discMinBtn").onclick = e => {
  DISC_MINS = DISC_MINS === 74 ? 80 : (DISC_MINS === 80 ? 99 : 74);
  e.target.textContent = `Disc: ${DISC_MINS}m`;
  renderPacket2352(sqBytes.length);
};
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
    bmp = null; compressMedia(); triggerResonance(isLooping);
  } else { userSample = null; bmp = await createImageBitmap(f); compressMedia(); if (!isLooping) triggerResonance(false); }
};
$("dlWav").onclick = () => { const len = lastPcm.length, wav = new Uint8Array(44 + len), v = new DataView(wav.buffer), wStr = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); }; wStr(0, "RIFF"); v.setUint32(4, 36 + len, true); v.setUint32(8, 0x20746d66, false); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); wStr(36, "data"); v.setUint32(40, len, true); wav.set(lastPcm, 44); Object.assign(document.createElement("a"), {download: magnetic_res_t${OFF}.wav, href: URL.createObjectURL(new Blob(Array.of(wav), {type: "audio/wav" })) }).click(); };
$("dlPng").onclick = () => Object.assign(document.createElement("a"), { download: b42_t${OFF}.png, href: $("cv").toDataURL() }).click();
$("dlTxt").onclick = () => Object.assign(document.createElement("a"), { download: crc42_t${OFF}.txt, href: URL.createObjectURL(new Blob(Array.of($("sq").textContent + "\n" + $("imgB42").value), { type: "text/plain" })) }).click();
run(false);
