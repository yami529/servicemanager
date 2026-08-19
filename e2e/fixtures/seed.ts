import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import bcrypt from "bcryptjs";
import { E2E_ADMIN_EMAIL, E2E_ADMIN_NAME, E2E_ADMIN_PASSWORD, E2E_MARKER } from "./constants";

export function createE2EPrismaClient(): PrismaClient {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set");

  const pool = new pg.Pool({
    connectionString,
    max: 5,
    connectionTimeoutMillis: 5000,
  });
  const adapter = new PrismaPg(pool);
  return new PrismaClient({ adapter });
}

export async function findOrCreateE2ESuperAdmin(prisma: PrismaClient): Promise<void> {
  const superAdminRole = await prisma.role.findUnique({
    where: { name: "Super Admin" },
  });

  if (!superAdminRole) {
    throw new Error(
      'Super Admin role not found. Run "npm run seed:roles" before E2E tests.'
    );
  }

  const existing = await prisma.adminWebUser.findUnique({
    where: { email: E2E_ADMIN_EMAIL },
  });

  if (existing) return;

  await prisma.adminWebUser.create({
    data: {
      email: E2E_ADMIN_EMAIL,
      name: E2E_ADMIN_NAME,
      passwordHash: await bcrypt.hash(E2E_ADMIN_PASSWORD, 10),
      isActive: true,
      roleId: superAdminRole.id,
      passwordChangedAt: new Date(),
    },
  });
}

export interface E2EAdminUserSpec {
  email: string;
  name: string;
  password: string;
  roleId: number;
}

export async function createAdminUser(
  prisma: PrismaClient,
  spec: E2EAdminUserSpec
): Promise<void> {
  await prisma.adminWebUser.create({
    data: {
      email: spec.email,
      name: spec.name,
      passwordHash: await bcrypt.hash(spec.password, 10),
      isActive: true,
      roleId: spec.roleId,
      passwordChangedAt: new Date(),
    },
  });
}

export async function findSuperAdminRole(prisma: PrismaClient) {
  const role = await prisma.role.findUnique({
    where: { name: "Super Admin" },
  });
  if (!role) {
    throw new Error(
      'Super Admin role not found. Run "npm run seed:roles" before E2E tests.'
    );
  }
  return role;
}

export interface E2ERoleSpec {
  name: string;
  description?: string;
  permissionIds: number[];
  enabledDashboardWidgets?: string[];
}

export async function createRole(
  prisma: PrismaClient,
  spec: E2ERoleSpec
): Promise<{ id: number }> {
  return prisma.role.create({
    data: {
      name: spec.name,
      description: spec.description,
      isSystem: false,
      isActive: true,
      enabledDashboardWidgets: spec.enabledDashboardWidgets ?? [],
      permissions: {
        create: spec.permissionIds.map((id) => ({ permissionId: id })),
      },
    },
  });
}

export async function grantRoleAllPermissions(
  prisma: PrismaClient,
  roleId: number
): Promise<void> {
  const permissions = await prisma.permission.findMany();
  await prisma.$transaction(
    permissions.map((p) =>
      prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId, permissionId: p.id } },
        update: {},
        create: { roleId, permissionId: p.id },
      })
    )
  );
}

export async function getAllPermissionIds(prisma: PrismaClient): Promise<number[]> {
  const permissions = await prisma.permission.findMany();
  return permissions.map((p) => p.id);
}

export interface E2EThirdPartyClientSpec {
  name: string;
  description?: string;
  contactName?: string;
  contactEmail?: string;
  contactPhone?: string;
}

export async function createThirdPartyClient(
  prisma: PrismaClient,
  spec: E2EThirdPartyClientSpec,
  createdBy?: number
): Promise<{ id: string }> {
  return prisma.thirdPartyClient.create({
    data: {
      name: spec.name,
      description: spec.description,
      contactName: spec.contactName,
      contactEmail: spec.contactEmail,
      contactPhone: spec.contactPhone,
      createdBy,
    },
  });
}

export function e2eEmail(name: string): string {
  return `${E2E_MARKER}${name}@example.com`;
}
