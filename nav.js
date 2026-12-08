// nav.js — v2.0 7-Page Switch Rail
const PAGES = [
  { href: "index.html",   icon: "42", label: "42 Matrix" },
  { href: "cipher.html",  icon: "🔐", label: "ITCA · Cipher" },
  { href: "decoder.html", icon: "B42", label: "B42 Decode" },
  { href: "dict.html",    icon: "文", label: "Glyph Dict" },
  { href: "disc.html",    icon: "CD", label: "D2™ · D1™ ATRAC" },
  { href: "media.html",   icon: "≈",  label: "IMG · PCM Line" },
  { href: "scan.html",    icon: "⎙",  label: "Code-Scan" }
];

(function initNav() {
  const cur = location.pathname.split("/").pop() || "index.html";
  const nav = document.getElementById("sideNav");
  if (!nav) return;
  nav.innerHTML = `<button id="navToggle" title="Toggle Menu">☰</button>` +
    PAGES.map(p => `<a href="${p.href}" class="${cur === p.href ? "active" : ""}" title="${p.label}"><span>${p.icon}</span><small>${p.label}</small></a>`).join("");
  document.getElementById("navToggle").onclick = () => nav.classList.toggle("open");
})();
