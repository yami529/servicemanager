import { NextResponse, NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth/middleware";
import { prisma } from "@/lib/db/prisma";
import { ESBBillerClient } from "@/lib/services/billers/esb-client";
import {
  parseRawResponse,
  applyResponseMapping,
  getSuccessCheckConfig,
  evaluateSuccessCheck,
  suggestResponseMappingCorrections,
  suggestSuccessCheckConfig,
} from "@/lib/services/response-normalization";
import { getNestedValue, resolvePlaceholders } from "@/lib/utils/placeholder-template";
import {
  reserveBillerFunds,
  releaseBillerFunds,
  resolveBillerSuspenseAccount,
} from "@/lib/services/billers/fund-reservation";

/**
 * Resolve {placeholder} tokens in a template string using the provided params.
 * Tokens not present in params are left as-is so the caller can see what's missing.
 */
function resolveTemplate(template: string, params: Record<string, string>): string {
  return resolvePlaceholders(template, (key) => params[key] ?? undefined);
}

function parseAmount(value: string | number | undefined): number | null {
  if (value == null) return null;
  const cleaned = String(value).replace(/,/g, "");
  const parsed = Number(cleaned);
  if (Number.isNaN(parsed) || !Number.isFinite(parsed) || parsed < 0) return null;
  return parsed;
}

function findDebitAccount(params: Record<string, string>): string | undefined {
  return (
    params.debitAccount?.trim() ||
    params.debit_account?.trim() ||
    params.sourceAccount?.trim() ||
    params.source_account?.trim() ||
    params.fromAccount?.trim() ||
    params.from_account?.trim() ||
    params.accountNumber?.trim() ||
    params.account_number?.trim() ||
    undefined
  );
}

export async function POST(request: NextRequest) {
    const user = await requireAuth(request);
    if (!user) {
        return NextResponse.json({ error: "Unauthorized", message: "Valid JWT token required" }, { status: 401 });
    }
    if (user.context !== "ADMIN") {
        return NextResponse.json({ error: "Forbidden", message: "Admin access required" }, { status: 403 });
    }

    let holdResult: Awaited<ReturnType<typeof reserveBillerFunds>> | null = null;
    let suspenseAccount: string | null = null;
    let reservedAmount: number | null = null;
    let originalDebitAccount: string | null = null;

    try {
        const body = await request.json();
        const { endpointId, params: requestParams = {} } = body as {
            endpointId: string;
            params?: Record<string, string>;
        };
        const params = { ...requestParams };

        if (!endpointId) {
            return NextResponse.json({ success: false, error: "billers.endpoints.messages.idRequired" }, { status: 400 });
        }

        // Load endpoint + parent biller for baseUrl and credentials
        const endpoint = await prisma.billerEndpoint.findUnique({
            where: { id: endpointId },
            include: { biller: true },
        });

        if (!endpoint) {
            return NextResponse.json({ success: false, error: "coreBanking.connectionDetail.notFound" }, { status: 404 });
        }

        const { biller } = endpoint;

        // If reserveAmount is enabled, hold funds from the test debit account to the
        // biller suspense account before executing the API. Because this is a test,
        // the hold is always released afterwards so no real settlement occurs.
        if (endpoint.reserveAmount) {
            const amount = parseAmount(params.amount ?? params.testAmount);
            const debitAccount = findDebitAccount(params);

            if (!debitAccount) {
                return NextResponse.json(
                    { success: false, error: "A test debit account is required because Reserve Funds is enabled. Provide debitAccount, sourceAccount, fromAccount, or accountNumber." },
                    { status: 400 }
                );
            }

            if (amount == null) {
                return NextResponse.json(
                    { success: false, error: "A test amount is required because Reserve Funds is enabled. Provide amount or testAmount." },
                    { status: 400 }
                );
            }

            originalDebitAccount = debitAccount;
            reservedAmount = amount;
            suspenseAccount = await resolveBillerSuspenseAccount(biller.id);

            holdResult = await reserveBillerFunds({
                sourceAccountNumber: debitAccount,
                amount,
                currency: params.currency || params.testCurrency,
                description: `Test reservation for ${endpoint.name}`,
                suspenseAccount,
                transactionType: (biller as any).reserveTransactionType || undefined,
                commissionType: (biller as any).reserveCommissionType || undefined,
                commissionCode: (biller as any).reserveCommissionCode || undefined,
            });

            if (!holdResult.success) {
                return NextResponse.json({
                    success: false,
                    error: holdResult.error || "Failed to reserve test funds",
                    stages: { raw: "", parsed: null, mapped: null, mappingAnnotation: null },
                    meta: {
                        endpointId: endpoint.id,
                        billerSlug: biller.slug,
                        method: endpoint.method,
                        reserveAmount: true,
                        reserveStatus: "FAILED",
                    },
                });
            }

            // Make the test call use the suspense account as the debit account so the
            // provider API sees the same account that was reserved against.
            params.debitAccount = suspenseAccount;
            params.debit_account = suspenseAccount;
        }

        // Build credentials from biller record (inherit from env if not configured).
        // Mirrors BillerService.executeEndpoint(): Internal-Key auth takes precedence
        // over Basic Auth when biller.config.internalKey is set (e.g. Airtel/TNM) -
        // without this, calls to those billers fail with "Missing Credentials" even
        // when the integration itself is fine.
        const billerConfig = (biller.config || {}) as Record<string, any>;
        const internalKey = billerConfig.internalKey as string | undefined;
        const esb = new ESBBillerClient({
            baseUrl: biller.baseUrl,
            authentication: internalKey
                ? undefined
                : biller.username && biller.password
                    ? { type: "basic", username: biller.username, password: biller.password }
                    : undefined,
        });
        const extraHeaders: Record<string, string> = {};
        if (internalKey) {
            extraHeaders["Internal-Key"] = internalKey;
        }
        if (endpoint.contentType) {
    extraHeaders["Content-Type"] = endpoint.contentType;
}
        // Resolve path placeholders (e.g. /accounts/{accountNumber})
        const resolvedPath = resolveTemplate(endpoint.path, params);

        // Attach static + resolved query params
        const queryParamsRaw = endpoint.queryParams as Record<string, string> | null;
        let fullPath = resolvedPath;
        if (queryParamsRaw && Object.keys(queryParamsRaw).length > 0) {
            const qs = new URLSearchParams(
                Object.fromEntries(
                    Object.entries(queryParamsRaw).map(([k, v]) => [k, resolveTemplate(String(v), params)])
                )
            ).toString();
            fullPath = `${resolvedPath}${resolvedPath.includes("?") ? "&" : "?"}${qs}`;
        }

        // Make the ESB call
        let result;
        const method = endpoint.method.toUpperCase();

        if (method === "GET") {
            result = await esb.getBiller(fullPath, extraHeaders);
        } else {
            const rawBody = endpoint.bodyTemplate ? resolveTemplate(endpoint.bodyTemplate, params) : "";
            const contentType = endpoint.contentType ?? undefined;

            if (contentType?.includes("xml") || rawBody.trim().startsWith("<")) {
                result = await esb.postXml(fullPath, rawBody, extraHeaders);
            } else {
                let jsonBody: any = rawBody;
                try { jsonBody = rawBody ? JSON.parse(rawBody) : {}; } catch { /* keep as string */ }
                result = await esb.postBiller(fullPath, jsonBody, extraHeaders);
            }
        }

        // Stage 2: parse raw response according to responseParserType
        const parserType = (endpoint as any).responseParserType ?? "JSON";
        const parsed = parseRawResponse(result.raw, result.data, parserType);

        // Business-level success/failure check - mirrors BillerService.executeEndpoint()
        // so this test tool actually reflects what a real call would report, instead of
        // only checking the raw HTTP status (which is 200 even on a business failure).
        // Config lives inside responseMapping under reserved __success* keys.
        const responseMapping = (endpoint as any).responseMapping as Record<string, any> | null;
        const successCheckConfig = getSuccessCheckConfig(responseMapping);
        let businessOk = result.ok;
        let businessError = result.error;
        if (result.ok) {
            if (!successCheckConfig.successPath) {
                businessOk = false;
                businessError = `Endpoint "${endpoint.name}" is missing __successPath in responseMapping - cannot determine business-level success/failure`;
            } else {
                const { ok, statusValue } = evaluateSuccessCheck(parsed, successCheckConfig.successPath, successCheckConfig.successValues);
                businessOk = ok;
                if (!businessOk) {
                    const errorMessage = successCheckConfig.errorMessagePath ? getNestedValue(parsed, successCheckConfig.errorMessagePath) : undefined;
                    businessError = errorMessage != null
                        ? String(errorMessage)
                        : `Business logic failure: ${endpoint.name} returned "${statusValue}" at ${successCheckConfig.successPath}`;
                }
            }
        }

        // Stage 3: apply responseMapping if configured (real per-field mappings
        // only - reserved __success* keys are excluded by applyResponseMapping)
        const realMappingEntries = responseMapping
            ? Object.entries(responseMapping).filter(([key]) => !key.startsWith("__"))
            : [];
        const mapped = realMappingEntries.length > 0
            ? applyResponseMapping(parsed, responseMapping)
            : null;

        // Annotate which mapping keys resolved vs. were missing
        let mappingAnnotation: Record<string, { path: string; value: any; resolved: boolean }> | null = null;
        if (realMappingEntries.length > 0 && parsed) {
            mappingAnnotation = {};
            for (const [key, path] of realMappingEntries) {
                if (typeof path !== "string") continue;
                const value = path.split(".").reduce((cur: any, k) => (cur != null ? cur[k] : undefined), parsed);
                mappingAnnotation[key] = { path, value, resolved: value !== undefined };
            }
        }

        // Auto-suggest corrections only when the HTTP call itself succeeded.
        // Suggesting mappings from a 404/500 error page (e.g., parsed HTML) would
        // produce misleading paths and success checks.
        const mappingSuggestions = result.ok && parsed
            ? suggestResponseMappingCorrections(parsed, responseMapping)
            : [];

        // Evaluate the user's configured success/failure check against the parsed
        // response. This verdict is a faithful preview of what BillerService will
        // do on a real transaction because both use evaluateSuccessCheck().
        const successCheckVerdict = result.ok && parsed
            ? suggestSuccessCheckConfig(parsed, parserType, successCheckConfig, businessOk)
            : {
                  isCorrect: false,
                  configuredPath: successCheckConfig.successPath,
                  configuredValues: successCheckConfig.successValues,
                  actualValue: undefined,
                  reason: businessError ?? "Could not evaluate success check.",
                  suggestion: null,
              };

        const responsePayload: any = {
            success: businessOk,
            error: businessOk ? undefined : businessError,
            stages: {
                raw: result.raw,
                parsed,
                mapped,
                mappingAnnotation,
            },
            verdict: {
                successCheck: successCheckVerdict,
                responseMapping: mappingSuggestions,
            },
            suggestions: {
                responseMapping: mappingSuggestions,
                successCheck: successCheckVerdict.suggestion,
            },
            meta: {
                endpointId: endpoint.id,
                billerSlug: biller.slug,
                method: endpoint.method,
                resolvedPath: fullPath,
                parserType,
                hasResponseMapping: !!mapped,
                reserveAmount: endpoint.reserveAmount,
            },
        };

        if (holdResult?.success && suspenseAccount) {
            responsePayload.meta.reserveStatus = "HELD";
            responsePayload.meta.reserveReference = holdResult.reference;
        }

        return NextResponse.json(responsePayload);
    } catch (error: any) {
        console.error("[BillerEndpointTest]", error);
        return NextResponse.json(
            { success: false, error: "common.state.error" },
            { status: 500 }
        );
    } finally {
        // Tests must never leave money in suspense. Reverse the hold even if the
        // API call reported a business failure.
        if (holdResult?.success && suspenseAccount && reservedAmount != null && originalDebitAccount) {
            try {
                const releaseResult = await releaseBillerFunds({
                    sourceAccountNumber: originalDebitAccount,
                    amount: reservedAmount,
                    reference: holdResult.reference || "",
                    currency: undefined,
                    description: "Test reservation release",
                    suspenseAccount,
                    isWalletSource: holdResult.isWalletSource,
                    sourceAccountRecord: holdResult.sourceAccountRecord ?? undefined,
                });
                console.log("[BillerEndpointTest] Test hold released:", releaseResult);
            } catch (releaseError) {
                console.error("[BillerEndpointTest] Failed to release test hold:", releaseError);
            }
        }
    }
}
