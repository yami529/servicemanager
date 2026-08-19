/**
 * Multi-Approval System — Configuration
 *
 * Loads and caches approval configurations from MongoDB.
 * Configs define required approval levels and expiry per feature type.
 */

import { GraphQLError } from "graphql";
import { mongoClient } from "@/lib/db/mongodb-client";
import { redis } from "@/lib/db/redis";
import type { Collection } from "mongodb";
import {
  ApprovalRequestType,
  type ApprovalConfig,
} from "./types";

const REDIS_KEY = "approval:configs";
const REDIS_TTL = 60; // seconds

const COLLECTION_NAME = "approval_configs";

// Default configurations — one entry per ApprovalRequestType enum value
const DEFAULT_CONFIGS: Record<ApprovalRequestType, Omit<ApprovalConfig, "_id" | "createdAt" | "updatedAt">> = {
  [ApprovalRequestType.ADMIN_USER_CREATE]: { type: ApprovalRequestType.ADMIN_USER_CREATE, requiredLevels: 2, expiryHours: 12, isActive: false },
  [ApprovalRequestType.ADMIN_USER_UPDATE]: { type: ApprovalRequestType.ADMIN_USER_UPDATE, requiredLevels: 2, expiryHours: 12, isActive: false },
  [ApprovalRequestType.ADMIN_USER_DELETE]: { type: ApprovalRequestType.ADMIN_USER_DELETE, requiredLevels: 2, expiryHours: 12, isActive: false },
  [ApprovalRequestType.ADMIN_USER_UNLOCK]: { type: ApprovalRequestType.ADMIN_USER_UNLOCK, requiredLevels: 2, expiryHours: 12, isActive: false },
  [ApprovalRequestType.ADMIN_USER_BRANCH_ASSIGN]: { type: ApprovalRequestType.ADMIN_USER_BRANCH_ASSIGN, requiredLevels: 2, expiryHours: 12, isActive: false },
  [ApprovalRequestType.BRANCH_ADMIN_ASSIGN]: { type: ApprovalRequestType.BRANCH_ADMIN_ASSIGN, requiredLevels: 2, expiryHours: 12, isActive: false },
  [ApprovalRequestType.ROLE_CREATE]: { type: ApprovalRequestType.ROLE_CREATE, requiredLevels: 2, expiryHours: 12, isActive: false },
  [ApprovalRequestType.ROLE_UPDATE]: { type: ApprovalRequestType.ROLE_UPDATE, requiredLevels: 2, expiryHours: 12, isActive: false },
  [ApprovalRequestType.ROLE_DELETE]: { type: ApprovalRequestType.ROLE_DELETE, requiredLevels: 2, expiryHours: 12, isActive: false },
  [ApprovalRequestType.CHECKBOOK_APPROVE]: { type: ApprovalRequestType.CHECKBOOK_APPROVE, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.REGISTRATION_APPROVE]: { type: ApprovalRequestType.REGISTRATION_APPROVE, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.ADMIN_REGISTRATION_CREATE]: { type: ApprovalRequestType.ADMIN_REGISTRATION_CREATE, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.TRANSACTION_CREATE]: { type: ApprovalRequestType.TRANSACTION_CREATE, requiredLevels: 2, expiryHours: 12, isActive: false },
  [ApprovalRequestType.WALLET_TIER_CREATE]: { type: ApprovalRequestType.WALLET_TIER_CREATE, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.WALLET_TIER_UPDATE]: { type: ApprovalRequestType.WALLET_TIER_UPDATE, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.WALLET_TIER_DELETE]: { type: ApprovalRequestType.WALLET_TIER_DELETE, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.KYC_VERIFY]: { type: ApprovalRequestType.KYC_VERIFY, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.APP_SCREEN_CREATE]: { type: ApprovalRequestType.APP_SCREEN_CREATE, requiredLevels: 2, expiryHours: 72, isActive: false },
  [ApprovalRequestType.APP_SCREEN_DELETE]: { type: ApprovalRequestType.APP_SCREEN_DELETE, requiredLevels: 2, expiryHours: 72, isActive: false },
  [ApprovalRequestType.WORKFLOW_CREATE]: { type: ApprovalRequestType.WORKFLOW_CREATE, requiredLevels: 2, expiryHours: 72, isActive: false },
  [ApprovalRequestType.WORKFLOW_DELETE]: { type: ApprovalRequestType.WORKFLOW_DELETE, requiredLevels: 2, expiryHours: 72, isActive: false },
  [ApprovalRequestType.WORKFLOW_STEP_CREATE]: { type: ApprovalRequestType.WORKFLOW_STEP_CREATE, requiredLevels: 1, expiryHours: 72, isActive: false },
  [ApprovalRequestType.WORKFLOW_STEP_UPDATE]: { type: ApprovalRequestType.WORKFLOW_STEP_UPDATE, requiredLevels: 1, expiryHours: 72, isActive: false },
  [ApprovalRequestType.WORKFLOW_STEP_DELETE]: { type: ApprovalRequestType.WORKFLOW_STEP_DELETE, requiredLevels: 1, expiryHours: 72, isActive: false },
  [ApprovalRequestType.FORM_CREATE]: { type: ApprovalRequestType.FORM_CREATE, requiredLevels: 2, expiryHours: 72, isActive: false },
  [ApprovalRequestType.FORM_DELETE]: { type: ApprovalRequestType.FORM_DELETE, requiredLevels: 2, expiryHours: 72, isActive: false },
  [ApprovalRequestType.TRANSLATION_CREATE]: { type: ApprovalRequestType.TRANSLATION_CREATE, requiredLevels: 1, expiryHours: 48, isActive: false },
  [ApprovalRequestType.TRANSLATION_UPDATE]: { type: ApprovalRequestType.TRANSLATION_UPDATE, requiredLevels: 1, expiryHours: 48, isActive: false },
  [ApprovalRequestType.TRANSLATION_DELETE]: { type: ApprovalRequestType.TRANSLATION_DELETE, requiredLevels: 2, expiryHours: 48, isActive: false },
  [ApprovalRequestType.CARDLESS_WITHDRAWAL_APPROVE]: { type: ApprovalRequestType.CARDLESS_WITHDRAWAL_APPROVE, requiredLevels: 2, expiryHours: 12, isActive: false },
  [ApprovalRequestType.SYSTEM_SETTINGS_UPDATE]: { type: ApprovalRequestType.SYSTEM_SETTINGS_UPDATE, requiredLevels: 2, expiryHours: 72, isActive: false },
  [ApprovalRequestType.EXCHANGE_RATE_CREATE]: { type: ApprovalRequestType.EXCHANGE_RATE_CREATE, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.EXCHANGE_RATE_UPDATE]: { type: ApprovalRequestType.EXCHANGE_RATE_UPDATE, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.EXCHANGE_RATE_DELETE]: { type: ApprovalRequestType.EXCHANGE_RATE_DELETE, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.EXTERNAL_BANK_CREATE]: { type: ApprovalRequestType.EXTERNAL_BANK_CREATE, requiredLevels: 2, expiryHours: 72, isActive: false },
  [ApprovalRequestType.EXTERNAL_BANK_UPDATE]: { type: ApprovalRequestType.EXTERNAL_BANK_UPDATE, requiredLevels: 2, expiryHours: 72, isActive: false },
  [ApprovalRequestType.EXTERNAL_BANK_DELETE]: { type: ApprovalRequestType.EXTERNAL_BANK_DELETE, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.DATABASE_MIGRATION]: { type: ApprovalRequestType.DATABASE_MIGRATION, requiredLevels: 2, expiryHours: 72, isActive: false },
  [ApprovalRequestType.BACKUP_RESTORE]: { type: ApprovalRequestType.BACKUP_RESTORE, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.APP_SCREEN_UPDATE]: { type: ApprovalRequestType.APP_SCREEN_UPDATE, requiredLevels: 2, expiryHours: 72, isActive: false },
  [ApprovalRequestType.WORKFLOW_UPDATE]: { type: ApprovalRequestType.WORKFLOW_UPDATE, requiredLevels: 2, expiryHours: 72, isActive: false },
  [ApprovalRequestType.FORM_UPDATE]: { type: ApprovalRequestType.FORM_UPDATE, requiredLevels: 2, expiryHours: 72, isActive: false },
  [ApprovalRequestType.MOBILE_USER_BLOCK]: { type: ApprovalRequestType.MOBILE_USER_BLOCK, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.MOBILE_USER_UNBLOCK]: { type: ApprovalRequestType.MOBILE_USER_UNBLOCK, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.MOBILE_USER_DELETE]: { type: ApprovalRequestType.MOBILE_USER_DELETE, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.MOBILE_USER_DEREGISTER]: { type: ApprovalRequestType.MOBILE_USER_DEREGISTER, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.MOBILE_USER_REACTIVATE]: { type: ApprovalRequestType.MOBILE_USER_REACTIVATE, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.MOBILE_USER_ACCOUNT_LINK]: { type: ApprovalRequestType.MOBILE_USER_ACCOUNT_LINK, requiredLevels: 1, expiryHours: 24, isActive: false },
  [ApprovalRequestType.MOBILE_USER_ACCOUNT_UNLINK]: { type: ApprovalRequestType.MOBILE_USER_ACCOUNT_UNLINK, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.MOBILE_USER_ACCOUNT_SET_PRIMARY]: { type: ApprovalRequestType.MOBILE_USER_ACCOUNT_SET_PRIMARY, requiredLevels: 1, expiryHours: 24, isActive: false },
  [ApprovalRequestType.DEVICE_APPROVE]: { type: ApprovalRequestType.DEVICE_APPROVE, requiredLevels: 1, expiryHours: 12, isActive: false },
  [ApprovalRequestType.DEVICE_REVOKE]: { type: ApprovalRequestType.DEVICE_REVOKE, requiredLevels: 1, expiryHours: 12, isActive: false },
  [ApprovalRequestType.DEVICE_DELETE]: { type: ApprovalRequestType.DEVICE_DELETE, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.BENEFICIARY_CREATE]: { type: ApprovalRequestType.BENEFICIARY_CREATE, requiredLevels: 1, expiryHours: 24, isActive: false },
  [ApprovalRequestType.BENEFICIARY_UPDATE]: { type: ApprovalRequestType.BENEFICIARY_UPDATE, requiredLevels: 1, expiryHours: 24, isActive: false },
  [ApprovalRequestType.BENEFICIARY_DELETE]: { type: ApprovalRequestType.BENEFICIARY_DELETE, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.BENEFICIARY_TOGGLE_STATUS]: { type: ApprovalRequestType.BENEFICIARY_TOGGLE_STATUS, requiredLevels: 1, expiryHours: 24, isActive: false },
  [ApprovalRequestType.CHECKBOOK_REQUEST_UPDATE]: { type: ApprovalRequestType.CHECKBOOK_REQUEST_UPDATE, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.MOBILE_USER_CREATE]: { type: ApprovalRequestType.MOBILE_USER_CREATE, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.MOBILE_USER_UPDATE]: { type: ApprovalRequestType.MOBILE_USER_UPDATE, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.MOBILE_USER_ACCOUNT_FREEZE]: { type: ApprovalRequestType.MOBILE_USER_ACCOUNT_FREEZE, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.MOBILE_USER_ACCOUNT_UNFREEZE]: { type: ApprovalRequestType.MOBILE_USER_ACCOUNT_UNFREEZE, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.MOBILE_USER_PROFILE_CREATE]: { type: ApprovalRequestType.MOBILE_USER_PROFILE_CREATE, requiredLevels: 1, expiryHours: 24, isActive: false },
  [ApprovalRequestType.MOBILE_USER_PROFILE_UPDATE]: { type: ApprovalRequestType.MOBILE_USER_PROFILE_UPDATE, requiredLevels: 1, expiryHours: 24, isActive: false },
  [ApprovalRequestType.MOBILE_USER_PROFILE_DELETE]: { type: ApprovalRequestType.MOBILE_USER_PROFILE_DELETE, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.MOBILE_USER_PASSWORD_RESET]: { type: ApprovalRequestType.MOBILE_USER_PASSWORD_RESET, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.BILLER_CREATE]: { type: ApprovalRequestType.BILLER_CREATE, requiredLevels: 2, expiryHours: 48, isActive: false },
  [ApprovalRequestType.BILLER_UPDATE]: { type: ApprovalRequestType.BILLER_UPDATE, requiredLevels: 2, expiryHours: 48, isActive: false },
  [ApprovalRequestType.BILLER_DELETE]: { type: ApprovalRequestType.BILLER_DELETE, requiredLevels: 2, expiryHours: 48, isActive: false },
  [ApprovalRequestType.BULK_OPERATION]: { type: ApprovalRequestType.BULK_OPERATION, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.THIRD_PARTY_UPDATE]: { type: ApprovalRequestType.THIRD_PARTY_UPDATE, requiredLevels: 2, expiryHours: 72, isActive: false },
  [ApprovalRequestType.SUPPORT_TICKET_CLOSE]: { type: ApprovalRequestType.SUPPORT_TICKET_CLOSE, requiredLevels: 1, expiryHours: 48, isActive: false },
  [ApprovalRequestType.ACCOUNT_CATEGORY_CREATE]: { type: ApprovalRequestType.ACCOUNT_CATEGORY_CREATE, requiredLevels: 2, expiryHours: 12, isActive: false },
  [ApprovalRequestType.ACCOUNT_CATEGORY_UPDATE]: { type: ApprovalRequestType.ACCOUNT_CATEGORY_UPDATE, requiredLevels: 2, expiryHours: 12, isActive: false },
  [ApprovalRequestType.ACCOUNT_CATEGORY_DELETE]: { type: ApprovalRequestType.ACCOUNT_CATEGORY_DELETE, requiredLevels: 2, expiryHours: 12, isActive: false },
  [ApprovalRequestType.TRANSACTION_TYPE_LIMIT_UPDATE]: { type: ApprovalRequestType.TRANSACTION_TYPE_LIMIT_UPDATE, requiredLevels: 2, expiryHours: 12, isActive: false },
  [ApprovalRequestType.NOTIFICATION_CHANNEL_CONFIG_UPDATE]: { type: ApprovalRequestType.NOTIFICATION_CHANNEL_CONFIG_UPDATE, requiredLevels: 2, expiryHours: 12, isActive: false },
  [ApprovalRequestType.APPROVAL_CONFIG_UPDATE]: { type: ApprovalRequestType.APPROVAL_CONFIG_UPDATE, requiredLevels: 2, expiryHours: 12, isActive: false },
  [ApprovalRequestType.MERCHANT_CREATE]: { type: ApprovalRequestType.MERCHANT_CREATE, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.MERCHANT_UPDATE]: { type: ApprovalRequestType.MERCHANT_UPDATE, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.MERCHANT_DELETE]: { type: ApprovalRequestType.MERCHANT_DELETE, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.MERCHANT_KYC_VERIFY]: { type: ApprovalRequestType.MERCHANT_KYC_VERIFY, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.CONTACT_INFORMATION_UPDATE]: { type: ApprovalRequestType.CONTACT_INFORMATION_UPDATE, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.THIRD_PARTY_USER_CREATE]: { type: ApprovalRequestType.THIRD_PARTY_USER_CREATE, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.THIRD_PARTY_USER_UPDATE]: { type: ApprovalRequestType.THIRD_PARTY_USER_UPDATE, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.THIRD_PARTY_USER_DEACTIVATE]: { type: ApprovalRequestType.THIRD_PARTY_USER_DEACTIVATE, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.THIRD_PARTY_USER_BLOCK]: { type: ApprovalRequestType.THIRD_PARTY_USER_BLOCK, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.THIRD_PARTY_USER_DEREGISTER]: { type: ApprovalRequestType.THIRD_PARTY_USER_DEREGISTER, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.THIRD_PARTY_USER_REACTIVATE]: { type: ApprovalRequestType.THIRD_PARTY_USER_REACTIVATE, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.THIRD_PARTY_MERCHANT_CREATE]: { type: ApprovalRequestType.THIRD_PARTY_MERCHANT_CREATE, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.THIRD_PARTY_MERCHANT_UPDATE]: { type: ApprovalRequestType.THIRD_PARTY_MERCHANT_UPDATE, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.THIRD_PARTY_MERCHANT_DELETE]: { type: ApprovalRequestType.THIRD_PARTY_MERCHANT_DELETE, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.THIRD_PARTY_MERCHANT_USER_ASSIGN]: { type: ApprovalRequestType.THIRD_PARTY_MERCHANT_USER_ASSIGN, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.THIRD_PARTY_MERCHANT_USER_REMOVE]: { type: ApprovalRequestType.THIRD_PARTY_MERCHANT_USER_REMOVE, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.THIRD_PARTY_FOREX_CREATE]: { type: ApprovalRequestType.THIRD_PARTY_FOREX_CREATE, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.THIRD_PARTY_FOREX_UPDATE]: { type: ApprovalRequestType.THIRD_PARTY_FOREX_UPDATE, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.THIRD_PARTY_FOREX_DELETE]: { type: ApprovalRequestType.THIRD_PARTY_FOREX_DELETE, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.THIRD_PARTY_ADMIN_USER_CREATE]: { type: ApprovalRequestType.THIRD_PARTY_ADMIN_USER_CREATE, requiredLevels: 2, expiryHours: 24, isActive: false },
  [ApprovalRequestType.THIRD_PARTY_USER_PASSWORD_RESET]: { type: ApprovalRequestType.THIRD_PARTY_USER_PASSWORD_RESET, requiredLevels: 2, expiryHours: 24, isActive: false },
};


