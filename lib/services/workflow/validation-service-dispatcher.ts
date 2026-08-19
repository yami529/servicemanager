import { getActiveCoreService } from "@/lib/services/core-banking";
import { accountEnrichmentService } from "@/lib/services/background/account-enrichment";
import { airtimeService } from "@/lib/services/airtime/airtime-service";
import { billerService } from "@/lib/services/billers/biller-service";

export interface ServiceDispatchResult {
    success: boolean;
    output?: any;
    error?: string;
    structuredError?: {
        title: string;
        message: string;
        code: string;
        type: "POPUP" | "BANNER";
    };
}

export class ValidationServiceDispatcher {
    /**
     * Dispatches a validation request to the appropriate internal service
     */
    async dispatch(
        serviceId: string,
        methodId: string,
        params: Record<string, any>
    ): Promise<ServiceDispatchResult> {
        console.log(`[ValidationDispatcher] Dispatching ${serviceId}:${methodId}`, params);

        try {
            let result: ServiceDispatchResult;
            switch (serviceId) {
                case "t24":
                    result = await this.handleT24Service(methodId, params);
                    break;
                case "account_enrichment":
                    result = await this.handleAccountEnrichmentService(methodId, params);
                    break;
                case "airtime":
                    result = await this.handleAirtimeService(methodId, params);
                    break;
                case "billers":
                    result = await this.handleBillerService(methodId, params);
                    break;
                default:
                    result = {
                        success: false,
                        error: `Unknown service: ${serviceId}`,
                        structuredError: {
                            title: "Service Not Found",
                            message: `The service '${serviceId}' is not implemented in the dispatcher.`,
                            code: "SERVICE_NOT_FOUND",
                            type: "BANNER",
                        },
                    };
            }

            return result;
        } catch (error: any) {
            console.error(`[ValidationDispatcher] Error dispatching ${serviceId}:${methodId}:`, error);
            return {
                success: false,
                error: error.message || "Internal dispatcher error",
                structuredError: {
                    title: "Service Error",
                    message: "An unexpected error occurred while processing the validation service.",
                    code: "DISPATCH_ERROR",
                    type: "POPUP",
                },
            };
        }
    }

    private async handleT24Service(
        methodId: string,
        params: Record<string, any>
    ): Promise<ServiceDispatchResult> {
        switch (methodId) {
            case "validate_account": {
                const accountNumber = params.accountNumber;
                if (!accountNumber) {
                    return { success: false, error: "Missing accountNumber parameter" };
                }

                const result = await (await getActiveCoreService()).getFormattedDetails(accountNumber);
                if (!result.ok) {
                    return {
                        success: false,
                        error: result.error || "Failed to validate T24 account",
                        structuredError: {
                            title: "Account Validation Failed",
                            message: result.error || `Account ${accountNumber} could not be validated.`,
                            code: "T24_VALIDATION_ERROR",
                            type: "POPUP",
                        },
                    };
                }

                return {
                    success: true,
                    output: {
                        accountName: result.data?.holderName,
                        currency: result.data?.currency,
                        status: result.data?.accountStatus,
                        holderName: result.data?.holderName,
                        categoryId: result.data?.categoryId,
                        categoryName: result.data?.categoryName,
                    },
                };
            }

            case "get_balance": {
                const accountNumber = params.accountNumber;
                if (!accountNumber) {
                    return { success: false, error: "Missing accountNumber parameter" };
                }

                const result = await (await getActiveCoreService()).getBalance(accountNumber);
                if (!result.ok) {
                    return {
                        success: false,
                        error: result.error || "Failed to fetch balance",
                        structuredError: {
                            title: "Balance Fetch Failed",
                            message: result.error || `Could not fetch balance for account ${accountNumber}.`,
                            code: "T24_BALANCE_ERROR",
                            type: "POPUP",
                        },
                    };
                }

                return {
                    success: true,
                    output: {
                        workingBalance: result.data?.workingBalance,
                        availableBalance: result.data?.availableBalance,
                        clearedBalance: result.data?.clearedBalance,
                        onlineActualBalance: result.data?.onlineActualBalance,
                        ledgerBalance: result.data?.clearedBalance,
                        currency: result.data?.currency,
                    },
                };
            }

            default:
                return { success: false, error: `Unknown T24 method: ${methodId}` };
        }
    }

    private async handleAccountEnrichmentService(
        methodId: string,
        params: Record<string, any>
    ): Promise<ServiceDispatchResult> {
        switch (methodId) {
            case "enrich_profile": {
                const customerId = params.customerId || params.accountNumber;
                if (!customerId) {
                    return { success: false, error: "Missing customerId/accountNumber parameter" };
                }

                const result = await accountEnrichmentService.enrichAccountManual(customerId);
                if (!result.enriched) {
                    return { success: false, error: "Profile enrichment failed" };
                }

                return {
                    success: true,
                    output: {
                        enriched: result.enriched,
                        profileUpdated: result.profileUpdated,
                    },
                };
            }
            default:
                return { success: false, error: `Unknown Account Enrichment method: ${methodId}` };
        }
    }

    private async handleAirtimeService(
        methodId: string,
        params: Record<string, any>
    ): Promise<ServiceDispatchResult> {
        switch (methodId) {
            case "validate_number": {
                const msisdn = params.msisdn;
                if (!msisdn) {
                    return { success: false, error: "Missing msisdn parameter" };
                }

                const result = await (airtimeService as any).validateNumber(msisdn, params.provider);
                return {
                    success: result.isValid,
                    output: result,
                    error: result.isValid ? undefined : (result.error || "Invalid phone number"),
                };
            }
            default:
                return { success: false, error: `Unknown Airtime method: ${methodId}` };
        }
    }

    private async handleBillerService(
        methodId: string,
        params: Record<string, any>
    ): Promise<ServiceDispatchResult> {
        if (!params.endpointId) {
            return {
                success: false,
                error: `No biller endpoint configured for method: ${methodId}`,
                structuredError: {
                    title: "Configuration Error",
                    message: "No biller endpoint is configured for this step. Please select a biller and endpoint in the workflow step settings.",
                    code: "BILLER_NOT_CONFIGURED",
                    type: "BANNER",
                },
            };
        }

        console.log(`[ValidationDispatcher] Executing biller endpoint: ${params.endpointId}`);
        try {
            const result = await billerService.executeById(params.endpointId, params);
            if (!result.ok) {
                return {
                    success: false,
                    error: (result as any).error || "Endpoint execution failed",
                    structuredError: {
                        title: "Lookup Failed",
                        message: (result as any).error || "Validation failed for the provided details.",
                        code: "BILLER_LOOKUP_ERROR",
                        type: "POPUP",
                    },
                };
            }

            return {
                success: true,
                output: (result as any).data || {}
            };
        } catch (error: any) {
            return { success: false, error: error.message || "Endpoint execution failed" };
        }
    }
}

export const validationServiceDispatcher = new ValidationServiceDispatcher();
