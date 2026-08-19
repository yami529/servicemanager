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

test.describe("Multi-level approvals", () => {
  const password = "E2E-Password-2024!";
  let workerIndex: number;
  let makerEmail: string;
  let checkerEmails: string[];
  let roleName: string;

  test.beforeAll(async () => {
    workerIndex = test.info().workerIndex;
    makerEmail = e2eEmail(`maker-${workerIndex}`);
    checkerEmails = Array.from({ length: 5 }, (_, i) =>
      e2eEmail(`checker-${workerIndex}-${i}`)
    );
    roleName = `${E2E_NAME_PREFIX} Approval Role ${workerIndex}`;

    const prisma = createE2EPrismaClient();
    try {
      const superAdminRole = await findSuperAdminRole(prisma);

      if (!(await prisma.adminWebUser.findUnique({ where: { email: makerEmail } }))) {
        await createAdminUser(prisma, {
          email: makerEmail,
          name: `${E2E_NAME_PREFIX} Maker ${workerIndex}`,
          password,
          roleId: superAdminRole.id,
        });
      }

      for (const email of checkerEmails) {
        if (await prisma.adminWebUser.findUnique({ where: { email } })) continue;
        await createAdminUser(prisma, {
          email,
          name: `${E2E_NAME_PREFIX} Checker ${workerIndex}`,
          password,
          roleId: superAdminRole.id,
        });
      }
    } finally {
      await prisma.$disconnect();
    }
  });

  test("maker creates a role and checkers approve it through all levels", async ({
    page,
  }) => {
    test.setTimeout(120_000);

    // Maker logs in and creates a new role
    await loginAs(page, makerEmail, password);
    await page.goto("/system/roles/new");
    await expect(page.getByRole("heading", { name: /create role/i })).toBeVisible();

    await page.getByLabel("Role Name *").fill(roleName);
    await page.getByLabel("Description").fill("E2E role created by Playwright");
    await page.getByLabel(/read/i).first().check();
    await page.getByLabel("Transaction Volume").check();
    await page.getByRole("button", { name: /save role/i }).click();

    // Discover the created approval request and read its real required levels
    await expect(page.getByText(/requires approval/i).first()).toBeVisible();
    const requests = await findMyApprovalRequestsByType(page.request, "ROLE_CREATE");
    expect(requests.length).toBeGreaterThan(0);
    const request = requests[0];
    expect(request.requiredLevels).toBeGreaterThanOrEqual(1);

    // Loop distinct checkers until fully approved
    for (let level = 0; level < request.requiredLevels; level++) {
      const checkerEmail = checkerEmails[level];
      await loginAs(page, checkerEmail, password);
      await approveRequestById(page.request, request.id, "E2E approve role create");
    }

    // Verify the request is fully approved via GraphQL (query as the maker)
    await loginAs(page, makerEmail, password);
    const finalRequests = await findMyApprovalRequestsByType(
      page.request,
      "ROLE_CREATE"
    );
    const finalRequest = finalRequests.find((r) => r.id === request.id);
    expect(finalRequest?.status).toBe("FULLY_APPROVED");

    // Verify the new role appears in the roles list
    await page.goto("/system/roles");
    await expect(page.getByText(roleName)).toBeVisible();
  });
});
