import { slotKey, type HistorySlot, type Mark } from "@/lib/attendance/history";

// Runs inside the student's own logged-in attendance tab on students.amrita.edu.
// Reads cell background colours & aria/title hints only; sends nothing over the network.
export const GRAB_SOURCE = `(function(){
var M="January February March April May June July August September October November December".split(" ");
var S="Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
var y,m;[].forEach.call(document.querySelectorAll("select"),function(s){var t=((s.options[s.selectedIndex]||{}).text||"").trim();if(/^20\\d\\d$/.test(t))y=t;var fi=M.findIndex(function(x){return x.toLowerCase()===t.toLowerCase()});if(fi>=0)m=("0"+(fi+1)).slice(-2);var si=S.findIndex(function(x){return x.toLowerCase()===t.toLowerCase()});if(si>=0)m=("0"+(si+1)).slice(-2)});
if(!(y&&m)){[].forEach.call(document.querySelectorAll("h1,h2,h3,h4,button,span,div"),function(el){if(y&&m)return;if(el.children.length>2)return;var hm=(el.textContent||"").trim().match(/\\b(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\\s+(20\\d\\d)\\b/i);if(hm){var fi=M.findIndex(function(x){return x.toLowerCase()===hm[1].toLowerCase()});var si=S.findIndex(function(x){return x.toLowerCase()===hm[1].toLowerCase()});var idx=fi>=0?fi:si;if(idx>=0){y=hm[2];m=("0"+(idx+1)).slice(-2)}}})}
var ym=y&&m?y+"-"+m:prompt("Which month is on screen? (YYYY-MM)","2026-12");if(!ym)return;
function md(t){return t.match(/^\\s*(\\d{1,2})\\s*[-\\/\\s]*(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)/i)||t.match(/^\\s*(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\\s*[-\\/\\s]*(\\d{1,2})\\b/i)}
var out=[];[].forEach.call(document.querySelectorAll("body *"),function(el){
var p=(el.textContent||"").trim();if(el.children.length||!/^[1-8]$/.test(p))return;
var c=null,n=el;while(n&&n!==document.body){var b=(getComputedStyle(n).backgroundColor.match(/[\\d.]+/g)||[]).map(Number);
if(b.length>2&&b[3]!==0){if((b[1]>b[0]*1.35&&b[1]>b[2])||(b[1]-b[0]>=25&&b[1]>b[2]+8)){c="P";break}else if((b[0]>b[1]*1.4&&b[0]>b[2]*1.15)||(b[0]-b[1]>=25&&b[0]-b[2]>=20)){c="A";break}}
var h=(n.getAttribute("title")||"")+" "+(n.getAttribute("aria-label")||"")+" "+(typeof n.className==="string"?n.className:"");
if(/\\bpresent\\b/i.test(h)){c="P";break}if(/\\babsent\\b/i.test(h)){c="A";break}
n=n.parentElement}
if(!c)return;for(n=el.parentElement;n&&n!==document.body;n=n.parentElement){var ht=(n.firstElementChild?n.firstElementChild.textContent:"")||"";var d=md(ht)||md(n.textContent||"");
if(d){var dn=Number(d[1]);if(dn>=1&&dn<=31){out.push(ym+"-"+("0"+dn).slice(-2)+"#"+p+"="+c);break}}}});
if(!out.length){alert("No green or red class boxes found on this page.");return}
prompt(out.length+" classes read. Copy this and paste it in the attendance app:","AMR1 "+out.join(" "))})()`;

export const BOOKMARKLET = "javascript:" + encodeURIComponent(GRAB_SOURCE);

/** Marks for every scheduled slot in the pasted months; slots the portal has not coloured become "U". */
export function marksFromPortal(
  text: string,
  slots: HistorySlot[]
): { marks: Record<string, Mark>; matched: number } {
  const found = new Map<string, Mark>();
  for (const x of text.matchAll(/(\d{4}-\d{2}-\d{2}#[1-8])=([PA])/g)) {
    found.set(x[1], x[2] as Mark);
  }
  const months = new Set([...found.keys()].map((k) => k.slice(0, 7)));
  const marks: Record<string, Mark> = {};
  let matched = 0;
  for (const s of slots) {
    if (!months.has(s.date.slice(0, 7))) continue;
    const m = found.get(slotKey(s));
    if (m) matched++;
    marks[slotKey(s)] = m ?? "U";
  }
  return { marks, matched };
}
