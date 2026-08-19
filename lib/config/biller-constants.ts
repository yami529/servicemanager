import { ConfigurationService } from "@/lib/services/configuration-service";
import { getRegionCurrency } from "@/lib/config/region-config";

export interface BillerDefinition {
    type: string;
    name: string;
    displayName: string;
    description: string;
    isActive: boolean;
    features: {
        supportsInvoice: boolean;
        supportsBalanceCheck: boolean;
        requiresTwoStep: boolean;
        supportsAccountLookup: boolean;
        isBundleBased: boolean;
        validationOnly: boolean;
        requiresAccountType: boolean;
    };
    validationRules: {
        accountNumberFormat: string;
        minAmount: number;
        maxAmount: number;
    };
    supportedCurrencies: string[];
    defaultCurrency: string;
    baseUrl?: string; // For factory usage if needed
    endpoints?: Record<string, string>; // For factory usage if needed
}

export const BILLER_DEFINITIONS: BillerDefinition[] = [
    {
        type: "LWB_POSTPAID",
        name: "Lilongwe Water Board",
        displayName: "LWB Water Bill",
        description: "Lilongwe Water Board postpaid water bills",
        isActive: true,
        features: {
            supportsInvoice: false,
            supportsBalanceCheck: false,
            requiresTwoStep: false,
            supportsAccountLookup: true,
            isBundleBased: false,
            validationOnly: false,
            requiresAccountType: false,
        },
        validationRules: {
            accountNumberFormat: "^[0-9]{6,12}$",
            minAmount: 100,
            maxAmount: 1000000,
        },
        supportedCurrencies: ["MWK"],
        defaultCurrency: "MWK",
    },
    {
        type: "BWB_POSTPAID",
        name: "Blantyre Water Board",
        displayName: "BWB Water Bill",
        description: "Blantyre Water Board postpaid water bills",
        isActive: true,
        features: {
            supportsInvoice: false,
            supportsBalanceCheck: false,
            requiresTwoStep: false,
            supportsAccountLookup: true,
            isBundleBased: false,
            validationOnly: false,
            requiresAccountType: false,
        },
        validationRules: {
            accountNumberFormat: "^[0-9]{6,12}$",
            minAmount: 100,
            maxAmount: 1000000,
        },
        supportedCurrencies: ["MWK"],
        defaultCurrency: "MWK",
    },
    {
        type: "SRWB_POSTPAID",
        name: "Southern Region Water Board",
        displayName: "SRWB Water Bill",
        description: "Southern Region Water Board postpaid water bills",
        isActive: true,
        features: {
            supportsInvoice: false,
            supportsBalanceCheck: false,
            requiresTwoStep: false,
            supportsAccountLookup: true,
            isBundleBased: false,
            validationOnly: false,
            requiresAccountType: false,
        },
        validationRules: {
            accountNumberFormat: "^[0-9]{6,12}$",
            minAmount: 100,
            maxAmount: 1000000,
        },
        supportedCurrencies: ["MWK"],
        defaultCurrency: "MWK",
    },
    {
        type: "MASM",
        name: "MASM",
        displayName: "MASM Medical Aid",
        description: "Medical Aid Society of Malawi (MASM) claims and payments",
        isActive: true,
        features: {
            supportsInvoice: false,
            supportsBalanceCheck: false,
            requiresTwoStep: false,
            supportsAccountLookup: true,
            isBundleBased: false,
            validationOnly: false,
            requiresAccountType: true,
        },
        validationRules: {
            accountNumberFormat: "^[0-9]{6,12}$",
            minAmount: 100,
            maxAmount: 1000000,
        },
        supportedCurrencies: ["MWK"],
        defaultCurrency: "MWK",
    },
    {
        type: "REGISTER_GENERAL",
        name: "Register General",
        displayName: "Register General",
        description: "Government payments",
        isActive: true,
        features: {
            supportsInvoice: true,
            supportsBalanceCheck: false,
            requiresTwoStep: true,
            supportsAccountLookup: true,
            isBundleBased: false,
            validationOnly: false,
            requiresAccountType: false,
        },
        validationRules: {
            accountNumberFormat: "^[0-9]+$",
            minAmount: 100,
            maxAmount: 1000000,
        },
        supportedCurrencies: ["MWK"],
        defaultCurrency: "MWK",
    },
    {
        type: "SRWB_PREPAID",
        name: "Southern Region Water Board (Prepaid)",
        displayName: "SRWB Prepaid",
        description: "Southern Region Water Board prepaid token purchase",
        isActive: true,
        features: {
            supportsInvoice: true,
            supportsBalanceCheck: false,
            requiresTwoStep: true,
            supportsAccountLookup: true,
            isBundleBased: false,
            validationOnly: false,
            requiresAccountType: false,
        },
        validationRules: {
            accountNumberFormat: "^[0-9]{6,12}$",
            minAmount: 100,
            maxAmount: 1000000,
        },
        supportedCurrencies: ["MWK"],
        defaultCurrency: "MWK",
    },
    {
        type: "TNM_AIRTIME",
        name: "TNM Airtime",
        displayName: "TNM Airtime",
        description: "TNM Airtime Topup",
        isActive: true,
        features: {
            supportsInvoice: false,
            supportsBalanceCheck: false,
            requiresTwoStep: false,
            supportsAccountLookup: false,
            isBundleBased: false,
            validationOnly: false,
            requiresAccountType: false,
        },
        validationRules: {
            accountNumberFormat: "^(088|099)[0-9]{7}$",
            minAmount: 50,
            maxAmount: 100000,
        },
        supportedCurrencies: ["MWK"],
        defaultCurrency: "MWK",
    },
    {
        type: "AIRTEL_AIRTIME",
        name: "Airtel Airtime",
        displayName: "Airtel Airtime",
        description: "Airtel Airtime Topup",
        isActive: true,
        features: {
            supportsInvoice: false,
            supportsBalanceCheck: false,
            requiresTwoStep: false,
            supportsAccountLookup: false,
            isBundleBased: false,
            validationOnly: false,
            requiresAccountType: false,
        },
        validationRules: {
            accountNumberFormat: "^(099)[0-9]{7}$",
            minAmount: 50,
            maxAmount: 100000,
        },
        supportedCurrencies: ["MWK"],
        defaultCurrency: "MWK",
    }
];

