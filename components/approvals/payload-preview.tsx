"use client";

import { Badge } from "@/components/ui/badge";

function formatKey(key: string): string {
  return key
    .replace(/([A-Z])/g, " $1")
    .replace(/^./, (str) => str.toUpperCase())
    .replace(/_/g, " ");
}

function formatType(type: string): string {
  return type
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (l) => l.toUpperCase());
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  if (Array.isArray(value)) {
    if (value.length === 0) return "Empty list";
    if (value.every((v) => typeof v === "string" || typeof v === "number")) {
      return value.join(", ");
    }
    return `${value.length} item(s)`;
  }
  if (typeof value === "object") {
    return "{ … }";
  }
  return String(value);
}

function isSimpleValue(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (["string", "number", "boolean"].includes(typeof value)) return true;
  if (Array.isArray(value) && value.every((v) => ["string", "number", "boolean"].includes(typeof v))) return true;
  return false;
}

interface FieldRowProps {
  label: string;
  value: React.ReactNode;
  badge?: string;
}

function FieldRow({ label, value, badge }: FieldRowProps) {
  return (
    <div className="flex items-center justify-between rounded-lg border p-2.5 gap-4">
      <div className="flex items-center gap-2">
        <span className="text-sm text-muted-foreground">{label}</span>
        {badge && <Badge variant="outline" className="text-[10px]">{badge}</Badge>}
      </div>
      <span className="text-sm font-medium text-right">{value}</span>
    </div>
  );
}

function GenericPayload({ payload }: { payload: Record<string, unknown> }) {
  // Unwrap common wrapper patterns
  const data = payload.input && typeof payload.input === "object"
    ? (payload.input as Record<string, unknown>)
    : payload;

  const entries = Object.entries(data).filter(([, v]) => v !== undefined);

  // Separate simple fields from nested objects/arrays
  const simpleEntries = entries.filter(([, v]) => isSimpleValue(v));
  const complexEntries = entries.filter(([, v]) => !isSimpleValue(v));

  return (
    <div className="space-y-3">
      {simpleEntries.length > 0 && (
        <div className="grid gap-2">
          {simpleEntries.map(([key, value]) => (
            <FieldRow
              key={key}
              label={formatKey(key)}
              value={formatValue(value)}
              badge={key === "id" ? "ID" : undefined}
            />
          ))}
        </div>
      )}

      {complexEntries.length > 0 && (
        <div className="space-y-2">
          {complexEntries.map(([key, value]) => (
            <div key={key} className="rounded-lg border p-3 space-y-2">
              <div className="text-xs text-muted-foreground uppercase tracking-wide">{formatKey(key)}</div>
              {Array.isArray(value) ? (
                <div className="space-y-1">
                  {value.length === 0 ? (
                    <span className="text-sm text-muted-foreground">Empty list</span>
                  ) : (
                    value.map((item, i) => (
                      <div key={i} className="text-sm">
                        {typeof item === "object" && item !== null ? (
                          <div className="grid gap-1 pl-2 border-l-2">
                            {Object.entries(item).filter(([, v]) => v !== undefined).map(([k, v]) => (
                              <div key={k} className="flex justify-between gap-2">
                                <span className="text-xs text-muted-foreground">{formatKey(k)}</span>
                                <span className="text-xs font-medium">{formatValue(v)}</span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <span className="font-medium">{formatValue(item)}</span>
                        )}
                      </div>
                    ))
                  )}
                </div>
              ) : typeof value === "object" && value !== null ? (
                <div className="grid gap-1 pl-2 border-l-2">
                  {Object.entries(value as Record<string, unknown>)
                    .filter(([, v]) => v !== undefined)
                    .map(([k, v]) => (
                      <div key={k} className="flex justify-between gap-2">
                        <span className="text-xs text-muted-foreground">{formatKey(k)}</span>
                        <span className="text-xs font-medium">{formatValue(v)}</span>
                      </div>
                    ))}
                </div>
              ) : (
                <span className="text-sm font-medium">{formatValue(value)}</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ApprovalConfigPayload({ payload }: { payload: any }) {
  const { type: targetType, updates } = payload;
  const entries = updates ? Object.entries(updates).filter(([, v]) => v !== undefined) : [];

  return (
    <div className="space-y-3">
      <div className="rounded-lg border bg-card p-3">
        <div className="text-xs text-muted-foreground uppercase tracking-wide">Target Configuration</div>
        <div className="mt-1 text-sm font-medium">{formatType(targetType)}</div>
        <div className="text-xs text-muted-foreground">{targetType}</div>
      </div>
      {entries.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs text-muted-foreground uppercase tracking-wide">Proposed Changes</div>
          <div className="grid gap-2">
            {entries.map(([key, value]) => (
              <FieldRow
                key={key}
                label={
                  key === "requiredLevels" ? "Required Approval Levels" :
                  key === "expiryHours" ? "Expiry Hours" :
                  key === "isActive" ? "Active Status" :
                  formatKey(key)
                }
                value={typeof value === "boolean" ? (value ? "Enabled" : "Disabled") : String(value)}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

interface PayloadPreviewProps {
  type: string;
  payload: any;
}

export function PayloadPreview({ type, payload }: PayloadPreviewProps) {
  if (!payload || typeof payload !== "object") {
    return (
      <pre className="rounded-lg bg-muted p-3 text-xs overflow-x-auto">
        {String(payload ?? "")}
      </pre>
    );
  }

  // Type-specific custom renderers
  if (type === "APPROVAL_CONFIG_UPDATE") {
    return <ApprovalConfigPayload payload={payload} />;
  }

  // Generic renderer for all other types
  return <GenericPayload payload={payload} />;
}
