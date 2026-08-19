import { AuditStatus, AuditUserType } from '@/types/enums';
import { XMLParser } from "fast-xml-parser";
import { ESBClient, AuthConfig } from "../shared/esb-client";

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  removeNSPrefix: true, // easier to traverse (soapenv:Body -> Body)
});

export type AirtimeTopupHttpResult = {
  ok: boolean;
  status: number;
  statusText?: string;
  raw: string;
  data?: any;
  error?: string;
};

function tryParseJson(text: string) {
  const trimmed = text.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}

function tryParseXml(text: string) {
  const trimmed = text.trim();
  if (!trimmed || !trimmed.startsWith("<")) return null;
  try {
    return xmlParser.parse(trimmed);
  } catch {
    return null;
  }
}

export class ESBAirtimeTopupService {
  private client: ESBClient;

  constructor(opts?: { baseUrl?: string; authentication?: AuthConfig }) {
    this.client = new ESBClient({
      baseUrl: opts?.baseUrl,
      authentication: opts?.authentication,
    });
  }

  async postXml(
    endpointWithQuery: string,
    xml: string,
    extraHeaders?: Record<string, string>
  ): Promise<AirtimeTopupHttpResult> {
    const result = await this.client.post(endpointWithQuery, xml, {
      "Content-Type": "text/xml",
      ...extraHeaders,
    });

    const raw = result.raw;
    const data = tryParseJson(raw);
    let xmlData = !data ? tryParseXml(raw) : null;

    if (!result.ok) {
      let errorMessage = result.error || `HTTP ${result.status}`;

      if (xmlData && !data) {
        // Handle double-wrapping in <string> tag (TNM ESB pattern)
        // This occurs when the ESB returns XML content as a string within an XML wrapper
        if (xmlData.string && typeof xmlData.string === 'string' && xmlData.string.trim().startsWith("<")) {
          const innerXml = tryParseXml(xmlData.string);
          if (innerXml) {
            xmlData = innerXml;
          }
        }

        // Common XML Error patterns
        // 1. SOAP Fault
        if (xmlData.Envelope?.Body?.Fault) {
          const fault = xmlData.Envelope.Body.Fault;
          errorMessage = fault.faultstring || fault.faultcode || errorMessage;
        }
        // 2. TNM Recharge Response pattern
        else if (xmlData.Envelope?.Body?.rechargeResponse?.RechargeResponse) {
          const resp = xmlData.Envelope.Body.rechargeResponse.RechargeResponse;
          errorMessage = resp.ResponseMsg || resp.CommandStatus || errorMessage;
        }
        // 3. Airtel/Generic Command Response
        else if (xmlData.COMMAND) {
          errorMessage =
            xmlData.COMMAND.MESSAGE ||
            xmlData.COMMAND.TXNSTATUS ||
            xmlData.COMMAND.Message ||
            errorMessage;
        }
        // 4. Simple Error Tag
        else if (xmlData.Error) {
          errorMessage = xmlData.Error.Message || xmlData.Error || errorMessage;
        }
        // 5. Response with Status/Message
        else if (xmlData.Response?.Message) {
          errorMessage = xmlData.Response.Message;
        }
      }

      return {
        ok: false,
        status: result.status,
        statusText: result.statusText,
        raw,
        data: data ?? xmlData ?? undefined,
        error: errorMessage,
      };
    } else {
      // Also check if sucessful HTTP response contains business logic error (common in legacy XML APIs)
      if (xmlData) {
        if (xmlData.COMMAND && xmlData.COMMAND.TXNSTATUS && String(xmlData.COMMAND.TXNSTATUS) !== "200" && String(xmlData.COMMAND.TXNSTATUS) !== AuditStatus.SUCCESS) {
          return {
            ok: false,
            status: 400, // Treat as client error
            statusText: "Business Logic Error",
            raw,
            data: xmlData,
            error: xmlData.COMMAND.MESSAGE || `Transaction Failed: ${xmlData.COMMAND.TXNSTATUS}`
          };
        }
      }
    }

    return {
      ok: true,
      status: result.status,
      statusText: result.statusText,
      raw,
      data: data ?? xmlData ?? undefined,
    };
  }
}

