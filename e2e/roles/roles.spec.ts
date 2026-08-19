import { test, expect } from "@playwright/test";
import {
  createE2EPrismaClient,
  createAdminUser,
  findSuperAdminRole,
  e2eEmail,
} from "../fixtures/seed";
import { E2E_NAME_PREFIX } from "../fixtures/constants";
import {
  findMyApprovalRequestsByType,
  approveRequestById,
} from "../fixtures/approval";
import { loginAsUser } from "../fixtures/auth";

async function loginAs(page: any, email: string, password: string) {
  await loginAsUser(page, email, password);
  await expect(page).toHaveURL("/");
}

test.describe("Roles", () => {
  const password = "E2E-Password-2024!";
  let workerIndex: number;
  let makerEmail: string;
  let checkerEmails: string[];
  let roleName: string;

  test.beforeAll(async () => {
    workerIndex = test.info().workerIndex;
    makerEmail = e2eEmail(`role-maker-${workerIndex}`);
    checkerEmails = Array.from({ length: 3 }, (_, i) =>
      e2eEmail(`role-checker-${workerIndex}-${i}`)
    );
    roleName = `${E2E_NAME_PREFIX} Widget Role ${workerIndex}`;

    const prisma = createE2EPrismaClient();
    try {
      const superAdminRole = await findSuperAdminRole(prisma);

      if (!(await prisma.adminWebUser.findUnique({ where: { email: makerEmail } }))) {
        await createAdminUser(prisma, {
          email: makerEmail,
          name: `${E2E_NAME_PREFIX} Role Maker ${workerIndex}`,
          password,
          roleId: superAdminRole.id,
        });
      }

      for (const email of checkerEmails) {
        if (await prisma.adminWebUser.findUnique({ where: { email } })) continue;
        await createAdminUser(prisma, {
          email,
          name: `${E2E_NAME_PREFIX} Role Checker ${workerIndex}`,
          password,
          roleId: superAdminRole.id,
        });
      }
    } finally {
      await prisma.$disconnect();
    }
  });

  test("create a role, edit permissions and widgets, verify in list", async ({ page }) => {
    test.setTimeout(120_000);

    // Create role via UI as maker
    await loginAs(page, makerEmail, password);
    await page.goto("/system/roles/new");
    await expect(page.getByRole("heading", { name: /create role/i })).toBeVisible();

    await page.getByLabel("Role Name *").fill(roleName);
    await page.getByLabel("Description").fill("E2E role created by Playwright");

    await page.getByLabel(/read/i).first().check();
    await page.getByLabel("Transaction Volume").check();

    await page.getByRole("button", { name: /save role/i }).click();

    // Role creation requires approval; discover the request and approve it
    await expect(page.getByText(/requires approval/i).first()).toBeVisible();
    const createRequests = await findMyApprovalRequestsByType(
      page.request,
      "ROLE_CREATE"
    );
    expect(createRequests.length).toBeGreaterThan(0);
    const createRequest = createRequests[0];

    for (let level = 0; level < createRequest.requiredLevels; level++) {
      await loginAs(page, checkerEmails[level], password);
      await approveRequestById(page.request, createRequest.id, "E2E approve role create");
    }

    // Verify the role appears in the list
    await loginAs(page, makerEmail, password);
    await page.goto("/system/roles");
    await expect(page.getByText(roleName)).toBeVisible();

    // Edit the role
    const row = page.locator("tr").filter({ hasText: roleName });
    await row.getByRole("button", { name: /edit/i }).click();
    await expect(page.getByRole("heading", { name: new RegExp(roleName, "i") })).toBeVisible();

    await page.getByLabel("Description").fill("E2E role updated by Playwright");
    await page.getByLabel("Transaction Types").check();
    await page.getByRole("button", { name: /save role/i }).click();

    // Role update requires approval; discover the request and approve it
    await expect(page.getByText(/requires approval/i).first()).toBeVisible();
    const updateRequests = await findMyApprovalRequestsByType(
      page.request,
      "ROLE_UPDATE"
    );
    expect(updateRequests.length).toBeGreaterThan(0);
    const updateRequest = updateRequests[0];

    for (let level = 0; level < updateRequest.requiredLevels; level++) {
      await loginAs(page, checkerEmails[level], password);
      await approveRequestById(page.request, updateRequest.id, "E2E approve role update");
    }

    // Verify the updated role in the list
    await loginAs(page, makerEmail, password);
    await page.goto("/system/roles");
    await expect(page.getByText(roleName)).toBeVisible();
    await expect(page.getByText("E2E role updated by Playwright")).toBeVisible();
  });
});
