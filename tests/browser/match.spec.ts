import { test, expect } from "@playwright/test";
test("mobile centre initializes via REST, streams and resumes without healthy polling", async ({
  page,
  context,
}) => {
  let reads = 0;
  await page.route("**/api/matches**", async (route) => {
    reads++;
    const u = new URL(route.request().url());
    const response = await route.fetch({
      url: "http://localhost:4010" + u.pathname + u.search,
    });
    await route.fulfill({ response });
  });
  // Route native sockets to the independent test backend, preserving handshake and messages.
  await page.addInitScript(() => {
    window.WebSocket = class extends WebSocket {
      constructor(input: string | URL, protocols?: string | string[]) {
        const u = new URL(input);
        if (u.pathname === "/ws") u.port = "4010";
        super(u, protocols);
      }
    };
  });
  await page.goto("/");
  const live = page.getByText("WebSocket · Live");
  await expect(live).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "India vs Australia" }),
  ).toBeVisible();
  await expect(page.getByText("Predict the over")).toBeVisible();
  await expect(page.getByText("Leaderboard", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Enable AI Commentary" }).click();
  await expect(page.getByText("Sign in to enable coverage.")).toBeVisible();
  const ask = page.getByText("Ask the match", { exact: true });
  await ask.focus();
  await page.keyboard.press("Enter");
  await page.getByText("Current run rate", { exact: true }).click();
  await expect(page.getByText(/Sign in to ask/)).toBeVisible();
  await page.locator("summary").filter({ hasText: "Fan chat" }).click();
  await expect(page.getByText("No messages yet.")).toBeVisible();
  await page.evaluate(() => {
    const detail = {
      type: "chat",
      matchId: "demo",
      message: {
        id: "duplicate",
        createdAt: new Date().toISOString(),
        name: "Fan",
        text: "<img src=x onerror=alert(1)>",
      },
    };
    for (let i = 0; i < 2; i++)
      window.dispatchEvent(new CustomEvent("pitch-update", { detail }));
  });
  await expect(page.getByText("<img src=x onerror=alert(1)>")).toHaveCount(1);
  await expect(page.locator("details img")).toHaveCount(0);
  expect(
    await page.evaluate(() => document.body.scrollWidth),
  ).toBeLessThanOrEqual(375);
  for (const width of [320, 375, 390, 768, 1200, 375]) {
    await page.setViewportSize({ width, height: 812 });
    expect(
      await page.evaluate(() => document.body.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
  const first = page.locator(".feed li").first();
  await expect(first).toBeVisible();
  const latest = async () => Number(await first.getAttribute("data-seq"));
  const start = await latest();
  await expect.poll(latest, { timeout: 8000 }).toBeGreaterThan(start);
  expect(reads).toBe(2);
  await expect(page.getByLabel("Simulated scoreboard")).toBeVisible();
  expect(
    await page.evaluate(() => document.body.scrollWidth),
  ).toBeLessThanOrEqual(375);
  const last = await latest();
  await context.setOffline(true);
  await expect(page.getByText("WebSocket · Offline")).toBeVisible();
  await expect
    .poll(
      async () =>
        (
          await (
            await page.request.get("http://localhost:4010/api/matches")
          ).json()
        ).matches[0].lastSequence,
      { timeout: 12000 },
    )
    .toBeGreaterThan(last + 1);
  await context.setOffline(false);
  await expect(live).toBeVisible();
  await expect.poll(latest).toBeGreaterThan(last + 1);
  expect(await page.locator('[data-seq="' + (last + 1) + '"]').count()).toBe(1);
  expect(reads).toBe(2);
});
