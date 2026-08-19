"use server";

import { prisma } from "@/lib/db/prisma";
import { revalidatePath } from "next/cache";
import { AuditStatus, AuditUserType, auditLogger, AuditEventType } from "@/lib/audit";
import { cookies } from "next/headers";
import { verifyToken } from "@/lib/auth/jwt";
import { ProviderCacheService } from "@/lib/services/isp/provider-cache-service";
import { ConfigurationService } from "@/lib/services/configuration-service";
import { hasPermission } from "@/lib/auth/acl";
import type { Provider, ProviderPrefix, Biller, BillerEndpoint } from "@prisma/client";

export type ProviderWithPrefixes = Provider & {
  prefixes: ProviderPrefix[];
  biller: Biller | null;
  postEndpoint: BillerEndpoint | null;
};

async function getAdminUser() {
  const cookieStore = await cookies();
  const token = cookieStore.get("admin_token")?.value;
  if (!token) return null;
  return verifyToken(token);
}

async function requireAdminConfigPermission() {
  const admin = await getAdminUser();
  if (!admin) {
    return { allowed: false as const, message: "Unauthorized", admin: null };
  }
  const allowed = await hasPermission(Number(admin.userId), "system_config", "update");
  if (!allowed) {
    return { allowed: false as const, message: "Permission denied", admin };
  }
  return { allowed: true as const, message: "", admin };
}

type AuthResult = Awaited<ReturnType<typeof requireAdminConfigPermission>>;

// ── Providers ──────────────────────────────────────────────────────────────

export async function getProviders(): Promise<ProviderWithPrefixes[]> {
  const region = await ConfigurationService.getRegion();
  return prisma.provider.findMany({
    where: { region },
    include: {
      prefixes: { orderBy: { prefix: "asc" } },
      biller: true,
      postEndpoint: true,
    },
    orderBy: [{ sortOrder: "asc" }, { displayName: "asc" }],
  });
}

export async function getProvider(id: string): Promise<ProviderWithPrefixes | null> {
  const region = await ConfigurationService.getRegion();
  return prisma.provider.findUnique({
    where: { id, region },
    include: {
      prefixes: { orderBy: { prefix: "asc" } },
      biller: true,
      postEndpoint: true,
    },
  });
}

export async function getBillersWithPaymentEndpoints() {
  return prisma.biller.findMany({
    orderBy: { name: "asc" },
    include: {
      endpoints: {
        where: { endpointType: "PAYMENT", isActive: true },
        orderBy: { name: "asc" },
      },
    },
  });
}

export async function upsertProvider(prevState: any, formData: FormData) {
  const auth = await requireAdminConfigPermission();
  if (!auth.allowed) {
    return { success: false, message: auth.message };
  }

  const id = formData.get("id") as string;
  const mno = formData.get("mno") as string;
  const displayName = formData.get("displayName") as string;
  const hasAirtimeApi = formData.get("hasAirtimeApi") === "true";
  const billerId = (formData.get("billerId") as string) || null;
  const postEndpointId = (formData.get("postEndpointId") as string) || null;
  const region = await ConfigurationService.getRegion();

  if (!mno || !displayName) {
    return { success: false, message: "MNO code and display name are required" };
  }

  if (hasAirtimeApi && (!billerId || !postEndpointId)) {
    return { success: false, message: "A Biller and Payment endpoint are required when airtime API is enabled" };
  }

  const admin = auth.admin;

  try {
    if (id) {
      const old = await prisma.provider.findUnique({ where: { id, region } });
      if (!old) return { success: false, message: "Provider not found" };

      await prisma.provider.update({
        where: { id },
        data: { region, mno, displayName, hasAirtimeApi, billerId, postEndpointId },
      });

      // Invalidate both old and new region caches in case the active region
      // setting has changed since this provider was last written.
      await Promise.all([ProviderCacheService.invalidate(old.region), ProviderCacheService.invalidate(region)]);

      auditLogger.log({
        eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
        userId: admin.userId,
        username: admin.username,
        userType: AuditUserType.ADMIN,
        action: `Updated provider: ${displayName}`,
        entityType: "Provider",
        entityId: id,
        entityName: displayName,
        status: AuditStatus.SUCCESS,
        details: { oldValues: { mno: old.mno, displayName: old.displayName }, newValues: { mno, displayName } },
      });
    } else {
      const maxSortOrder = await prisma.provider.aggregate({
        where: { region },
        _max: { sortOrder: true },
      });
      const sortOrder = (maxSortOrder._max.sortOrder ?? 0) + 1;
      const created = await prisma.provider.create({
        data: { region, mno, displayName, hasAirtimeApi, billerId, postEndpointId, sortOrder, isActive: true },
      });
      await ProviderCacheService.invalidate(region);
      auditLogger.log({
        eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
        userId: admin.userId,
        username: admin.username,
        userType: AuditUserType.ADMIN,
        action: `Created provider: ${displayName}`,
        entityType: "Provider",
        entityId: created.id,
        entityName: displayName,
        status: AuditStatus.SUCCESS,
        details: { region, mno, displayName },
      });
    }

    revalidatePath("/system/providers");
    return { success: true, message: "Provider saved successfully" };
  } catch (error: any) {
    if (error.code === "P2002") {
      return { success: false, message: "A provider with this MNO code already exists for this region" };
    }
    console.error("Error saving provider:", error);
    return { success: false, message: "Failed to save provider" };
  }
}

