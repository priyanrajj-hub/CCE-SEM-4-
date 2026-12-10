import { describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";
import { GRAB_SOURCE, marksFromPortal } from "@/lib/attendance/portal-grab";

const cell = (n: number, c: string) => `<span style="background-color:${c}"><b>${n}</b></span>`;

describe("portal grab", () => {
  it("reads green and red boxes from a day card", () => {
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
