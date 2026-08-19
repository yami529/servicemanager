import { ESBClient } from "@/lib/services/shared/esb-client";
import type { ESBResponse } from "@/lib/services/shared/esb-client";
import {
  MOZ_IRIS_BASE_URL,
  MOZ_IRIS_COMPANY_ID,
  MOZ_IRIS_CREDENTIALS,
  MOZ_IRIS_DEVICE_ID,
  MOZ_IRIS_USER_ROLE,
} from "@/lib/config/moz-config";

export type IrisHeader = {
  id?: string;
  status?: string;
  transactionStatus?: string;
  audit?: { versionNumber?: string };
  page?: { size?: number; startIndex?: number; token?: string };
  data?: Record<string, any>;
};

export type IrisError = {
  type?: string;
  errorDetails?: Array<{ code?: string; message?: string; fieldName?: string }>;
};

export type IrisEnvelope<T = any> = {
  header: IrisHeader;
  body?: T;
  error?: IrisError;
};

export type IrisResponse<T = any> = ESBResponse<IrisEnvelope<T>>;

export function irisBody(body: object) {
  return { header: { audit: { versionNumber: "" } }, body };
}

export class IrisClient extends ESBClient {
  constructor() {
    super({ baseUrl: MOZ_IRIS_BASE_URL });
    this.authHeaders = {
      credentials: MOZ_IRIS_CREDENTIALS,
      companyId: MOZ_IRIS_COMPANY_ID,
      deviceId: MOZ_IRIS_DEVICE_ID,
      userRole: MOZ_IRIS_USER_ROLE,
    };
  }

  irisGet<T = any>(path: string): Promise<IrisResponse<T>> {
    return this.get(path) as Promise<IrisResponse<T>>;
  }

  irisPost<T = any>(path: string, body: object): Promise<IrisResponse<T>> {
    return this.post(path, body) as Promise<IrisResponse<T>>;
  }

  irisPut<T = any>(path: string, body: object): Promise<IrisResponse<T>> {
    return this.request(path, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }) as Promise<IrisResponse<T>>;
  }

  irisDelete<T = any>(path: string, body?: object): Promise<IrisResponse<T>> {
    return this.request(path, {
      method: "DELETE",
      headers: body ? { "Content-Type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
    }) as Promise<IrisResponse<T>>;
  }
}

export const irisClient = new IrisClient();
