const MONTHS = "January February March April May June July August September October November December".split(" ");
const SHORT_MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");

function monthShown() {
  let y;
  let m;
  for (const s of document.querySelectorAll("select")) {
    const t = (s.options[s.selectedIndex]?.text || "").trim();
    if (/^20\d\d$/.test(t)) y = t;
    const idx = MONTHS.findIndex((x) => x.toLowerCase() === t.toLowerCase());
    if (idx >= 0) m = String(idx + 1).padStart(2, "0");
    const sIdx = SHORT_MONTHS.findIndex((x) => x.toLowerCase() === t.toLowerCase());
    if (sIdx >= 0) m = String(sIdx + 1).padStart(2, "0");
  }
  if (y && m) return `${y}-${m}`;

  for (const el of document.querySelectorAll("h1, h2, h3, h4, button, span, div")) {
    if (el.children.length > 2) continue;
    const txt = (el.textContent || "").trim();
    const hm = txt.match(/\b(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(20\d\d)\b/i);
    if (hm) {
      const fullIdx = MONTHS.findIndex((x) => x.toLowerCase() === hm[1].toLowerCase());
      const shIdx = SHORT_MONTHS.findIndex((x) => x.toLowerCase() === hm[1].toLowerCase());
      const idx = fullIdx >= 0 ? fullIdx : shIdx;
      if (idx >= 0) return `${hm[2]}-${String(idx + 1).padStart(2, "0")}`;
    }
  }
  return null;
}

function colour(el) {
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    const b = (getComputedStyle(n).backgroundColor.match(/[\d.]+/g) || []).map(Number);
    if (b.length > 2 && b[3] !== 0) {
      const [r, g, bl] = b;
      if ((g > r * 1.35 && g > bl) || (g - r >= 25 && g > bl + 8)) return "P";
      if ((r > g * 1.4 && r > bl * 1.15) || (r - g >= 25 && r - bl >= 20)) return "A";
    }
    const hint = `${n.getAttribute("title") || ""} ${n.getAttribute("aria-label") || ""} ${typeof n.className === "string" ? n.className : ""}`;
    if (/\bpresent\b/i.test(hint)) return "P";
    if (/\babsent\b/i.test(hint)) return "A";
  }
  return null;
}

function matchDayHeader(txt) {
  return (
    txt.match(/^\s*(\d{1,2})\s*[-/\s]*(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)/i) ||
    txt.match(/^\s*(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s*[-/\s]*(\d{1,2})\b/i)
  );
}

function read() {
  const ym = monthShown();
  const out = {};
  if (!ym) return { ym, out };
  for (const el of document.querySelectorAll("body *")) {
    const p = (el.textContent || "").trim();
    if (el.children.length || !/^[1-8]$/.test(p)) continue;
    const c = colour(el);
    if (!c) continue;
    for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
      const headerTxt = (n.firstElementChild ? n.firstElementChild.textContent : null) || "";
      const d = matchDayHeader(headerTxt) || matchDayHeader(n.textContent || "");
      if (d) {
        const dayNum = Number(d[1]);
        if (dayNum >= 1 && dayNum <= 31) {
          out[`${ym}-${String(dayNum).padStart(2, "0")}#${p}`] = c;
          break;
        }
      }
    }
  }
  return { ym, out };
}

const badge = document.createElement("div");
badge.style.cssText =
  "position:fixed;right:12px;bottom:12px;z-index:99999;background:#a4123f;color:#fff;padding:10px 14px;border-radius:12px;font:600 12px/1.4 sans-serif;box-shadow:0 8px 24px rgba(0,0,0,0.35)";

function renderBadge(summaryText) {
  badge.replaceChildren();
  const line = document.createElement("div");
  line.textContent = `CCE Sem 4 Synced: ${summaryText}`;
  const link = document.createElement("a");
  link.href = "https://cce-sem4-attendance-ai.vercel.app";
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.textContent = "Return to Attendance App →";
  link.style.cssText =
    "display:inline-block;margin-top:4px;color:#fde68a;text-decoration:underline;font-weight:700";
  badge.append(line, link);
  if (!badge.isConnected) document.body.appendChild(badge);
}

let timer;
async function sync() {
  const { ym, out } = read();
  const n = Object.keys(out).length;
  if (!n) return;
  const { months = {} } = await chrome.storage.local.get("months");
  months[ym] = out;
  await chrome.storage.local.set({ months, at: Date.now() });
  const summary = Object.entries(months)
    .map(([k, v]) => `${k} (${Object.keys(v).length})`)
    .join(", ");
  renderBadge(summary);
}

new MutationObserver((m) => {
  if (m.every((x) => badge.contains(x.target) || x.target === badge)) return;
  clearTimeout(timer);
  timer = setTimeout(sync, 1000);
}).observe(document.body, { subtree: true, childList: true, attributes: true });

sync();