function getCollection(): Collection<ApprovalConfig> | null {
  return mongoClient.getCollection<ApprovalConfig>(COLLECTION_NAME);
}

/**
 * Ensure default configs exist in MongoDB.
 * Called once at startup.
 */
export async function seedApprovalConfigs(): Promise<void> {
  const collection = getCollection();
  if (!collection) {
    console.warn("⚠️ MongoDB not available — skipping approval config seed");
    return;
  }

  const existingTypes = new Set(
    (await collection.find({}, { projection: { type: 1 } }).toArray()).map((c) => c.type)
  );

  const missing = Object.values(DEFAULT_CONFIGS).filter((c) => !existingTypes.has(c.type));

  if (missing.length > 0) {
    await collection.insertMany(
      missing.map((c) => ({
        ...c,
        createdAt: new Date(),
        updatedAt: new Date(),
      }))
    );
    console.log(`✅ Seeded ${missing.length} approval configs`);
  }
}

/**
 * Load all configs into memory cache.
 */
async function loadConfigs(): Promise<Map<ApprovalRequestType, ApprovalConfig>> {
  const collection = getCollection();
  if (!collection) {
    // Fallback to defaults if MongoDB is down
    const map = new Map<ApprovalRequestType, ApprovalConfig>();
    for (const [type, config] of Object.entries(DEFAULT_CONFIGS)) {
      map.set(type as ApprovalRequestType, {
        ...config,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }
    return map;
  }

  const docs = await collection.find({}).toArray();
  const map = new Map<ApprovalRequestType, ApprovalConfig>();

  for (const doc of docs) {
    // Skip stale entries for types no longer in the enum
    if (doc.type in DEFAULT_CONFIGS) {
      map.set(doc.type as ApprovalRequestType, doc);
    }
  }

  // Ensure all types have a config (use defaults for any missing)
  for (const [type, defaultConfig] of Object.entries(DEFAULT_CONFIGS)) {
    if (!map.has(type as ApprovalRequestType)) {
      const fallback: ApprovalConfig = {
        ...defaultConfig,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      map.set(type as ApprovalRequestType, fallback);
    }
  }

  return map;
}

function mapToObject(map: Map<ApprovalRequestType, ApprovalConfig>): Record<string, ApprovalConfig> {
  const obj: Record<string, ApprovalConfig> = {};
  for (const [k, v] of map) obj[k] = v;
  return obj;
}

function objectToMap(obj: Record<string, ApprovalConfig>): Map<ApprovalRequestType, ApprovalConfig> {
  const map = new Map<ApprovalRequestType, ApprovalConfig>();
  for (const [k, v] of Object.entries(obj)) {
    map.set(k as ApprovalRequestType, v);
  }
  return map;
}

/**
 * Get cached configs. Redis is the shared cache; falls back to MongoDB then defaults.
 */
async function getCachedConfigs(): Promise<Map<ApprovalRequestType, ApprovalConfig>> {
  try {
    const cached = await redis.get(REDIS_KEY);
    if (cached) return objectToMap(JSON.parse(cached));
  } catch { /* fall through */ }

  const map = await loadConfigs();

  try {
    await redis.setex(REDIS_KEY, REDIS_TTL, JSON.stringify(mapToObject(map)));
  } catch { /* non-fatal */ }

  return map;
}

/**
 * Get config for a specific feature type.
 */
export async function getApprovalConfig(type: ApprovalRequestType): Promise<ApprovalConfig> {
  const configs = await getCachedConfigs();
  const config = configs.get(type);
  if (!config) {
    throw new GraphQLError(`No approval config found for type: ${type}`, {
      extensions: { code: "NOT_FOUND" },
    });
  }
  return config;
}

/**
 * Get all configs.
 */
export async function getAllApprovalConfigs(): Promise<ApprovalConfig[]> {
  const configs = await getCachedConfigs();
  return Array.from(configs.values());
}

/**
 * Update a config (admin action). Invalidates cache.
 */
export async function updateApprovalConfig(
  type: ApprovalRequestType,
  updates: Partial<Pick<ApprovalConfig, "requiredLevels" | "expiryHours" | "isActive">>
): Promise<ApprovalConfig> {
  const collection = getCollection();
  if (!collection) {
    throw new GraphQLError("MongoDB not available — cannot update approval config", {
      extensions: { code: "SERVICE_UNAVAILABLE" },
    });
  }

  // Validate
  if (updates.requiredLevels !== undefined) {
    if (updates.requiredLevels < 1 || updates.requiredLevels > 2) {
      throw new GraphQLError("requiredLevels must be between 1 and 2", {
        extensions: { code: "BAD_USER_INPUT" },
      });
    }
  }
  if (updates.expiryHours !== undefined) {
    if (updates.expiryHours < 1) {
      throw new GraphQLError("expiryHours must be at least 1", {
        extensions: { code: "BAD_USER_INPUT" },
      });
    }
  }

  const result = await collection.findOneAndUpdate(
    { type },
    { $set: { ...updates, updatedAt: new Date() } },
    { returnDocument: "after", upsert: false }
  );

  if (!result) {
    throw new GraphQLError(`Approval config not found for type: ${type}`, {
      extensions: { code: "NOT_FOUND" },
    });
  }

  try {
    await redis.del(REDIS_KEY);
  } catch { /* non-fatal */ }

  return result;
}

/**
 * Invalidate the config cache.
 * Call this after any external config change.
 */
export async function invalidateConfigCache(): Promise<void> {
  try {
    await redis.del(REDIS_KEY);
  } catch { /* non-fatal */ }
}
