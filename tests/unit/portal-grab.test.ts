import { describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";
import { GRAB_SOURCE, marksFromPortal } from "@/lib/attendance/portal-grab";

const cell = (n: number, c: string, label?: string) =>
  `<span style="background-color:${c}" ${label ? `aria-label="${label}"` : ""}><b>${n}</b></span>`;

describe("portal grab", () => {
  it("reads vivid green and red boxes from a day card", () => {
    const dom = new JSDOM(
      `<div><div><div>4<i>Fri</i></div><div>${cell(1, "rgb(211,20,20)")}${cell(5, "rgb(10,92,10)")}</div></div></div>`,
      { runScripts: "outside-only" }
    );
    let copied = "";
    dom.window.prompt = (_m: string, v?: string) =>
      v?.startsWith("AMR1") ? (copied = v) : "2026-12";
    dom.window.eval(GRAB_SOURCE);
    expect(copied).toBe("AMR1 2026-12-04#1=A 2026-12-04#5=P");
  });

  it("reads pastel green/red badges and heading month names like December 2026", () => {
    const dom = new JSDOM(
      `<div><h2>December 2026</h2><div><div>Fri 4</div><div>${cell(1, "rgb(254,226,226)")}${cell(5, "rgb(209,250,229)")}</div></div></div>`,
      { runScripts: "outside-only" }
    );
    let copied = "";
    dom.window.prompt = (_m: string, v?: string) =>
      v?.startsWith("AMR1") ? (copied = v) : "unexpected";
    dom.window.eval(GRAB_SOURCE);
    expect(copied).toBe("AMR1 2026-12-04#1=A 2026-12-04#5=P");
  });

  it("marks uncoloured scheduled classes as not updated", () => {
    const slots = [1, 5, 6].map((periodNo) => ({
      date: "2026-12-04",
      periodNo,
      courseCode: "23CCE213",
    }));
    const r = marksFromPortal("AMR1 2026-12-04#1=A 2026-12-04#5=P", slots);
    expect(r.matched).toBe(2);
    expect(r.marks["2026-12-04#6"]).toBe("U");
  });
});