import { BillerCacheService } from "@/lib/services/billers/biller-cache-service";

const DEFAULT_FEATURES: BillerDefinition["features"] = {
    supportsInvoice: false,
    supportsBalanceCheck: false,
    requiresTwoStep: false,
    supportsAccountLookup: true,
    isBundleBased: false,
    validationOnly: false,
    requiresAccountType: false,
};

const DEFAULT_VALIDATION: BillerDefinition["validationRules"] = {
    accountNumberFormat: "^[0-9]+$",
    minAmount: 1,
    maxAmount: 999999999,
};

async function getGenericBillerDefinition(type: string): Promise<BillerDefinition> {
    const regionCurrency = getRegionCurrency(await ConfigurationService.getRegion());
    return {
        type,
        name: type.replace(/_/g, " "),
        displayName: type.replace(/_/g, " "),
        description: `Biller: ${type}`,
        isActive: true,
        features: { ...DEFAULT_FEATURES },
        validationRules: { ...DEFAULT_VALIDATION },
        supportedCurrencies: [regionCurrency],
        defaultCurrency: regionCurrency,
    };
}

/**
 * Get biller definition.
 * PRIMARY SOURCE: Database (Biller.config JSON field)
 * FALLBACK: Hardcoded BILLER_DEFINITIONS (legacy billers)
 * LAST RESORT: Generic defaults
 */
export async function getBillerDefinition(type: string): Promise<BillerDefinition> {
    const regionCurrency = getRegionCurrency(await ConfigurationService.getRegion());

    // 1. Query cache/database first (primary source of truth)
    const biller = await BillerCacheService.getBySlug(type);

    if (biller) {
        const config = (biller.config || {}) as any;
        return {
            type: biller.slug,
            name: biller.name,
            displayName: biller.displayName || biller.name,
            description: biller.description || ``,
            isActive: true,
            features: { ...DEFAULT_FEATURES, ...(config.features || {}) },
            validationRules: { ...DEFAULT_VALIDATION, ...(config.validationRules || {}) },
            supportedCurrencies: config.supportedCurrencies || [biller.currency || regionCurrency],
            defaultCurrency: biller.currency || regionCurrency,
            baseUrl: biller.baseUrl,
        };
    }

    // 2. Fallback to hardcoded legacy definitions
    const legacy = BILLER_DEFINITIONS.find(b => b.type === type);
    if (legacy) return legacy;

    // 3. Last resort: generic defaults
    return getGenericBillerDefinition(type);
}
