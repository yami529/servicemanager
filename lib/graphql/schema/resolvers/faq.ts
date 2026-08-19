import { prisma } from "@/lib/db/prisma";
import { GraphQLContext } from "@/lib/graphql/context";
import { GraphQLError } from "graphql";

export const faqResolvers = {
    Query: {
        async faqs(_: any, { category, activeOnly }: { category?: string; activeOnly?: boolean }, context: GraphQLContext) {
            // Public endpoint

            return await prisma.fAQ.findMany({
                where: {
                    ...(category && { category }),
                    ...(activeOnly && { isActive: true }),
                },
                orderBy: { order: "asc" },
                take: 500,
            });
        },

        async faq(_: any, { id }: { id: string }, context: GraphQLContext) {
            return await prisma.fAQ.findUnique({
                where: { id },
            });
        },
    },

    Mutation: {
        async createFAQ(
            _: any,
            { input }: { input: { question: string; answer: string; category?: string; isActive?: boolean; order?: number } },
            context: GraphQLContext
        ) {
            return await prisma.fAQ.create({
                data: {
                    question: input.question,
                    answer: input.answer,
                    category: input.category,
                    isActive: input.isActive ?? true,
                    order: input.order ?? 0,
                },
            });
        },

        async updateFAQ(
            _: any,
            { id, input }: { id: string; input: { question?: string; answer?: string; category?: string; isActive?: boolean; order?: number } },
            context: GraphQLContext
        ) {
            const existing = await prisma.fAQ.findUnique({ where: { id } });
            if (!existing) {
                throw new GraphQLError("FAQ not found", {
                    extensions: { code: "NOT_FOUND" },
                });
            }

            return await prisma.fAQ.update({
                where: { id },
                data: {
                    ...(input.question !== undefined && { question: input.question }),
                    ...(input.answer !== undefined && { answer: input.answer }),
                    ...(input.category !== undefined && { category: input.category }),
                    ...(input.isActive !== undefined && { isActive: input.isActive }),
                    ...(input.order !== undefined && { order: input.order }),
                },
            });
        },

        async deleteFAQ(_: any, { id }: { id: string }, context: GraphQLContext) {
            const existing = await prisma.fAQ.findUnique({ where: { id } });
            if (!existing) {
                throw new GraphQLError("FAQ not found", {
                    extensions: { code: "NOT_FOUND" },
                });
            }

            await prisma.fAQ.delete({ where: { id } });
            return true;
        },
    },
};
