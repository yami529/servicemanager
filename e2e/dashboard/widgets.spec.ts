import { test, expect } from "@playwright/test";
import {
  createE2EPrismaClient,
  createRole,
  createAdminUser,
  getAllPermissionIds,
  e2eEmail,
} from "../fixtures/seed";
import { E2E_NAME_PREFIX } from "../fixtures/constants";

test.describe("Dashboard widgets", () => {
  const widgetUserPassword = "E2E-Password-2024!";
  let workerIndex: number;
  let widgetRoleName: string;
  let widgetUserEmail: string;

  test.beforeAll(async () => {
    workerIndex = test.info().workerIndex;
    widgetRoleName = `${E2E_NAME_PREFIX} Widget Role ${workerIndex}`;
    widgetUserEmail = e2eEmail(`widget-viewer-${workerIndex}`);

    const prisma = createE2EPrismaClient();
    try {
      const existingRole = await prisma.role.findUnique({
        where: { name: widgetRoleName },
      });

      let roleId: number;
      if (existingRole) {
        roleId = existingRole.id;
      } else {
        const permissionIds = await getAllPermissionIds(prisma);
        const role = await createRole(prisma, {
          name: widgetRoleName,
          description: `${E2E_NAME_PREFIX} role used to test dashboard widget visibility`,
          permissionIds,
          enabledDashboardWidgets: [
            "transactionVolumeChart",
            "transactionTypesChart",
          ],
        });
        roleId = role.id;
      }

      const existingUser = await prisma.adminWebUser.findUnique({
        where: { email: widgetUserEmail },
      });

      if (!existingUser) {
        await createAdminUser(prisma, {
          email: widgetUserEmail,
          name: `${E2E_NAME_PREFIX} Widget Viewer ${workerIndex}`,
          password: widgetUserPassword,
          roleId,
        });
      }
    } finally {
      await prisma.$disconnect();
    }
  });

  test("role-based widget visibility", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email Address").fill(widgetUserEmail);
    await page.getByLabel("Password").fill(widgetUserPassword);
    await page.getByRole("button", { name: /log in/i }).click();

    await expect(page).toHaveURL("/");

    await expect(
      page.getByText(/dashboard\.charts\.transactionVolume/i)
    ).toBeVisible();
    await expect(
      page.getByText(/dashboard\.charts\.transactionTypes/i)
    ).toBeVisible();

    await expect(
      page.getByText(/dashboard\.charts\.transactionStatus/i)
    ).not.toBeVisible();
    await expect(
      page.getByText(/dashboard\.charts\.registrationTrend/i)
    ).not.toBeVisible();
  });
});
