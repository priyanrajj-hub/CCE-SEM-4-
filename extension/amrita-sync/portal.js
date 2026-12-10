const MONTHS = "January February March April May June July August September October November December".split(" ");

function monthShown() {
  let y;
  let m;
  for (const s of document.querySelectorAll("select")) {
    const t = (s.options[s.selectedIndex]?.text || "").trim();
    if (/^20\d\d$/.test(t)) y = t;
    if (MONTHS.includes(t)) m = String(MONTHS.indexOf(t) + 1).padStart(2, "0");
  }
  return y && m ? `${y}-${m}` : null;
}

function colour(el) {
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    const b = (getComputedStyle(n).backgroundColor.match(/[\d.]+/g) || []).map(Number);
    if (b.length > 2 && b[3] !== 0) {
      if (b[1] > b[0] * 1.5 && b[1] > b[2]) return "P";
      if (b[0] > b[1] * 1.8 && b[0] > b[2] * 1.2) return "A";
      return null;
    }
  }
  return null;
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
      const d = (n.textContent || "").match(/^\s*(\d{1,2})\s*(Mon|Tue|Wed|Thu|Fri|Sat|Sun)/);
      if (d) {
        out[`${ym}-${d[1].padStart(2, "0")}#${p}`] = c;
        break;
      }
    }
  }
  return { ym, out };
}

const badge = document.createElement("div");
badge.style.cssText =
  "position:fixed;right:12px;bottom:12px;z-index:99999;background:#a4123f;color:#fff;padding:10px 14px;border-radius:12px;font:600 12px/1.4 sans-serif;box-shadow:0 8px 24px rgba(0,0,0,0.35)";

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
  badge.innerHTML = `<div>CCE Sem 4 Synced: ${summary}</div><a href="https://cce-sem4-attendance-ai.vercel.app" target="_blank" rel="noreferrer" style="display:inline-block;margin-top:4px;color:#fde68a;text-decoration:underline;font-weight:700">Return to Attendance App →</a>`;
  if (!badge.isConnected) document.body.appendChild(badge);
}

new MutationObserver((m) => {
  if (m.every((x) => badge.contains(x.target) || x.target === badge)) return;
  clearTimeout(timer);
  timer = setTimeout(sync, 1000);
}).observe(document.body, { subtree: true, childList: true, attributes: true });

sync();
