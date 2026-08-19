import { prisma } from "@/lib/db/prisma";
import { redis } from "@/lib/db/redis";
import { bypassRLS } from "@/lib/db/rls";
import { cache } from "react";

const DASHBOARD_WIDGETS_TTL = 60; // seconds

function dashboardWidgetsKey(userId: number): string {
  return `acl:dashboardWidgets:${userId}`;
}

export async function fetchUserDashboardWidgets(userId: number): Promise<string[]> {
  try {
    const cached = await redis.get(dashboardWidgetsKey(userId));
    if (cached) return JSON.parse(cached);
  } catch {
    /* fall through to DB */
  }

  const user = await prisma.adminWebUser.findUnique({
    where: { id: userId },
    include: { role: { select: { enabledDashboardWidgets: true } } },
  });

  const widgets = user?.role?.enabledDashboardWidgets ?? [];

  try {
    await redis.setex(dashboardWidgetsKey(userId), DASHBOARD_WIDGETS_TTL, JSON.stringify(widgets));
  } catch {
    /* non-fatal */
  }

  return widgets;
}

export const getUserDashboardWidgets = cache(fetchUserDashboardWidgets);

export async function invalidateDashboardWidgetsCacheForRole(roleId: number): Promise<void> {
  const users = await bypassRLS(() =>
    prisma.adminWebUser.findMany({
      where: { roleId },
      select: { id: true },
    })
  );
  await Promise.all(
    users.map(async (u: { id: number }) => {
      try {
        await redis.del(dashboardWidgetsKey(u.id));
      } catch {
        /* non-fatal */
      }
    })
  );
}
