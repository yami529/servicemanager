import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { encryptQRPayload } from "@/lib/utils/qr-payload";

const BATCH_SIZE = 100;
const INTERVAL_MS = 3_600_000; // 1 hour

const QR_SELECT = {
  id: true,
  accountNumber: true,
  holderName: true,
  accountName: true,
} as const satisfies Prisma.MobileUserAccountSelect;

type QrBatchRecord = Prisma.MobileUserAccountGetPayload<{ select: typeof QR_SELECT }>;

async function fetchBatch(cursor: number | undefined): Promise<QrBatchRecord[]> {
  return prisma.mobileUserAccount.findMany({
    where: { qrPayload: null },
    take: BATCH_SIZE,
    cursor: cursor !== undefined ? { id: cursor } : undefined,
    skip: cursor !== undefined ? 1 : undefined,
    select: QR_SELECT,
    orderBy: { id: "asc" },
  });
}

export class QrGeneratorWorker {
  private interval: NodeJS.Timeout | null = null;
  private isRunning = false;

  async generateMissing(): Promise<void> {
    if (this.isRunning) {
      console.log("[qr-generator] Already running, skipping");
      return;
    }
    this.isRunning = true;
    try {
      let cursor: number | undefined = undefined;
      let totalGenerated = 0;

      while (true) {
        const batch = await fetchBatch(cursor);

        if (batch.length === 0) break;

        const updates = batch.map((record) =>
          prisma.mobileUserAccount.update({
            where: { id: record.id },
            data: {
              qrPayload: encryptQRPayload({
                type: "transfer",
                accountNumber: record.accountNumber,
                name: record.holderName ?? record.accountName ?? "",
              }),
            },
          })
        );

        await prisma.$transaction(updates);
        totalGenerated += batch.length;
        console.log(`[qr-generator] Generated QR payloads for ${batch.length} accounts (total: ${totalGenerated})`);

        cursor = batch[batch.length - 1].id;
      }

      if (totalGenerated > 0) {
        console.log(`[qr-generator] generateMissing complete — ${totalGenerated} accounts updated`);
      }
    } catch (error) {
      console.error("[qr-generator] Error in generateMissing:", error);
    } finally {
      this.isRunning = false;
    }
  }

  async forceRegenerate(): Promise<void> {
    console.log("[qr-generator] forceRegenerate: wiping all existing QR payloads...");
    await prisma.mobileUserAccount.updateMany({ data: { qrPayload: null } });
    console.log("[qr-generator] forceRegenerate: all payloads cleared, regenerating...");
    await this.generateMissing();
    console.log("[qr-generator] forceRegenerate: done");
  }

  start(): void {
    this.generateMissing().catch((err) => {
      console.error("[qr-generator] Initial generateMissing failed:", err);
    });

    this.interval = setInterval(() => {
      this.generateMissing().catch((err) => {
        console.error("[qr-generator] Scheduled generateMissing failed:", err);
      });
    }, INTERVAL_MS);
  }

  stop(): void {
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
    }
  }
}

export const qrGeneratorWorker = new QrGeneratorWorker();
