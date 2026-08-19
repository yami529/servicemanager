import { prisma } from "@/lib/db/prisma";
import { BillerReportsClientView } from "./client-view";

export const dynamic = "force-dynamic";

interface Props {
  searchParams: Promise<{ dateFrom?: string; dateTo?: string }>;
}

function getCurrentMonthRange() {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
  return { start, end };
}

export default async function BillerReportsPage({ searchParams }: Props) {
  const params = await searchParams;
  const { start: defaultStart, end: defaultEnd } = getCurrentMonthRange();

  const dateFrom = params.dateFrom ? new Date(params.dateFrom + "T00:00:00") : defaultStart;
  const dateTo = params.dateTo
    ? new Date(params.dateTo + "T23:59:59.999")
    : defaultEnd;

  const [billers, statsRaw] = await Promise.all([
    prisma.biller.findMany({
      select: { id: true, name: true, slug: true },
      orderBy: { name: "asc" },
    }),
    prisma.billerTransaction.groupBy({
      by: ["billerId", "status"],
      where: { createdAt: { gte: dateFrom, lte: dateTo } },
      _count: { id: true },
      _sum: { amount: true },
    }),
  ]);

  const billerMap = new Map(billers.map((b: any) => [b.id, b]));

  const aggregated: Record<
    string,
    {
      billerId: string;
      billerName: string;
      slug: string;
      total: number;
      completed: number;
      failed: number;
      pending: number;
      totalAmount: number;
    }
  > = {};

  for (const row of statsRaw) {
    const biller = billerMap.get(row.billerId ?? "") as any;
    if (!biller) continue;

    if (!aggregated[biller.id]) {
      aggregated[biller.id] = {
        billerId: biller.id,
        billerName: biller.name,
        slug: biller.slug,
        total: 0,
        completed: 0,
        failed: 0,
        pending: 0,
        totalAmount: 0,
      };
    }

    const count = row._count.id;
    const amount = row._sum.amount ? Number(row._sum.amount) : 0;

    aggregated[biller.id].total += count;
    aggregated[biller.id].totalAmount += amount;

    if (row.status === "COMPLETED") aggregated[biller.id].completed += count;
    else if (row.status === "FAILED") aggregated[biller.id].failed += count;
    else if (row.status === "PENDING") aggregated[biller.id].pending += count;
  }

  return (
    <BillerReportsClientView
      rows={Object.values(aggregated)}
      dateFrom={dateFrom.toISOString().split("T")[0]}
      dateTo={dateTo.toISOString().split("T")[0]}
    />
  );
}
