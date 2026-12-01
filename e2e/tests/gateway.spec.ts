import type { Browser, Page } from "@playwright/test";

import { expect, test } from "@playwright/test";

import { APP_URL, APPLICATION, GATEWAY_URL } from "../fixture/statements.ts";

const SIGN_IN_URL = `${GATEWAY_URL}/api/sign-in?application=${APPLICATION}&returnTo=${APP_URL}/`;

async function signInAtIdp(page: Page, username: string) {
  await page.locator("#username").fill(username);
  await page.getByRole("button", { name: "Sign In" }).click();
}

async function signInOnce(browser: Browser, username: string) {
  const context = await browser.newContext();
  const page = await context.newPage();

  await page.goto(SIGN_IN_URL);
  await signInAtIdp(page, username);
  await page.waitForURL(`${APP_URL}/`);
  await context.close();
}

test("an app reads the gateway session in the browser and behind its API", async ({ browser, page, request }) => {
  await signInOnce(browser, "e2e-admin");

  expect((await request.get("/api/items")).status()).toBe(401);

  await page.goto("/");
  await page.getByRole("button", { name: "Sign in" }).click();
  await signInAtIdp(page, "e2e-viewer");
  await page.waitForURL(`${APP_URL}/`);

  await expect(page.getByTestId("email")).toHaveText("e2e-viewer@example.com");
  await expect(page.getByTestId("can-read")).toHaveText("true");
  await expect(page.getByTestId("can-write")).toHaveText("false");

  await page.getByRole("button", { name: "Read items" }).click();
  await expect(page.getByTestId("result")).toContainText("GET 200");
  await expect(page.getByTestId("result")).toContainText("e2e-viewer@example.com");

  await page.getByRole("button", { name: "Write item" }).click();
  await expect(page.getByTestId("result")).toContainText("POST 403");
});
