import { slotKey, type HistorySlot, type Mark } from "@/lib/attendance/history";

// Runs inside the student's own logged-in attendance tab on students.amrita.edu.
// Reads cell background colours only and prompts the student to copy the AMR1 code; sends nothing over the network.
export const GRAB_SOURCE = `(function(){
var M="January February March April May June July August September October November December".split(" ");
var y,m;[].forEach.call(document.querySelectorAll("select"),function(s){var t=((s.options[s.selectedIndex]||{}).text||"").trim();if(/^20\\d\\d$/.test(t))y=t;if(M.indexOf(t)>=0)m=("0"+(M.indexOf(t)+1)).slice(-2)});
var ym=y&&m?y+"-"+m:prompt("Which month is on screen? (YYYY-MM)","2026-12");if(!ym)return;
var out=[];[].forEach.call(document.querySelectorAll("body *"),function(el){
var p=(el.textContent||"").trim();if(el.children.length||!/^[1-8]$/.test(p))return;
var c=null,n=el;while(n&&n!==document.body){var b=(getComputedStyle(n).backgroundColor.match(/[\\d.]+/g)||[]).map(Number);
if(b.length>2&&b[3]!==0){if(b[1]>b[0]*1.5&&b[1]>b[2])c="P";else if(b[0]>b[1]*1.8&&b[0]>b[2]*1.2)c="A";break}n=n.parentElement}
if(!c)return;for(n=el.parentElement;n&&n!==document.body;n=n.parentElement){var d=(n.textContent||"").match(/^\\s*(\\d{1,2})\\s*(Mon|Tue|Wed|Thu|Fri|Sat|Sun)/);
if(d){out.push(ym+"-"+("0"+d[1]).slice(-2)+"#"+p+"="+c);break}}});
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
