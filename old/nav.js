// nav.js — Shared Left-Sidebar Switch Rail & Cross-Page State Bridge
const PAGES = [
  { href: "index.html", icon: "42", label: "Matrix · Reg" },
  { href: "disc.html",  icon: "CD", label: "CD · MD ATRAC" },
  { href: "media.html", icon: "≈",  label: "Img · PCM Line" },
  { href: "scan.html",  icon: "⎙",  label: "Code-Scan Feed" }
];

(function initNav() {
  const cur = location.pathname.split("/").pop() || "index.html";
  const nav = document.getElementById("sideNav");
  if (!nav) return;
  nav.innerHTML = `<button id="navToggle" title="Toggle Menu">☰</button>` +
    PAGES.map(p => `<a href="${p.href}" class="${cur === p.href ? "active" : ""}" title="${p.label}"><span>${p.icon}</span><small>${p.label}</small></a>`).join("");
  document.getElementById("navToggle").onclick = () => nav.classList.toggle("open");
})();
