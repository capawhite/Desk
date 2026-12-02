import { expect, test } from "@playwright/test";

test("home primary CTA opens in-app tactics", async ({ page }) => {
  await page.goto("/#/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.getByRole("link", { name: /solve a sample tactic/i }).click();
  await expect(page).toHaveURL(/#\/puzzles/);
  await expect(page.locator(".tactics-root .solve")).toBeVisible();
  await expect(page.getByRole("button", { name: /next puzzle|siguiente táctica/i })).toBeVisible();
});
