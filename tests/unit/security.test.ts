import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import {
  isAllowedSameOrigin,
  isValidAmr1Payload,
  maskEmail,
  maskName,
  maskRollNo,
  sanitizeUserText,
} from "@/lib/security";

describe("Cybersecurity Controls & Data Protection", () => {
  it("blocks cross-origin state-mutating requests", () => {
    const goodReq = new NextRequest("https://cce-sem4-attendance-ai.vercel.app/api/chat", {
      method: "POST",
      headers: {
        origin: "https://cce-sem4-attendance-ai.vercel.app",
        host: "cce-sem4-attendance-ai.vercel.app",
      },
    });
    expect(isAllowedSameOrigin(goodReq)).toBe(true);

    const evilReq = new NextRequest("https://cce-sem4-attendance-ai.vercel.app/api/chat", {
      method: "POST",
      headers: {
        origin: "https://evil-attacker.example",
        host: "cce-sem4-attendance-ai.vercel.app",
      },
    });
    expect(isAllowedSameOrigin(evilReq)).toBe(false);
  });

  it("validates AMR1 payloads strictly and rejects script/malformed injections", () => {
    expect(isValidAmr1Payload("AMR1 2026-12-04#1=A 2026-12-04#5=P")).toBe(true);
    expect(isValidAmr1Payload("AMR1 <script>alert(1)</script>")).toBe(false);
    expect(isValidAmr1Payload("AMR1 2026-12-04#9=P")).toBe(false);
    expect(isValidAmr1Payload("not-amr1")).toBe(false);
  });

  it("strips dangerous ASCII control characters while preserving text", () => {
    expect(sanitizeUserText("Hello\x00World\x07!")).toBe("HelloWorld!");
  });

  it("ensures extension scripts do not use innerHTML or eval and config sets strict security headers", () => {
    const portalJs = fs.readFileSync(
      path.resolve(process.cwd(), "extension/amrita-sync/portal.js"),
      "utf-8"
    );
    const appJs = fs.readFileSync(
      path.resolve(process.cwd(), "extension/amrita-sync/app.js"),
      "utf-8"
    );
    expect(portalJs).not.toContain("innerHTML");
    expect(appJs).not.toContain("innerHTML");
    expect(portalJs).not.toContain("eval(");

    const nextCfg = fs.readFileSync(path.resolve(process.cwd(), "next.config.ts"), "utf-8");
    expect(nextCfg).toContain("Content-Security-Policy");
    expect(nextCfg).toContain("Strict-Transport-Security");
    expect(nextCfg).toContain("X-Frame-Options");
    expect(nextCfg).toContain("X-Content-Type-Options");
    expect(nextCfg).toContain("Referrer-Policy");
    expect(nextCfg).toContain("poweredByHeader: false");
  });

  it("masks personal name, roll number, and college email for privacy", () => {
    expect(maskName("Arjun Kumar")).toBe("A•••• K••••");
    expect(maskName("Sita R")).toBe("S••• R");
    expect(maskName("")).toBe("CCE Student");

    expect(maskRollNo("CH.EN.U4CCE25099")).toBe("CH.EN.••••••••99");
    expect(maskRollNo("")).toBe("Hidden");

    expect(maskEmail("ch.en.u4cce25099@ch.students.amrita.edu")).toBe(
      "ch••••99@ch.students.amrita.edu"
    );
    expect(maskEmail("invalid")).toBe("Verified");
  });

  it("masks classmate display names at the Supabase RPC layer and never leaks PII", () => {
    const schemaSql = fs.readFileSync(
      path.join(process.cwd(), "supabase", "migrations", "001_initial_schema.sql"),
      "utf8"
    );
    const rpcSection = schemaSql.slice(
      schemaSql.indexOf("CREATE OR REPLACE FUNCTION public.get_connected_classmates()")
    );
    expect(rpcSection).toContain("left(btrim(p.name), 1) || repeat('*'");
    expect(rpcSection).not.toContain("p.roll_no");
    expect(rpcSection).not.toContain("p.email");
  });
});
