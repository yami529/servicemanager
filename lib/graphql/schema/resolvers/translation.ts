import { i18nService } from "@/lib/services/i18n-service";
import { prisma } from "@/lib/db/prisma";
import { pubsub, EVENTS } from "@/lib/graphql/pubsub";
import { getApprovalConfig } from "@/lib/approval/config";
import { createRequest } from "@/lib/approval/service";
import { ApprovalRequestType } from "@/lib/approval/types";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { GraphQLError } from "graphql";
import { en } from "@/lib/i18n/dictionaries/en";
import { pt } from "@/lib/i18n/dictionaries/pt";
import { flattenObject } from "@/lib/i18n/utils";
import { badInput, internal, notFound } from "@/lib/graphql/errors";

const FILE_DICTIONARIES: Record<string, Record<string, string>> = {
  en: flattenObject(en),
  pt: flattenObject(pt),
};

export const translationResolvers = {
  Query: {
    languages: async () => {
      return prisma.language.findMany({ orderBy: { createdAt: "asc" } });
    },

    translationOverrides: async (_: any, { locale }: { locale: string }) => {
      return prisma.translationOverride.findMany({
        where: { locale },
        orderBy: { key: "asc" },
      });
    },

    allTranslationOverrides: async () => {
      return prisma.translationOverride.findMany({ orderBy: { key: "asc" } });
    },
  },

  Mutation: {
    addLanguage: async (_: any, { code, name }: { code: string; name: string }, context: any) => {
      const config = await getApprovalConfig(ApprovalRequestType.TRANSLATION_CREATE);
      if (config.isActive) {
        const adminUserId = context.adminUserId;
        const request = await createRequest({
          type: ApprovalRequestType.TRANSLATION_CREATE,
          targetEntityType: "Language",
          targetEntityId: null,
          payload: { input: { code, name } },
          requestedById: context.adminUserId?.toString() ?? "",
          requestedBy: {
            name: context.adminUser?.name ?? null,
            email: context.adminUser?.email ?? "",
          },
          userHasPermission: true,
        });
        throw new GraphQLError(
          `This action requires ${config.requiredLevels} approval level(s) and has been submitted for review. ` +
            `Request ID: ${request._id.toString()}. It will expire in ${config.expiryHours} hours.`,
          { extensions: { code: "APPROVAL_REQUIRED", requestId: request._id.toString() } }
        );
      }
      const existing = await prisma.language.findUnique({ where: { code } });
      if (existing) badInput(`Language "${code}" already exists`);

      const language = await prisma.language.create({
        data: { code, name, isSystem: false, isDefault: false, isActive: true },
      });

      // Seed all system keys for the new locale with empty values
      const systemKeys = await prisma.translationOverride.findMany({
        where: { locale: "en", isSystem: true },
        select: { key: true },
      });

      for (const { key } of systemKeys) {
        await prisma.translationOverride.upsert({
          where: { key_locale: { key, locale: code } },
          update: {},
          create: { key, locale: code, value: "", isSystem: false },
        });
      }

      return language;
    },

    updateLanguage: async (
      _: any,
      { code, name, isActive }: { code: string; name?: string; isActive?: boolean },
      context: any
    ) => {
      const config = await getApprovalConfig(ApprovalRequestType.TRANSLATION_UPDATE);
      if (config.isActive) {
        const adminUserId = context.adminUserId;
        const request = await createRequest({
          type: ApprovalRequestType.TRANSLATION_UPDATE,
          targetEntityType: "Language",
          targetEntityId: code,
          payload: { code, input: { name, isActive } },
          requestedById: context.adminUserId?.toString() ?? "",
          requestedBy: {
            name: context.adminUser?.name ?? null,
            email: context.adminUser?.email ?? "",
          },
          userHasPermission: true,
        });
        throw new GraphQLError(
          `This action requires ${config.requiredLevels} approval level(s) and has been submitted for review. ` +
            `Request ID: ${request._id.toString()}. It will expire in ${config.expiryHours} hours.`,
          { extensions: { code: "APPROVAL_REQUIRED", requestId: request._id.toString() } }
        );
      }
      const lang = await prisma.language.findUnique({ where: { code } });
      if (!lang) notFound(`Language "${code}"`);

      return prisma.language.update({
        where: { code },
        data: {
          ...(name !== undefined ? { name } : {}),
          ...(isActive !== undefined ? { isActive } : {}),
        },
      });
    },

    deleteLanguage: async (_: any, { code }: { code: string }, context: any) => {
      const approvalCheck = await checkApprovalRequired(
        ApprovalRequestType.TRANSLATION_DELETE,
        { code },
        context.adminUserId?.toString() ?? "",
        context.adminUser?.name ?? null,
        context.adminUser?.email ?? "",
        "Language",
        code
      );
      if (approvalCheck.approvalRequired) {
        throw new GraphQLError(approvalCheck.message!, {
          extensions: { code: "APPROVAL_REQUIRED", requestId: approvalCheck.approvalRequest._id.toString() },
        });
      }
      const lang = await prisma.language.findUnique({ where: { code } });
      if (!lang) notFound(`Language "${code}"`);
      if (!lang) notFound(`Language "${code}`);
      if (lang.isSystem) badInput(`Cannot delete system language "${code}"`);
      if (lang.isDefault) badInput("Cannot delete the default language");

      await prisma.translationOverride.deleteMany({ where: { locale: code, isSystem: false } });
      await prisma.language.delete({ where: { code } });

      return true;
    },

    updateTranslationOverride: async (
      _: any,
      { key, locale, value }: { key: string; locale: string; value: string }
    ) => {
      await i18nService.updateOverride(key, locale, value);

      const override = await prisma.translationOverride.findUnique({
        where: { key_locale: { key, locale } },
      });

      if (!override) internal("Failed to retrieve updated override");

      pubsub.publish(EVENTS.TRANSLATION_UPDATED, {
        translationUpdated: { key, locale, value },
      });

      return override;
    },

    resetTranslationOverride: async (
      _: any,
      { key, locale }: { key: string; locale: string }
    ) => {
      const override = await prisma.translationOverride.findUnique({
        where: { key_locale: { key, locale } },
      });

      if (override?.isSystem) {
        // System keys: restore to file default value, never delete the row
        const fileDefault = FILE_DICTIONARIES[locale]?.[key] ?? "";
        await i18nService.updateOverride(key, locale, fileDefault);

        pubsub.publish(EVENTS.TRANSLATION_UPDATED, {
          translationUpdated: { key, locale, value: fileDefault },
        });
      } else {
        // Non-system keys: delete the row (fall back to nothing / empty)
        await i18nService.resetOverride(key, locale);

        pubsub.publish(EVENTS.TRANSLATION_UPDATED, {
          translationUpdated: { key, locale, value: null },
        });
      }

      return true;
    },
  },

  Subscription: {
    translationUpdated: {
      subscribe: () => pubsub.asyncIterator([EVENTS.TRANSLATION_UPDATED]),
    },
  },
};
