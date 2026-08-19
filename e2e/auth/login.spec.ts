import { test, expect } from "@playwright/test";
import { E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD } from "../fixtures/constants";

test.describe("Login", () => {
  test("valid login reaches the dashboard", async ({ page }) => {
    await page.goto("/login");

    await page.getByLabel("Email Address").fill(E2E_ADMIN_EMAIL);
    await page.getByLabel("Password").fill(E2E_ADMIN_PASSWORD);
    await page.getByRole("button", { name: /log in/i }).click();

    await expect(page).toHaveURL("/");
    await expect(page.getByRole("heading", { name: /service manager admin/i })).toBeVisible();
  });

  test("invalid login shows an error", async ({ page }) => {
    await page.goto("/login");

    await page.getByLabel("Email Address").fill("e2e-not-a-user@example.com");
    await page.getByLabel("Password").fill("WrongPassword123!");
    await page.getByRole("button", { name: /log in/i }).click();

    await expect(page).toHaveURL("/login");
    await expect(page.getByText(/invalid email or password/i)).toBeVisible();
  });
});
