import { prisma } from "@/lib/db/prisma";

export const billResolvers = {
  Query: {
    bills: async () => prisma.bill.findMany({ take: 100 }),
    bill: async (_: any, { id }: { id: string }) => prisma.bill.findUnique({ where: { id } }),
  },
  Mutation: {
    createBill: async (_: any, { input }: any) => prisma.bill.create({ data: input }),
    updateBill: async (_: any, { id, input }: any) => prisma.bill.update({ where: { id }, data: input }),
    deleteBill: async (_: any, { id }: any) => {
      await prisma.bill.delete({ where: { id } });
      return true;
    },
  },
};
