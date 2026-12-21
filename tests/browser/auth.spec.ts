import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
test("mobile cookie session, errors, restore and logout", async ({
  page,
  context,
}) => {
  const email = randomUUID() + "@example.org",
    password = randomUUID();
  await page.goto("/signup");
  await expect(
    page.getByRole("heading", { name: "Create account" }),
  ).toBeVisible();
  await page.getByLabel("Name", { exact: true }).fill("Robin");
  const fill = async (value: string) => {
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(value);
  };
  await fill(password);
  await page.getByText("Show", { exact: true }).click();
  await expect(page.locator("#password")).toHaveAttribute("type", "text");
  expect(
    await page.evaluate(() => document.body.scrollWidth),
  ).toBeLessThanOrEqual(375);
  const pending = page.waitForResponse((r) =>
    r.url().endsWith("/session/signup"),
  );
  await page.locator(".submit").click();
  expect(Object.keys(await (await pending).json())).toEqual(["user"]);
  await expect(page.getByText("Hi, Robin")).toBeVisible();
  expect(
    (await context.cookies()).some(
      (c) => c.name === "pitchpulse_session" && c.httpOnly && c.secure,
    ),
  ).toBe(true);
  await page.reload();
  await expect(page.getByText("Hi, Robin")).toBeVisible();
  await page.getByText("Log out").click();
  await page.getByText("Log in").click();
  await fill(randomUUID());
  await page.locator(".submit").click();
  await expect(page.locator("form").getByRole("alert")).toHaveText(
    "Incorrect email or password.",
  );
  await fill(password);
  await page.locator(".submit").click();
  await expect(page.getByText("Hi, Robin")).toBeVisible();
});
test("foreign origins cannot modify sessions", async ({ request }) => {
  expect(
    (
      await request.post("/session/logout", {
        headers: { Origin: "https://foreign.example" },
        data: {},
      })
    ).status(),
  ).toBe(403);
});
