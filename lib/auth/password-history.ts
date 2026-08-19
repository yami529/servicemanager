import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "@prisma/client";

export class PasswordReuseError extends Error {
  constructor() {
    super("You cannot reuse any of your last 3 passwords.");
    this.name = "PasswordReuseError";
  }
}

type UserModel = Extract<
  keyof Prisma.TransactionClient,
  "adminWebUser" | "mobileUser"
>;

type HistoryModel = Extract<
  keyof Prisma.TransactionClient,
  "adminWebPasswordHistory" | "mobileUserPasswordHistory"
>;

interface PasswordHistoryConfig {
  userModel: UserModel;
  historyModel: HistoryModel;
  userNotFoundMessage?: string;
  extraUserUpdateData?: () => Record<string, unknown>;
}

const DEFAULT_CONFIGS: Record<UserModel, PasswordHistoryConfig> = {
  adminWebUser: {
    userModel: "adminWebUser",
    historyModel: "adminWebPasswordHistory",
    extraUserUpdateData: () => ({ passwordChangedAt: new Date() }),
  },
  mobileUser: {
    userModel: "mobileUser",
    historyModel: "mobileUserPasswordHistory",
    extraUserUpdateData: () => ({ failedLoginAttempts: 0 }),
  },
};

async function updatePasswordWithHistoryGeneric(
  tx: Prisma.TransactionClient,
  userId: number,
  newPassword: string,
  config: PasswordHistoryConfig
): Promise<void> {
  const { userModel, historyModel, userNotFoundMessage = "User not found", extraUserUpdateData } = config;

  const user = await (tx[userModel] as any).findUnique({
    where: { id: userId },
    select: { passwordHash: true },
  });
  if (!user) throw new Error(userNotFoundMessage);

  const history = await (tx[historyModel] as any).findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 3,
    select: { passwordHash: true },
  });

  const allHashes = [user.passwordHash, ...history.map((h: any) => h.passwordHash)];
  for (const hash of allHashes) {
    if (!hash) continue;
    if (await bcrypt.compare(newPassword, hash)) {
      throw new PasswordReuseError();
    }
  }

  const newHash = await bcrypt.hash(newPassword, 12);

  // Only archive the previous password if one exists (skip first-time setup)
  if (user.passwordHash) {
    await (tx[historyModel] as any).create({
      data: { userId, passwordHash: user.passwordHash },
    });

    const toDelete = await (tx[historyModel] as any).findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      skip: 3,
      select: { id: true },
    });
    if (toDelete.length > 0) {
      await (tx[historyModel] as any).deleteMany({
        where: { id: { in: toDelete.map((r: any) => r.id) } },
      });
    }
  }

  await (tx[userModel] as any).update({
    where: { id: userId },
    data: { passwordHash: newHash, ...(extraUserUpdateData?.() ?? {}) },
  });
}

export async function updatePasswordWithHistory(
  userId: number,
  newPassword: string
): Promise<void> {
  await prisma.$transaction(
    async (tx) => {
      await updatePasswordWithHistoryGeneric(tx, userId, newPassword, DEFAULT_CONFIGS.adminWebUser);
    },
    { timeout: 15000 }
  );
}

export async function updateMobilePasswordWithHistory(
  userId: number,
  newPassword: string
): Promise<void> {
  await prisma.$transaction(
    async (tx) => {
      await updatePasswordWithHistoryGeneric(tx, userId, newPassword, DEFAULT_CONFIGS.mobileUser);
    },
    { timeout: 15000 }
  );
}
