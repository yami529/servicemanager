import { test, expect } from "@playwright/test";
import {
  E2E_ADMIN_EMAIL,
  E2E_ADMIN_PASSWORD,
  E2E_MARKER,
  E2E_NAME_PREFIX,
} from "../fixtures/constants";

test.describe("Third-party clients", () => {
  const clientName = `${E2E_NAME_PREFIX} Test Client`;
  const clientEmail = `${E2E_MARKER}client@example.com`;

  test("create a third-party API client and verify it in the list", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email Address").fill(E2E_ADMIN_EMAIL);
    await page.getByLabel("Password").fill(E2E_ADMIN_PASSWORD);
    await page.getByRole("button", { name: /log in/i }).click();
    await expect(page).toHaveURL("/");

    await page.goto("/system/third-party/clients/new");
    await expect(page.getByRole("heading", { name: /new client/i })).toBeVisible();

    await page.getByLabel("Client Name *").fill(clientName);
    await page.getByLabel("Description").fill("E2E third-party client");
    await page.getByLabel("Contact Name").fill("E2E Contact");
    await page.getByLabel("Contact Email").fill(clientEmail);
    await page.getByLabel("Contact Phone").fill("+265999000000");

    await page.getByRole("button", { name: /create client/i }).click();

    await expect(page).toHaveURL(/\/system\/third-party\/clients\/.+/);
    await expect(page.getByRole("heading", { name: clientName })).toBeVisible();

    await page.goto("/system/third-party");
    await expect(page.getByText(clientName)).toBeVisible();
    await expect(page.getByText(clientEmail)).toBeVisible();
  });
});
