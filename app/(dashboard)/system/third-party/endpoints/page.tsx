"use client";

import { useState, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useI18n } from "@/components/providers/i18n-provider";
import { FdhActionButton } from "@/components/ui/fdh-action-button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  ArrowLeft,
  Code,
  Lock,
  Globe,
  FileJson,
  Info,
  Activity,
  Download,
  X,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import {
  THIRD_PARTY_ENDPOINTS,
  getEndpointsForPermissions,
  generatePostmanCollection,
  type EndpointDefinition,
} from "@/lib/third-party/endpoints";

function downloadPostmanCollection(collection: object, filename: string) {
  const blob = new Blob([JSON.stringify(collection, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function mapEndpointToUI(endpoint: EndpointDefinition) {
  const response: Record<string, { code: number; body: string }> = {};
  endpoint.responses.forEach((resp) => {
    response[resp.name] = {
      code: resp.status,
      body: JSON.stringify(resp.body, null, 2),
    };
  });

  return {
    method: endpoint.method,
    route: endpoint.path,
    permission: endpoint.permission,
    description: endpoint.description,
    headers: endpoint.headers.map((h) => ({
      name: h.name,
      type: h.value,
      required: h.required,
      description: h.description,
    })),
    body: endpoint.body,
    params: endpoint.params,
    response,
  };
}

type UIEndpoint = ReturnType<typeof mapEndpointToUI>;

const GROUP_ORDER = [
  { key: "registrations", label: "Registrations" },
  { key: "users", label: "Users" },
  { key: "merchants", label: "Merchants" },
  { key: "merchant-users", label: "Merchant Users" },
  { key: "forex", label: "Forex" },
  { key: "admin-users", label: "Admin Users" },
];

function getGroupKeyForEndpoint(endpoint: UIEndpoint): string {
  return endpoint.permission.split(":")[0];
}

function groupEndpoints(endpoints: UIEndpoint[]): Record<string, UIEndpoint[]> {
  return endpoints.reduce((acc, endpoint) => {
    const key = getGroupKeyForEndpoint(endpoint);
    if (!acc[key]) acc[key] = [];
    acc[key].push(endpoint);
    return acc;
  }, {} as Record<string, UIEndpoint[]>);
}

function EndpointCard({ endpoint, translate }: { endpoint: UIEndpoint; translate: (key: string) => string }) {
  return (
    <Card className="overflow-hidden border-border shadow-sm hover:shadow-md transition-shadow">
      <CardHeader className="bg-card border-b border-border py-4">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-3">
            <Badge
              className={`${
                endpoint.method === "POST" ? "bg-primary" : "bg-emerald-600"
              } text-white font-mono px-3 py-1`}
            >
              {endpoint.method}
            </Badge>
            <code className="text-lg font-bold text-foreground font-mono tracking-tight">
              {endpoint.route}
            </code>
          </div>
          <Badge
            variant="outline"
            className="flex items-center gap-1.5 px-3 py-1 bg-muted/50 text-foreground border-border rounded-full font-medium italic"
          >
            <Lock className="h-3.5 w-3.5" />
            {endpoint.permission}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="p-6">
        <div className="mb-6 bg-muted/50 border-l-4 border-primary p-4 rounded-r-lg">
          <div className="flex gap-3">
            <Info className="h-5 w-5 text-primary shrink-0 mt-0.5" />
            <p className="text-foreground leading-relaxed">{endpoint.description}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div className="space-y-6">
            {/* Headers */}
            <div>
              <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-2">
                <Activity className="h-4 w-4" />
                {translate("thirdParty.apiReference.headers")}
              </h3>
              <div className="bg-card rounded-lg border border-border overflow-hidden divide-y divide-border">
                {endpoint.headers.map((h, i) => (
                  <div key={i} className="p-3 flex justify-between gap-4">
                    <div>
                      <span className="font-mono text-sm font-bold text-foreground">{h.name}</span>
                      <p className="text-xs text-muted-foreground mt-0.5">{h.description}</p>
                    </div>
                    <div className="text-right">
                      <span className="text-xs font-mono bg-muted px-1.5 py-0.5 rounded text-muted-foreground">
                        {h.type}
                      </span>
                      {h.required && (
                        <span className="ml-2 text-[10px] uppercase font-bold text-destructive">
                          {translate("thirdParty.apiReference.required")}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Params or Body */}
            {endpoint.params ? (
              <div>
                <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-2">
                  <Code className="h-4 w-4" />
                  {translate("thirdParty.apiReference.parameters")}
                </h3>
                <div className="bg-card rounded-lg border border-border overflow-hidden divide-y divide-border">
                  {endpoint.params.map((p, i) => (
                    <div key={i} className="p-3 flex justify-between gap-4">
                      <div>
                        <span className="font-mono text-sm font-bold text-foreground font-bold italic">
                          ?{p.name}
                        </span>
                        <p className="text-xs text-muted-foreground mt-0.5">{p.description}</p>
                      </div>
                      <div className="text-right">
                        <span className="text-xs font-mono bg-muted px-1.5 py-0.5 rounded text-muted-foreground">
                          {p.type}
                        </span>
                        {p.required && (
                          <span className="ml-2 text-[10px] uppercase font-bold text-destructive">
                            {translate("thirdParty.apiReference.required")}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div>
                <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-2">
                  <FileJson className="h-4 w-4" />
                  {translate("thirdParty.apiReference.body")}
                </h3>
                <div className="bg-card rounded-lg border border-border overflow-hidden divide-y divide-border">
                  {endpoint.body?.map((b, i) => (
                    <div key={i} className="p-3 flex justify-between gap-4">
                      <div>
                        <span className="font-mono text-sm font-bold text-foreground font-bold italic">
                          {b.name}
                        </span>
                        <p className="text-xs text-muted-foreground mt-0.5">{b.description}</p>
                      </div>
                      <div className="text-right">
                        <span className="text-xs font-mono bg-muted px-1.5 py-0.5 rounded text-muted-foreground">
                          {b.type}
                        </span>
                        {b.required && (
                          <span className="ml-2 text-[10px] uppercase font-bold text-destructive">
                            {translate("thirdParty.apiReference.required")}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Examples */}
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-2">
              <Code className="h-4 w-4" />
              {translate("thirdParty.apiReference.example")} {translate("thirdParty.apiReference.response")}
            </h3>
            <div className="space-y-4">
              {Object.entries(endpoint.response).map(([key, res]: [any, any]) => (
                <div key={key}>
                  <div className="flex items-center gap-2 mb-2">
                    <span
                      className={`text-[10px] uppercase font-bold ${
                        res.code < 300 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"
                      }`}
                    >
                      {translate("thirdParty.apiReference.status")}: {res.code} ({key})
                    </span>
                  </div>
                  <pre className="p-4 bg-muted text-foreground rounded-lg text-xs font-mono overflow-x-auto border-t-2 border-fdh-orange">
                    {res.body}
                  </pre>
                </div>
              ))}
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function ApiReferencePageInner() {
  const { translate } = useI18n();
  const searchParams = useSearchParams();
  const tokenId = searchParams.get("tokenId");

  const [tokenName, setTokenName] = useState<string | null>(null);
  const [endpointDefs, setEndpointDefs] = useState<EndpointDefinition[]>(THIRD_PARTY_ENDPOINTS);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      setLoading(true);
      if (tokenId) {
        try {
          const res = await fetch(`/api/admin/third-party/tokens/${tokenId}`);
          const result = await res.json();
          if (result.success && result.data) {
            const permissions = result.data.permissions || [];
            setTokenName(result.data.name || "Untitled Token");
            setEndpointDefs(getEndpointsForPermissions(permissions));
          } else {
            toast.error("Token not found");
            setTokenName(null);
            setEndpointDefs(THIRD_PARTY_ENDPOINTS);
          }
        } catch (err) {
          console.error("Error fetching token:", err);
          toast.error("Failed to fetch token details");
          setTokenName(null);
          setEndpointDefs(THIRD_PARTY_ENDPOINTS);
        }
      } else {
        setTokenName(null);
        setEndpointDefs(THIRD_PARTY_ENDPOINTS);
      }
      setLoading(false);
    }
    load();
  }, [tokenId]);

  const endpoints = endpointDefs.map(mapEndpointToUI);
  const grouped = groupEndpoints(endpoints);

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() =>
    GROUP_ORDER.reduce((acc, { key }) => {
      acc[key] = true;
      return acc;
    }, {} as Record<string, boolean>)
  );

  const toggleGroup = (key: string) => {
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleExport = () => {
    const name = tokenId && tokenName ? tokenName : "All Endpoints";
    const sourceEndpoints = tokenId && tokenName ? endpointDefs : THIRD_PARTY_ENDPOINTS;
    const collection = generatePostmanCollection(name, sourceEndpoints);
    downloadPostmanCollection(collection, `${name.replace(/\s+/g, "_")}_postman_collection.json`);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background px-4 py-8">
        <div className="max-w-5xl mx-auto">
          <p className="text-center">{translate("common.state.loading")}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background px-4 py-8">
      <div className="max-w-5xl mx-auto">
        <div className="mb-8">
          <FdhActionButton variant="back" size="sm" className="mb-4" asChild>
            <Link href="/system/third-party">
              <ArrowLeft className="h-4 w-4 mr-2" />
              {translate("thirdParty.apiReference.backToClients")}
            </Link>
          </FdhActionButton>
          <div className="flex items-center gap-3">
            <div className="p-2 bg-primary/10 rounded-lg text-primary">
              <Globe className="h-6 w-6" />
            </div>
            <div className="flex-1">
              <h1 className="text-3xl font-bold text-foreground leading-tight">
                {translate("thirdParty.apiReference.title")}
              </h1>
              <p className="text-muted-foreground mt-1 max-w-2xl text-lg">
                {translate("thirdParty.apiReference.description")}
              </p>
            </div>
            <FdhActionButton variant="submit" size="sm" onClick={handleExport}>
              <Download className="h-4 w-4 mr-2" />
              Export Postman Collection
            </FdhActionButton>
          </div>
        </div>

        {tokenId && tokenName && (
          <div className="mb-6 bg-muted/50 border border-border rounded-lg p-4 flex items-center justify-between">
            <p className="text-sm text-foreground">
              Showing endpoints for token: <strong>{tokenName}</strong>
            </p>
            <Link
              href="/system/third-party/endpoints"
              className="text-sm text-primary hover:text-primary/80 flex items-center gap-1"
            >
              <X className="h-3.5 w-3.5" />
              Clear filter
            </Link>
          </div>
        )}

        <div className="space-y-6">
          {GROUP_ORDER.map(({ key, label }) => {
            const groupEndpoints = grouped[key];
            if (!groupEndpoints || groupEndpoints.length === 0) return null;

            const isOpen = openGroups[key];

            return (
              <div key={key} className="border border-border rounded-lg overflow-hidden bg-card">
                <button
                  type="button"
                  onClick={() => toggleGroup(key)}
                  className="w-full flex items-center justify-between p-4 bg-muted/50 hover:bg-muted transition-colors text-left"
                  aria-expanded={isOpen}
                >
                  <div className="flex items-center gap-3">
                    <h2 className="text-lg font-semibold text-foreground">{label}</h2>
                    <Badge variant="secondary" className="text-xs">
                      {groupEndpoints.length} endpoint{groupEndpoints.length !== 1 ? "s" : ""}
                    </Badge>
                  </div>
                  {isOpen ? (
                    <ChevronUp className="h-5 w-5 text-muted-foreground" />
                  ) : (
                    <ChevronDown className="h-5 w-5 text-muted-foreground" />
                  )}
                </button>
                {isOpen && (
                  <div className="p-4 space-y-6">
                    {groupEndpoints.map((endpoint, index) => (
                      <EndpointCard key={index} endpoint={endpoint} translate={translate} />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default function ApiReferencePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-background px-4 py-8">
          <div className="max-w-5xl mx-auto">
            <p className="text-center">Loading...</p>
          </div>
        </div>
      }
    >
      <ApiReferencePageInner />
    </Suspense>
  );
}
