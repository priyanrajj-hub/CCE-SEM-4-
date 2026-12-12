import { expect, test } from "@playwright/test";

test.describe("Amrita CCE Sem IV PWA — End-to-End Flow", () => {
  test("walks through disclaimer, onboarding, dashboard risk pinning, calendar holiday, and AI chat", async ({
    page,
  }) => {
    await page.goto("/");

    // 1. First-launch Disclaimer modal
    await expect(page.getByText("Unofficial Student Tool — Important Notice")).toBeVisible();
    await page.getByRole("button", { name: "I understand" }).click();

    // 2. Onboarding: load sample Sem IV data
    await expect(page.getByText("II Year B.Tech CCE (Sem IV) Setup")).toBeVisible();
    await page.getByRole("button", { name: /Load Sample Sem IV Data/i }).click();

    // 3. Today tab is active
    await expect(page.getByText(/Evening Alert Preview/i)).toBeVisible();

    // 4. Attendance tab: VERY RISKY pinned to top, 3 figures, What-If simulator, Fill Past Classes
    await page.getByRole("navigation", { name: "Mobile navigation" }).getByRole("button", { name: "Attendance" }).click();
    await expect(page.getByText("VERY RISKY: ATTEND CLASS").first()).toBeVisible();
    await expect(page.getByText("Confirmed").first()).toBeVisible();
    await expect(page.getByText("Expected").first()).toBeVisible();
    await expect(page.getByText("Worst Case").first()).toBeVisible();
    await expect(page.getByText(/What-If Absence Simulator/i)).toBeVisible();
    await page.getByRole("button", { name: /Fill Past Classes/i }).click();
    await expect(page.getByText(/Fill Past Classes \(18 Nov 2026/i)).toBeVisible();
    await expect(page.getByText(/Import directly from your logged-in students.amrita.edu tab/i)).toBeVisible();
    await page.getByRole("button", { name: "Close" }).click();

    // 5. Calendar tab: Weekly Timetable Matrix + 25 Dec holiday -> "No classes"
    await page.getByRole("navigation", { name: "Mobile navigation" }).getByRole("button", { name: "Calendar" }).click();
    await expect(page.getByText(/Official II CCE Weekly Timetable Matrix/i)).toBeVisible();
    await expect(page.getByText("AY 2026-27 Sem IV Academic Calendar (90 CDs)")).toBeVisible();
    await page.locator('input[type="date"]').first().fill("2026-12-25");
    await expect(page.getByText(/No classes/i)).toBeVisible();

    // 6. Chat tab: test cited RAG + unanswerable fallback
    await page.getByRole("navigation", { name: "Mobile navigation" }).getByRole("button", { name: "Chat" }).click();
    await page.getByRole("button", { name: "Can I skip Friday?" }).click();
    await expect(page.getByText(/projection/i).first()).toBeVisible({ timeout: 10000 });

    const chatInput = page.getByPlaceholder(/Ask e.g./i);
    await chatInput.fill("What is the hostel mess menu on Tuesday?");
    await page.getByRole("button", { name: "Send message" }).click();
    await expect(page.getByText("I couldn't find that in the college documents.")).toBeVisible({
      timeout: 10000,
    });

    // 7. Guide Video modal & Profile Log Out
    await page.getByRole("button", { name: "Watch How-To Walkthrough Video" }).click();
    await expect(page.getByText(/Complete Walkthrough Video — Amrita CCE Sem IV/i)).toBeVisible();
    await page.getByRole("button", { name: "Close video guide" }).click();

    await page.getByRole("navigation", { name: "Mobile navigation" }).getByRole("button", { name: "Profile" }).click();
    await page.getByRole("button", { name: /Log Out \(Switch Student\)/i }).click();
    await expect(page.getByText("II Year B.Tech CCE (Sem IV) Setup")).toBeVisible();
  });

  test("fits narrow 360px mobile viewport without horizontal overflow and supports mobile filters/views", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto("/");

    const assertNoOverflow = async () => {
      const overflow = await page.evaluate(() => {
        return document.documentElement.scrollWidth - document.documentElement.clientWidth;
      });
      expect(overflow).toBeLessThanOrEqual(1);
    };

    await page.getByRole("button", { name: "I understand" }).click();
    await assertNoOverflow();

    await page.getByRole("button", { name: /Load Sample Sem IV Data/i }).click();
    await assertNoOverflow();

    // Today tab: date stepper
    await page.getByRole("button", { name: "Previous day" }).click();
    await page.getByRole("button", { name: "Next day" }).click();
    await assertNoOverflow();

    // Attendance tab: filter by Very Risky tile
    await page.getByRole("navigation", { name: "Mobile navigation" }).getByRole("button", { name: "Attendance" }).click();
    await assertNoOverflow();
    await page.getByRole("button", { name: /Very Risky/i }).click();
    await expect(page.getByText(/Showing 1 course\(s\) matching filter/i)).toBeVisible();
    await page.getByRole("button", { name: /Show all/i }).click();

    // Calendar tab: mobile day-by-day weekly timetable selector
    await page.getByRole("navigation", { name: "Mobile navigation" }).getByRole("button", { name: "Calendar" }).click();
    await assertNoOverflow();
    await page.getByRole("button", { name: "Wed", exact: true }).click();
    await expect(page.getByText("23CCE285").first()).toBeVisible();

    // Chat & Profile tabs: no horizontal overflow
    await page.getByRole("navigation", { name: "Mobile navigation" }).getByRole("button", { name: "Chat" }).click();
    await assertNoOverflow();

    await page.getByRole("navigation", { name: "Mobile navigation" }).getByRole("button", { name: "Profile" }).click();
    await assertNoOverflow();
  });
});