export async function reorderProviders(providerIds: string[]) {
  const auth = await requireAdminConfigPermission();
  if (!auth.allowed) return { success: false, message: auth.message };
  const admin = auth.admin;

  const region = await ConfigurationService.getRegion();

  try {
    await prisma.$transaction(
      providerIds.map((id, index) =>
        prisma.provider.update({
          where: { id, region },
          data: { sortOrder: index + 1 },
        })
      )
    );

    await ProviderCacheService.invalidate(region);

    auditLogger.log({
      eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
      userId: admin.userId,
      username: admin.username,
      userType: AuditUserType.ADMIN,
      action: "Reordered mobile providers",
      entityType: "Provider",
      status: AuditStatus.SUCCESS,
    });

    revalidatePath("/system/providers");
    return { success: true, message: "Provider order updated" };
  } catch (error) {
    console.error("Error reordering providers:", error);
    return { success: false, message: "Failed to reorder providers" };
  }
}

export async function toggleProviderActive(id: string) {
  const auth = await requireAdminConfigPermission();
  if (!auth.allowed) return { success: false, message: auth.message };
  const admin = auth.admin;

  const region = await ConfigurationService.getRegion();
  const provider = await prisma.provider.findUnique({ where: { id, region } });
  if (!provider) return { success: false, message: "Provider not found" };

  await prisma.provider.update({ where: { id }, data: { isActive: !provider.isActive } });
  await ProviderCacheService.invalidate(provider.region);

  auditLogger.log({
    eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
    userId: admin.userId,
    username: admin.username,
    userType: AuditUserType.ADMIN,
    action: `${provider.isActive ? "Deactivated" : "Activated"} provider: ${provider.displayName}`,
    entityType: "Provider",
    entityId: id,
    entityName: provider.displayName,
    status: AuditStatus.SUCCESS,
  });

  revalidatePath("/system/providers");
  revalidatePath(`/system/providers/${id}`);
  return { success: true, message: `Provider ${provider.isActive ? "deactivated" : "activated"}` };
}

export async function deleteProvider(id: string) {
  const auth = await requireAdminConfigPermission();
  if (!auth.allowed) return { success: false, message: auth.message };
  const admin = auth.admin;

  const region = await ConfigurationService.getRegion();
  const provider = await prisma.provider.findUnique({ where: { id, region } });
  if (!provider) return { success: false, message: "Provider not found" };

  await prisma.provider.delete({ where: { id } });
  await ProviderCacheService.invalidate(provider.region);

  auditLogger.log({
    eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
    userId: admin.userId,
    username: admin.username,
    userType: AuditUserType.ADMIN,
    action: `Deleted provider: ${provider.displayName}`,
    entityType: "Provider",
    entityId: id,
    entityName: provider.displayName,
    status: AuditStatus.SUCCESS,
  });

  revalidatePath("/system/providers");
  return { success: true, message: "Provider deleted" };
}

// ── Prefixes ───────────────────────────────────────────────────────────────

