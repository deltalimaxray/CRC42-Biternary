// ui.js — v2.0 Home Matrix & Register Controller (Built on Lib42)
const $ = id => document.getElementById(id);
const { M42, strip0, crc42, rot42, pinSync, toTrits, tritsToBinary, formatBiternary, parseWidths } = window.Lib42;

let MSB = false, FOLD = 0, TB_MODE = 0, REG_SYNC = false, CX = 0, CY = 0, OFF = 0;
let regVal = 0n;

const REG_BLOCKS = Array.of(
  { id: "R1A", prefix: "13", widths: parseWidths("2×5 +2, +1"), under: false },
  { id: "R1B", prefix: "26", widths: parseWidths("2×5 +2, +1"), under: false },
  { id: "R1C", prefix: "38|[39|4]0", widths: parseWidths("2×5 +2, +1 +1"), under: false },
  { id: "R2C", prefix: "// 52", widths: parseWidths("2×5 +2"), under: true },
  { id: "R3C", prefix: "/// 64", widths: parseWidths("2×5 +2"), under: true }
);

const cleanFeed = str => str.replace(/[\x00-\x1F\x7F]/g, "").replace(/^(STAMP|R\d{2}|ANCHR)\s*\|.*$/gm, "").trim();

const lace42 = v => {
  const hex = strip0(v.toString(16).toUpperCase());
  const dec = strip0((v % 1000000000000n).toString(10));
  const fold = FOLD ? (Number(v / 1000000000000n) & 1) : +(v >= 1000000000000n);
  return `${hex}:${dec}:${fold}`;
};

function renderRegister() {
  const box = $("regGrid");
  box.innerHTML = "";
  let cursor = 0;
  REG_BLOCKS.forEach(blk => {
    const cell = document.createElement("div");
    cell.className = "reg-cell" + (blk.under ? " under" : "");
    const sep = document.createElement("span");
    sep.className = "sep";
    sep.textContent = blk.prefix;
    cell.appendChild(sep);

    blk.widths.forEach(w => {
      const start = cursor, mask = ((1n << BigInt(w)) - 1n) << BigInt(start);
      const slice = Number((regVal & mask) >> BigInt(start));
      const el = document.createElement("div");
      el.className = "lane";
      el.innerHTML = `${w}b:<b>${slice.toString(2).padStart(w, "0")}</b>`;
      el.onclick = () => {
        regVal = (regVal & ~mask) | (BigInt((slice + 1) % (1 << w)) << BigInt(start));
        run(false);
      };
      cell.appendChild(el);
      cursor += w;
    });
    box.appendChild(cell);
  });
}

function run(fromCv = false) {
  if (!fromCv) { OFF = +$("off").value; CX = OFF % 26; CY = Math.floor((OFF * 26) / 42); }
  else { OFF = Math.min(41, Math.floor(((CY * 26 + CX) * 42) / 676)); $("off").value = OFF; }

  const rawBytes = new TextEncoder().encode(cleanFeed($("inp").value));
  const regFold = REG_SYNC ? ((regVal ^ (regVal >> 42n)) & M42) : 0n;
  const root = pinSync(crc42(rawBytes) ^ regFold, MSB);
  const lines = Array.of(`STAMP | ${lace42(root)}`), grid = Array.of(toTrits(root, MSB));
  let roll = rot42(root, OFF);

  for (let r = 0; r < 24; r++) {
    const ch = rawBytes.slice(r * 4, (r + 1) * 4);
    roll = pinSync(rot42(crc42(ch.length ? ch : new Uint8Array(2).fill(r), roll), OFF), MSB);
    grid.push(toTrits(roll, MSB));
    if (r < 6) lines.push(`R${String(r + 1).padStart(2, "0")}   | ${lace42(roll)}`);
  }

  const anchor = pinSync(rot42((roll ^ root) & M42, OFF + CX + CY), MSB);
  const anchrTrits = toTrits(anchor, MSB);
  const recoveredBin = tritsToBinary(anchrTrits, MSB);
  grid.push(anchrTrits);
  lines.push(`ANCHR | ${lace42(anchor)}`);

  const q = $("searchInp").value.trim();
  const pure42 = q ? crc42(new TextEncoder().encode(q)) : 0n;
  $("searchMode").textContent = q ? "CRC-42 ALONE" : "Idle";
  $("searchOut").textContent = q ? `${strip0(pure42.toString(16).toUpperCase())} (${pure42.toString(10)})` : "";

  $("offVal").textContent = OFF;
  $("cx").textContent = CX;
  $("cy").textContent = CY;
  $("stampOut").textContent = lace42(root);
  $("anchrOut").innerHTML = `${anchrTrits.join("")} · ${strip0(anchor.toString(8))}<br><span class="highlight">${formatBiternary(recoveredBin, MSB, TB_MODE)}</span>`;
  $("sq").textContent = lines.join("\n");
  $("cellInfo").textContent = `Tune ${OFF}/41 · (${CX},${CY})=${grid.at(CY).at(CX)}`;

  const ctx = $("cv").getContext("2d"), pal = "#121416|#5ca904|#f5820d".split("|");
  grid.forEach((row, y) => row.forEach((t, x) => { ctx.fillStyle = pal.at(t); ctx.fillRect(x * 8, y * 8, 8, 8); }));
  ctx.strokeStyle = "#ffffff";
  ctx.strokeRect(CX * 8 + 0.5, 0.5, 7, 207);
  ctx.strokeRect(0.5, CY * 8 + 0.5, 207, 7);

  renderRegister();
}

$("cv").onpointerdown = $("cv").onpointermove = e => {
  if (e.buttons || e.type === "pointerdown") {
    const r = $("cv").getBoundingClientRect();
    CX = Math.min(25, Math.max(0, Math.floor((e.clientX - r.left) / 8)));
    CY = Math.min(25, Math.max(0, Math.floor((e.clientY - r.top) / 8)));
    run(true);
  }
};
$("off").oninput = () => run(false);
$("inp").oninput = () => run(false);
$("searchInp").oninput = () => run(false);
$("dirBtn").onclick = e => { MSB = !MSB; e.target.textContent = `Dir: ${MSB ? "L→R (MSB)" : "R→L (LSB)"}`; run(false); };
$("foldBtn").onclick = e => { FOLD ^= 1; e.target.textContent = `Fold: 1-Bit (${FOLD ? "Parity" : "Carry"})`; run(false); };
$("tbBtn").onclick = e => { TB_MODE = (TB_MODE + 1) % 3; e.target.textContent = `Tern→Bin: ${"0/1|0/L-M|0/1/2".split("|").at(TB_MODE)}`; run(false); };
$("regSyncBtn").onclick = e => { REG_SYNC = !REG_SYNC; e.target.textContent = `Reg→Feed: ${REG_SYNC ? "On" : "Off"}`; run(false); };
$("flushBtn").onclick = () => { regVal = 0n; run(false); };

run(false);
