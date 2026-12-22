import { test, expect } from "@playwright/test";
test("mobile match centre uses real REST data and recovers after failure", async ({
  page,
}) => {
  let offline = false;
  let latest = 0;
  await page.route("**/api/matches**", async (route) => {
    if (offline) return route.abort();
    const u = new URL(route.request().url());
    const response = await route.fetch({
      url: "http://localhost:4010" + u.pathname + u.search,
    });
    if (u.pathname === "/api/matches")
      latest = (await response.json()).matches[0].lastSequence;
    await route.fulfill({ response });
  });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "India vs Australia" }),
  ).toBeVisible();
  await expect(page.locator(".feed li").first()).toBeVisible({
    timeout: 12000,
  });
  const start = latest;
  await expect.poll(() => latest, { timeout: 12000 }).toBeGreaterThan(start);
  await expect(page.getByLabel("Simulated scoreboard")).toBeVisible();
  expect(
    await page.evaluate(() => document.body.scrollWidth),
  ).toBeLessThanOrEqual(375);
  offline = true;
  await expect(page.getByText(/Connection lost/)).toBeVisible({
    timeout: 10000,
  });
  offline = false;
  await expect(page.getByText(/REST polling/)).toBeVisible({ timeout: 10000 });
});
