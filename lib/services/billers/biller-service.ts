import { prisma } from "@/lib/db/prisma";
import { ESBBillerClient, type BillerHttpResult } from "./esb-client";
import {
  applyResponseMapping,
  evaluateSuccessCheck,
  getSuccessCheckConfig,
  parseRawResponse,
} from "../response-normalization";
import { BillerEndpointType, Biller, BillerEndpoint } from "@prisma/client";
import { BillerCacheService } from "./biller-cache-service";
import { getRegionCurrency } from "@/lib/config/region-config";
import { ConfigurationService } from "@/lib/services/configuration-service";
import { getNestedValue, resolvePlaceholders } from "@/lib/utils/placeholder-template";

function notConfigured(billerType: string, endpointType: string): BillerHttpResult {
    return { ok: false, status: 0, raw: "", error: `No ${endpointType} endpoint configured for biller: ${billerType}` };
}

/**
 * Unified Biller Service
 * Routes requests to appropriate biller service
 * Dynamically utilizes Biller and BillerEndpoint configuration from DB.
 */
export class BillerService {
    /**
     * Resolve template strings with parameters, env variables, and special tokens
     */
    private resolveTemplate(template: string, params: Record<string, any>): string {
        if (!template) return template;

        return resolvePlaceholders(template, (key) => {
            // Environment Variables: {env:VAR_NAME}
            if (key.startsWith('env:')) {
                const envVar = key.split(':')[1];
                return process.env[envVar] || '';
            }

            // Special Tokens
            if (key === 'timestamp_ddmmyyyy') {
                const now = new Date();
                const d = String(now.getDate()).padStart(2, '0');
                const m = String(now.getMonth() + 1).padStart(2, '0');
                const y = now.getFullYear();
                const h = String(now.getHours()).padStart(2, '0');
                const min = String(now.getMinutes()).padStart(2, '0');
                const s = String(now.getSeconds()).padStart(2, '0');
                return `${d}/${m}/${y} ${h}:${min}:${s}`;
            }

            if (key === 'timestamp_iso') {
                return new Date().toISOString().split('.')[0]; // YYYY-MM-DDTHH:mm:ss
            }

            // Parameters: {fieldName} or {nested.field}
            const value = getNestedValue(params, key);
            return value != null ? String(value) : undefined;
        });
    }

    /**
     * Common execution logic for a BillerEndpoint
     */
    private async executeEndpoint(biller: Biller, endpoint: BillerEndpoint, params: Record<string, any>) {
        // Auth is determined by biller-level configuration, not per-endpoint.
        // Internal Key takes precedence; otherwise fall back to Basic Auth credentials.
        const billerConfig = (biller.config || {}) as Record<string, any>;
        const internalKey = billerConfig.internalKey as string | undefined;
        const hasBasicAuth = !!biller.username && !!biller.password;

        // Initialize client with biller's base URL and auth
        const client = new ESBBillerClient({
            baseUrl: biller.baseUrl || undefined,
            authentication: internalKey
                ? null
                : hasBasicAuth
                    ? { type: 'basic', username: biller.username!, password: biller.password! }
                    : null
        });

        // Resolve path variables
        let resolvedPath = this.resolveTemplate(endpoint.path, params);

        // Optionally URL-encode the resolved path after placeholder substitution.
        // Query params are encoded separately by URLSearchParams, so this only
        // affects the path portion.
        if (endpoint.encodePath) {
            resolvedPath = encodeURI(resolvedPath);
        }
        
        // Resolve query params
        let queryParams = endpoint.queryParams as Record<string, any> || {};
        const resolvedQueryParams: Record<string, string> = {};
        for (const [key, value] of Object.entries(queryParams)) {
            resolvedQueryParams[key] = this.resolveTemplate(String(value), params);
        }

        // Build final path with query string
        const queryString = new URLSearchParams(resolvedQueryParams).toString();
        const finalPath = queryString ? `${resolvedPath}${resolvedPath.includes('?') ? '&' : '?'}${queryString}` : resolvedPath;

        // Per-request headers: content-type and any biller-specific headers
        const extraHeaders: Record<string, string> = {};
        if (endpoint.contentType) {
            extraHeaders['Content-Type'] = endpoint.contentType;
        }
        if (internalKey) {
            extraHeaders['Internal-Key'] = internalKey;
        }

        let result;
        if (endpoint.method === 'POST') {
            const body = endpoint.bodyTemplate ? this.resolveTemplate(endpoint.bodyTemplate, params) : params;
            const isXml = endpoint.contentType?.includes("xml");
            result = isXml
                ? await client.postXml(finalPath, body as string, extraHeaders)
                : await client.postBiller(finalPath, body, extraHeaders);
        } else {
            result = await client.getBiller(finalPath, extraHeaders);
        }

        // Business-level success/failure check, independent of HTTP status.
        // Every biller endpoint we've inspected returns HTTP 200 even on a
        // business failure (e.g. water billers: {"response":{"status":"request
        // failed","message":"..."}}; Airtel: <COMMAND><TXNSTATUS>). This is the
        // one place this gets checked - checked unconditionally, independent of
        // parser type. A missing successPath is a configuration error, not a
        // signal to silently fall back to HTTP-status-only checking. Configured
        // via reserved keys inside responseMapping (see getSuccessCheckConfig)
        // rather than dedicated columns, so wiring this up never needs a
        // schema migration.
        if (result.ok) {
            const parsed = parseRawResponse(result.raw, result.data, endpoint.responseParserType);
            if (parsed === null) {
                return { ...result, ok: false, error: "Response could not be parsed" };
            }

            const { successPath, successValues, errorMessagePath } = getSuccessCheckConfig(endpoint.responseMapping as any);

            if (!successPath) {
                return {
                    ...result,
                    ok: false,
                    error: `Endpoint "${endpoint.name}" is missing __successPath in responseMapping - cannot determine business-level success/failure`,
                };
            }

            const { ok: isSuccess, statusValue } = evaluateSuccessCheck(parsed, successPath, successValues);

            if (!isSuccess) {
                const errorMessage = errorMessagePath ? getNestedValue(parsed, errorMessagePath) : undefined;
                return {
                    ...result,
                    ok: false,
                    data: parsed,
                    error: errorMessage != null ? String(errorMessage) : `Business logic failure: ${endpoint.name} returned "${statusValue}" at ${successPath}`,
                };
            }

            const mapped = applyResponseMapping(parsed, endpoint.responseMapping as any);
            return {
                ...result,
                data: mapped
            };
        }

        return result;
    }