export async function upsertPrefix(prevState: any, formData: FormData) {
  const auth = await requireAdminConfigPermission();
  if (!auth.allowed) return { success: false, message: auth.message };
  const admin = auth.admin;

  const id = formData.get("id") as string;
  const providerId = formData.get("providerId") as string;
  const prefix = (formData.get("prefix") as string).trim();
  const minLength = formData.get("minLength") ? parseInt(formData.get("minLength") as string) : null;
  const maxLength = formData.get("maxLength") ? parseInt(formData.get("maxLength") as string) : null;

  if (!providerId || !prefix) {
    return { success: false, message: "Provider and prefix are required" };
  }

  const region = await ConfigurationService.getRegion();
  const provider = await prisma.provider.findUnique({ where: { id: providerId, region } });
  if (!provider) return { success: false, message: "Provider not found" };

  try {
    if (id) {
      await prisma.providerPrefix.update({
        where: { id },
        data: { prefix, minLength, maxLength },
      });
    } else {
      await prisma.providerPrefix.create({
        data: { providerId, prefix, minLength, maxLength, isActive: true },
      });
    }

    await ProviderCacheService.invalidate(provider.region);

    auditLogger.log({
      eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
      userId: admin.userId,
      username: admin.username,
      userType: AuditUserType.ADMIN,
      action: `${id ? "Updated" : "Created"} prefix "${prefix}" for ${provider.displayName}`,
      entityType: "ProviderPrefix",
      entityId: id || providerId,
      entityName: prefix,
      status: AuditStatus.SUCCESS,
    });

    revalidatePath(`/system/providers/${providerId}`);
    return { success: true, message: "Prefix saved successfully" };
  } catch (error: any) {
    if (error.code === "P2002") {
      return { success: false, message: "This prefix already exists for the provider" };
    }
    console.error("Error saving prefix:", error);
    return { success: false, message: "Failed to save prefix" };
  }
}

export async function togglePrefixActive(id: string, providerId: string) {
  const auth = await requireAdminConfigPermission();
  if (!auth.allowed) return { success: false, message: auth.message };
  const admin = auth.admin;

  const region = await ConfigurationService.getRegion();
  const prefix = await prisma.providerPrefix.findUnique({ where: { id } });
  if (!prefix || prefix.providerId !== providerId) return { success: false, message: "Prefix not found" };

  const provider = await prisma.provider.findUnique({ where: { id: providerId, region } });
  if (!provider) return { success: false, message: "Provider not found" };

  await prisma.providerPrefix.update({ where: { id }, data: { isActive: !prefix.isActive } });
  await ProviderCacheService.invalidate(provider.region);

  auditLogger.log({
    eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
    userId: admin.userId,
    username: admin.username,
    userType: AuditUserType.ADMIN,
    action: `${prefix.isActive ? "Deactivated" : "Activated"} prefix "${prefix.prefix}"`,
    entityType: "ProviderPrefix",
    entityId: id,
    entityName: prefix.prefix,
    status: AuditStatus.SUCCESS,
  });

  revalidatePath(`/system/providers/${providerId}`);
  return { success: true, message: `Prefix ${prefix.isActive ? "deactivated" : "activated"}` };
}

export async function deletePrefix(id: string, providerId: string) {
  const auth = await requireAdminConfigPermission();
  if (!auth.allowed) return { success: false, message: auth.message };
  const admin = auth.admin;

  const region = await ConfigurationService.getRegion();
  const prefix = await prisma.providerPrefix.findUnique({ where: { id } });
  if (!prefix || prefix.providerId !== providerId) return { success: false, message: "Prefix not found" };

  const provider = await prisma.provider.findUnique({ where: { id: providerId, region } });
  if (!provider) return { success: false, message: "Provider not found" };

  await prisma.providerPrefix.delete({ where: { id } });
  await ProviderCacheService.invalidate(provider.region);

  auditLogger.log({
    eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
    userId: admin.userId,
    username: admin.username,
    userType: AuditUserType.ADMIN,
    action: `Deleted prefix "${prefix.prefix}"`,
    entityType: "ProviderPrefix",
    entityId: id,
    entityName: prefix.prefix,
    status: AuditStatus.SUCCESS,
  });

  revalidatePath(`/system/providers/${providerId}`);
  return { success: true, message: "Prefix deleted" };
}
