import { describe, expect, it } from "vitest";
import { verifyCollegeEmailFormat } from "@/lib/auth/email-check";

describe("College Email ID Verification", () => {
  it("accepts official Amrita Chennai student email and extracts campus & roll hint", () => {
    const res = verifyCollegeEmailFormat("ch.en.u4cce25099@ch.students.amrita.edu");
    expect(res.valid).toBe(true);
    expect(res.isAmritaDomain).toBe(true);
    expect(res.inferredCampus).toBe("Chennai");
    expect(res.inferredRollHint).toBe("CH.EN.U4CCE25099");
  });

  it("rejects non-Amrita emails", () => {
    const res = verifyCollegeEmailFormat("student@gmail.com");
    expect(res.valid).toBe(false);
    expect(res.isAmritaDomain).toBe(false);
  });
});