    /**
     * Execute a specific biller endpoint by its unique ID
     */
    async executeById(endpointId: string, params: Record<string, any>) {
        try {
            const endpoint = await prisma.billerEndpoint.findUnique({
                where: { id: endpointId },
                include: { biller: true }
            });

            if (!endpoint || !endpoint.isActive) {
                throw new Error(`Endpoint not found or inactive: ${endpointId}`);
            }

            return await this.executeEndpoint(endpoint.biller, endpoint, params);
        } catch (error: any) {
            console.error(`[BillerService] Error in executeById for ${endpointId}:`, error);
            return { ok: false, error: error.message };
        }
    }

    /**
     * Perform a dynamic call using slug and type
     */
    private async dynamicCall(billerType: string, type: BillerEndpointType, params: Record<string, any>) {
        try {
            const [biller, endpoints] = await Promise.all([
                BillerCacheService.getBySlug(billerType),
                BillerCacheService.getEndpoints(billerType, type),
            ]);

            if (!biller || endpoints.length === 0) {
                return null;
            }

            return await this.executeEndpoint(biller, endpoints[0], params);
        } catch (error) {
            console.error(`[BillerService] Error in dynamic call for ${billerType} (${type}):`, error);
            return null;
        }
    }

    /**
     * Lookup account for any biller type
     */
    async lookupAccount(
        billerType: string,
        params: Record<string, any>
    ) {
        const normalizedParams: Record<string, any> = {
            ...params,
            accountNumber: params.accountNumber || params.phoneNumber || params.invoiceNumber || params.msisdn,
            msisdn: params.phoneNumber || params.msisdn || params.accountNumber,
            invoiceNumber: params.invoiceNumber || params.accountNumber,
        };

        const result = await this.dynamicCall(billerType, BillerEndpointType.LOOKUP, normalizedParams);

        return result ?? notConfigured(billerType, "LOOKUP");
    }

    /**
     * Process payment for any biller type
     */
    async processPayment(
        billerType: string,
        params: Record<string, any>
    ) {
        const region = await ConfigurationService.getRegion();
        const regionCurrency = getRegionCurrency(region);
        const normalizedParams: Record<string, any> = {
            ...params,
            msisdn: params.msisdn || params.accountNumber || params.phoneNumber,
            currency: params.currency || regionCurrency,
            creditAccount: params.creditAccount || params.accountNumber,
            creditAccountType: params.creditAccountType || 'account',
            debitAccountType: params.debitAccountType || 'account',
            customerAccountNumber: params.customerAccountNumber || params.debitAccount,
            customerAccountName: params.customerAccountName || 'BILL PAYMENT',
        };

        const result = await this.dynamicCall(billerType, BillerEndpointType.PAYMENT, normalizedParams);

        return result ?? notConfigured(billerType, "PAYMENT");
    }

    /**
     * Get available biller types from database
     */
    async getSupportedBillers() {
        const billers = await prisma.biller.findMany({
            select: { slug: true },
            orderBy: { name: "asc" },
        });
        return billers.map((b) => b.slug);
    }
}

export const billerService = new BillerService();
