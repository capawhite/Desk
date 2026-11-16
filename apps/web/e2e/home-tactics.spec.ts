import { expect, test } from "@playwright/test";

test("home primary CTA opens tactics trainer", async ({ page }) => {
  await page.goto("/#/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.getByRole("link", { name: /solve a sample tactic/i }).click();
  await expect(page).toHaveURL(/#\/puzzles/);
  await expect(page.getByText(/tactics trainer/i).first()).toBeVisible();
});
