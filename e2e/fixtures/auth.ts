import { APIRequestContext, Page } from "@playwright/test";

export interface LoginResult {
  ok: boolean;
  passwordExpired: boolean;
  user?: { id: number; email: string; name: string };
}

export async function loginWithApi(
  request: APIRequestContext,
  email: string,
  password: string
): Promise<LoginResult> {
  const response = await request.post("/api/auth/login", {
    data: { email, password },
    failOnStatusCode: false,
  });

  const body = await response.json();

  return {
    ok: response.ok(),
    passwordExpired: body.passwordExpired === true,
    user: body.user,
  };
}

export async function loginAsUser(
  page: Page,
  email: string,
  password: string
): Promise<void> {
  // Ensure any existing session is cleared before logging in as a different user
  await page.request.post("/api/auth/logout");
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await page.getByLabel("Email Address").waitFor({ state: "visible" });
  await page.getByLabel("Email Address").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: /log in/i }).click();
}
