import { test, expect } from "@playwright/test";
import { E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD } from "../fixtures/constants";

test.describe("Report export", () => {
  test("transactions-by-category Excel export returns a valid non-empty file", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.getByLabel("Email Address").fill(E2E_ADMIN_EMAIL);
    await page.getByLabel("Password").fill(E2E_ADMIN_PASSWORD);
    await page.getByRole("button", { name: /log in/i }).click();
    await expect(page).toHaveURL("/");

    await page.goto("/reports/transactions-by-category");
    await expect(page.getByRole("heading", { name: "Transactions Summary Grouped by Category" })).toBeVisible();

    // Run the report so the results card (and export buttons) render
    await page.getByRole("button", { name: /run report/i }).click();
    await expect(page.getByText(/Results.*total/i)).toBeVisible();

    // Use the API request context (shares cookies with the page) to download the export
    const today = new Date().toISOString().split("T")[0];
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const dateFrom = thirtyDaysAgo.toISOString().split("T")[0];

    const exportUrl = `/api/reports/transactions-by-category?format=xlsx&dateFrom=${dateFrom}&dateTo=${today}`;
    const response = await page.request.get(exportUrl);

    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );

    const body = await response.body();
    expect(body.length).toBeGreaterThan(0);
  });
});
