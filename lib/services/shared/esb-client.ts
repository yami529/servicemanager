import { fetchIPv4 } from "@/lib/utils/fetch-ipv4";
import { ESB_BASE_URL } from "@/lib/config/esb-config";

// In-process cache so every ESB request doesn't pay a Redis round-trip.
// 30 s is short enough that a region change is picked up quickly without restart.
let _cachedBaseUrl: string | null = null;
let _cacheExpiresAt = 0;
const BASE_URL_CACHE_MS = 30_000;

function stringifyIfObject(val: unknown): string | undefined {
  if (val === null || val === undefined) return undefined;
  if (typeof val === 'object') return JSON.stringify(val);
  return String(val);
}

export type AuthConfig =
  | { type: "basic"; username: string; password: string }
  | { type: "bearer"; token: string }
  | { type: "api_key"; apiKey: string }
  | null
  | undefined;

export type ESBResponse<T = any> = {
  ok: boolean;
  status: number;
  statusText?: string;
  raw: string;
  data?: T;
  error?: string;
  isOffline?: boolean;
};

export class ESBClient {
  /** Explicit base URL override; when undefined the active region's host is used. */
  protected explicitBaseUrl?: string;
  protected authHeaders: Record<string, string>;

  constructor(opts?: { baseUrl?: string; authentication?: AuthConfig; skipAuthFallback?: boolean }) {
    this.explicitBaseUrl = opts?.baseUrl
      ? opts.baseUrl.replace(/\/$/, "")
      : undefined;
    // authentication: null disables auth entirely; undefined falls back to env vars
    this.authHeaders = opts?.authentication === null || opts?.skipAuthFallback
      ? {}
      : this.resolveAuthHeaders(opts?.authentication);
  }

  /**
   * Resolve the base URL at request time. An explicit baseUrl (e.g. the MOZ
   * IrisClient) always wins; otherwise the active region's core-banking host
   * is used, falling back to ESB_BASE_URL so behavior is unchanged when the
   * region setting is unset or configuration lookup fails.
   */
  private async resolveBaseUrl(): Promise<string> {
    if (this.explicitBaseUrl) return this.explicitBaseUrl;
    const now = Date.now();
    if (_cachedBaseUrl !== null && now < _cacheExpiresAt) return _cachedBaseUrl;
    try {
      const { ConfigurationService } = await import(
        "@/lib/services/configuration-service"
      );
      const base = await ConfigurationService.getActiveCoreBankingBaseUrl();
      _cachedBaseUrl = (base || ESB_BASE_URL).replace(/\/$/, "");
      _cacheExpiresAt = now + BASE_URL_CACHE_MS;
      return _cachedBaseUrl;
    } catch (err) {
      console.error(
        "[ESBClient] Failed to resolve active region base URL; falling back to ESB_BASE_URL. " +
        "If running in Mozambique, core-banking requests may be misrouted.",
        err
      );
      return ESB_BASE_URL.replace(/\/$/, "");
    }
  }

  private resolveAuthHeaders(auth: AuthConfig): Record<string, string> {
    if (auth?.type === "basic") {
      const credentials = Buffer.from(`${auth.username}:${auth.password}`).toString("base64");
      return { Authorization: `Basic ${credentials}` };
    }

    if (auth?.type === "bearer") {
      return { Authorization: `Bearer ${auth.token}` };
    }

    if (auth?.type === "api_key") {
      return {
        apikey: auth.apiKey,
        "X-API-Key": auth.apiKey,
      };
    }

    // Fallback to environment variables
    const apiKey = process.env.ESB_APIKEY || process.env.ESB_API_KEY;
    if (apiKey) {
      return {
        apikey: apiKey,
        "X-API-Key": apiKey,
      };
    }

    const bearer = process.env.ESB_BEARER_TOKEN;
    if (bearer) {
      return { Authorization: `Bearer ${bearer}` };
    }

    const username = process.env.T24_USERNAME || "admin";
    const password = process.env.T24_PASSWORD || "admin";
    const credentials = Buffer.from(`${username}:${password}`).toString("base64");
    return { Authorization: `Basic ${credentials}` };
  }

  protected async request<T = any>(
    path: string,
    options: RequestInit = {}
  ): Promise<ESBResponse<T>> {
    const url = path.startsWith("http")
      ? path
      : `${await this.resolveBaseUrl()}${path.startsWith("/") ? "" : "/"}${path}`;
    
    try {
      const response = await fetchIPv4(url, {
        ...options,
        headers: {
          ...this.authHeaders,
          ...options.headers,
        },
      });

      const raw = await response.text();
      const isNgrokError = raw.includes('ERR_NGROK_3200') || raw.includes('ngrok.io');
      const isOffline = isNgrokError || response.status === 502 || response.status === 503 || response.status === 504;
      
      // DEBUG: Log ESB response
      if (url.includes('35042145') || url.includes('lwb-postpaid-test') || process.env.DEBUG_ESB === 'true') {
        console.log(`DEBUG: ESB Request: ${options.method || 'GET'} ${url}`);
        if (options.body) console.log(`DEBUG: ESB Request Body: ${options.body}`);
        console.log(`DEBUG: ESB Status: ${response.status}`);
        if (isOffline) console.log(`DEBUG: ESB appears to be OFFLINE (ngrok/gateway error)`);
        console.log(`DEBUG: ESB Raw Response: ${raw.substring(0, 500)}${raw.length > 500 ? '...' : ''}`);
      }

      let data: T | undefined;
      
      try {
        if (raw.trim() && !isNgrokError) {
          data = JSON.parse(raw);
        }
      } catch (e) {
        // Not JSON, that's fine for some endpoints
      }

      if (!response.ok || isOffline) {
        return {
          ok: false,
          status: response.status,
          statusText: response.statusText,
          raw,
          data,
          isOffline,
          error: stringifyIfObject((data as any)?.message) || stringifyIfObject((data as any)?.error) || (isNgrokError ? "ESB Endpoint Offline (ngrok)" : raw) || `HTTP ${response.status}`,
        };
      }

      return {
        ok: true,
        status: response.status,
        statusText: response.statusText,
        raw,
        data,
      };
    } catch (error: any) {
      const isOffline = error.message?.includes('ECONNREFUSED') || error.message?.includes('ENOTFOUND') || error.message?.includes('socket hang up');
      return {
        ok: false,
        status: 0,
        raw: error.message || "Network error",
        error: error.message || "Network error",
        isOffline,
      };
    }
  }

  async get<T = any>(path: string, headers?: Record<string, string>): Promise<ESBResponse<T>> {
    return this.request<T>(path, { method: "GET", headers });
  }

  async post<T = any>(path: string, body: any, headers?: Record<string, string>): Promise<ESBResponse<T>> {
    const isXml = typeof body === "string" && (body.trim().startsWith("<") || headers?.["Content-Type"]?.includes("xml"));
    
    return this.request<T>(path, {
      method: "POST",
      headers: {
        "Content-Type": isXml ? "text/xml" : "application/json",
        ...headers,
      },
      body: typeof body === "string" ? body : body ? JSON.stringify(body) : undefined,
    });
  }
}
