import { ESBClient, AuthConfig, ESBResponse } from "../shared/esb-client";

export type BillerHttpResult = {
    ok: boolean;
    status: number;
    statusText?: string;
    raw: string;
    data?: any;
    error?: string;
};

/**
 * ESB Client for Biller Operations
 * Extends the unified ESBClient to provide Biller-specific response formatting.
 */
export class ESBBillerClient extends ESBClient {
    constructor(opts?: { baseUrl?: string; authentication?: AuthConfig }) {
        super(opts);
    }

    private formatResult(res: ESBResponse): BillerHttpResult {
        return {
            ok: res.ok,
            status: res.status,
            statusText: res.statusText,
            raw: res.raw,
            data: res.data,
            error: res.error,
        };
    }

    /**
     * POST XML to ESB endpoint
     */
    async postXml(
        endpointWithQuery: string,
        xml: string,
        extraHeaders?: Record<string, string>
    ): Promise<BillerHttpResult> {
        const result = await this.post(endpointWithQuery, xml, {
            "Content-Type": extraHeaders?.["Content-Type"] ?? "application/xml",
            ...extraHeaders,
        });
        return this.formatResult(result);
    }

    /**
     * POST JSON to ESB endpoint
     */
    async postBiller(
        endpointWithQuery: string,
        body: any,
        extraHeaders?: Record<string, string>
    ): Promise<BillerHttpResult> {
          const result = await this.post(endpointWithQuery, body, {
        "Content-Type": "application/json",
        ...extraHeaders,
    });
        return this.formatResult(result);
    }

    /**
     * GET from ESB endpoint
     */
    async getBiller(
        endpointWithQuery: string,
        extraHeaders?: Record<string, string>
    ): Promise<BillerHttpResult> {
        const result = await this.get(endpointWithQuery, extraHeaders);
        return this.formatResult(result);
    }
}
