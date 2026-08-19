"use client";

import { useState, useEffect } from "react";
import { BillerEndpoint } from "@prisma/client";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Checkbox } from "@/components/ui/checkbox";
import { CheckCircle2, XCircle, Loader2, FlaskConical, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/components/providers/i18n-provider";
import { extractPlaceholders } from "@/lib/utils/placeholder-template";

interface EndpointTestDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    endpoint: BillerEndpoint | null;
    onApplySuggestions?: (payload: {
        responseMapping: Record<string, string>;
        successPath?: string;
        successValues?: string[];
        errorMessagePath?: string;
    }) => void;
}

export function EndpointTestDialog({ open, onOpenChange, endpoint, onApplySuggestions }: EndpointTestDialogProps) {
    const { translate } = useI18n();
    const [params, setParams] = useState<Record<string, string>>({});
    const [testDebitAccount, setTestDebitAccount] = useState("");
    const [testAmount, setTestAmount] = useState("");
    const [testCurrency, setTestCurrency] = useState("");
    const [loading, setLoading] = useState(false);
    const [result, setResult] = useState<any>(null);
    const [selectedSuggestions, setSelectedSuggestions] = useState<Set<string>>(new Set());

    // Extract placeholders from path and body template
    const [allPlaceholders, setAllPlaceholders] = useState<string[]>([]);

    useEffect(() => {
        if (endpoint) {
            const placeholders = new Set<string>();

            // From path, body template, and query params
            extractPlaceholders(endpoint.path).forEach((key) => placeholders.add(key));
            if (endpoint.bodyTemplate) {
                extractPlaceholders(endpoint.bodyTemplate)
                    .forEach((key) => { if (!key.startsWith('env:')) placeholders.add(key); });
            }
            if (endpoint.queryParams) {
                const qp = endpoint.queryParams as Record<string, string>;
                Object.values(qp).forEach((val) => {
                    extractPlaceholders(val).forEach((key) => placeholders.add(key));
                });
            }

            setAllPlaceholders(Array.from(placeholders));
            setResult(null);
            setParams({});
            setSelectedSuggestions(new Set());
            setTestDebitAccount("");
            setTestAmount("");
            setTestCurrency("");
        }
    }, [endpoint]);

    const runTest = async () => {
        if (!endpoint) return;
        setLoading(true);
        setResult(null);
        try {
            const testParams: Record<string, string> = { ...params };
            if (endpoint.reserveAmount) {
                if (testDebitAccount.trim()) testParams.debitAccount = testDebitAccount.trim();
                if (testAmount.trim()) testParams.amount = testAmount.trim();
                if (testCurrency.trim()) testParams.currency = testCurrency.trim();
            }

            const res = await fetch("/api/services/biller-endpoint-test", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ endpointId: endpoint.id, params: testParams }),
            });
            const data = await res.json();
            setResult(data);
            setSelectedSuggestions(new Set());
            if (!data.success) toast.error(data.error ?? translate("billers.endpoints.messages.callFailed"));
        } catch (e: any) {
            toast.error(e.message ?? "Network error");
        } finally {
            setLoading(false);
        }
    };

    const isApplicableMappingSuggestion = (s: any) =>
        s.suggestedPath && (s.suggestedPath !== s.oldPath || s.confidence !== "exact");

    const handleApplyMappingSuggestions = () => {
        if (!onApplySuggestions || !result?.suggestions || !endpoint) return;

        const currentMapping = (endpoint.responseMapping as Record<string, any>) ?? {};
        const realEntries = Object.entries(currentMapping).filter(
            ([key]) => !key.startsWith("__")
        );

        const correctedMapping: Record<string, string> = {};
        for (const [key, path] of realEntries) {
            if (typeof path !== "string") continue;
            correctedMapping[key] = path;
        }

        for (const suggestion of result.suggestions.responseMapping ?? []) {
            if (
                selectedSuggestions.has(suggestion.key) &&
                isApplicableMappingSuggestion(suggestion)
            ) {
                correctedMapping[suggestion.key] = suggestion.suggestedPath;
            }
        }

        onApplySuggestions({ responseMapping: correctedMapping });
        onOpenChange(false);
    };

    const hasApplicableMappingSuggestions = Boolean(
        result?.suggestions &&
        (result.suggestions.responseMapping ?? []).some(isApplicableMappingSuggestion)
    );

    const successCheckVerdict = result?.verdict?.successCheck;

    if (!endpoint) return null;

    const hasMapping = endpoint.responseMapping && Object.keys(endpoint.responseMapping as any).length > 0;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[800px] max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2 text-left">
                        <FlaskConical className="h-4 w-4" />
                        {translate("billers.endpoints.testEndpoint")}: {endpoint.name}
                    </DialogTitle>
                    <DialogDescription className="font-mono text-xs text-left">
                        {endpoint.method} {endpoint.path}
                        {endpoint.responseParserType && endpoint.responseParserType !== "JSON" && (
                            <Badge variant="outline" className="ml-2 text-[10px]">{endpoint.responseParserType}</Badge>
                        )}
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-4">
                    {/* Parameter inputs */}
                    {allPlaceholders.length > 0 && (
                        <div className="space-y-3 border rounded-md p-4 bg-muted/30">
                            <p className="text-xs font-semibold uppercase text-muted-foreground tracking-wide">
                                {translate("billers.endpoints.testParameters")}
                            </p>
                            <div className="grid grid-cols-2 gap-3">
                                {allPlaceholders.map((key) => (
                                    <div key={key} className="space-y-1">
                                        <Label className="text-xs font-mono">{`{${key}}`}</Label>
                                        <Input
                                            placeholder={`value for ${key}`}
                                            className="h-8 text-xs font-mono"
                                            value={params[key] ?? ""}
                                            onChange={(e) =>
                                                setParams((prev) => ({ ...prev, [key]: e.target.value }))
                                            }
                                        />
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {allPlaceholders.length === 0 && (
                        <p className="text-xs text-muted-foreground">
                            {translate("billers.endpoints.noPlaceholders")}
                        </p>
                    )}

                    {endpoint.reserveAmount && (
                        <div className="space-y-3 border rounded-md p-4 bg-amber-50/50 dark:bg-amber-900/10 border-amber-200 dark:border-amber-800">
                            <p className="text-xs font-semibold uppercase text-amber-700 dark:text-amber-400 tracking-wide">
                                Reserve Funds Test
                            </p>
                            <p className="text-xs text-amber-700 dark:text-amber-400">
                                This endpoint has Reserve Funds enabled. The test will hold funds from the test account, execute the call using the biller suspense account, then release the hold.
                            </p>
                            <div className="grid grid-cols-3 gap-3">
                                <div className="space-y-1">
                                    <Label className="text-xs">Test Debit Account</Label>
                                    <Input
                                        placeholder="e.g. 1000243961"
                                        className="h-8 text-xs font-mono"
                                        value={testDebitAccount}
                                        onChange={(e) => setTestDebitAccount(e.target.value)}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs">Test Amount</Label>
                                    <Input
                                        placeholder="e.g. 1000"
                                        className="h-8 text-xs font-mono"
                                        value={testAmount}
                                        onChange={(e) => setTestAmount(e.target.value)}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs">Test Currency</Label>
                                    <Input
                                        placeholder="e.g. MWK"
                                        className="h-8 text-xs font-mono"
                                        value={testCurrency}
                                        onChange={(e) => setTestCurrency(e.target.value)}
                                    />
                                </div>
                            </div>
                        </div>
                    )}

                    <Button onClick={runTest} disabled={loading} className="w-full">
                        {loading ? (
                            <><Loader2 className="h-4 w-4 mr-2 animate-spin" />{translate("billers.endpoints.running")}</>
                        ) : (
                            <><FlaskConical className="h-4 w-4 mr-2" />{translate("billers.endpoints.runTest")}</>
                        )}
                    </Button>

                    {/* Results */}
                    {result && (
                        <div className="space-y-3">
                            {/* Success-check verdict card */}
                            {successCheckVerdict && (
                                <div className={`rounded-md border px-3 py-3 ${successCheckVerdict.isCorrect ? "bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800" : "bg-destructive/5 border-destructive/20"}`}>
                                    <div className="flex items-start gap-3">
                                        {successCheckVerdict.isCorrect ? (
                                            <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                                        ) : (
                                            <XCircle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
                                        )}
                                        <div className="flex-1 min-w-0">
                                            <div className="text-sm font-semibold">
                                                {successCheckVerdict.isCorrect
                                                    ? "Your success check is correct"
                                                    : "Your success check is wrong"}
                                            </div>
                                            <div className="text-xs text-muted-foreground mt-1">
                                                {successCheckVerdict.reason}
                                            </div>
                                            {!successCheckVerdict.isCorrect && successCheckVerdict.suggestion && onApplySuggestions && (
                                                <div className="mt-3 space-y-2">
                                                    <div className="text-xs font-medium">Suggested fix:</div>
                                                    <div className="text-xs font-mono bg-background rounded border px-2 py-1.5 space-y-1">
                                                        <div>Path: {successCheckVerdict.suggestion.successPath}</div>
                                                        <div>Values: {(successCheckVerdict.suggestion.successValues ?? []).join(", ")}</div>
                                                        {successCheckVerdict.suggestion.errorMessagePath && (
                                                            <div>Error path: {successCheckVerdict.suggestion.errorMessagePath}</div>
                                                        )}
                                                    </div>
                                                    <Button
                                                        variant="outline"
                                                        size="sm"
                                                        onClick={() => {
                                                            const currentMapping = (endpoint.responseMapping as Record<string, any>) ?? {};
                                                            const realMapping = Object.fromEntries(
                                                                Object.entries(currentMapping).filter(([k]) => !k.startsWith("__"))
                                                            );
                                                            onApplySuggestions({
                                                                responseMapping: realMapping,
                                                                successPath: successCheckVerdict.suggestion.successPath ?? undefined,
                                                                successValues: successCheckVerdict.suggestion.successValues ?? undefined,
                                                                errorMessagePath: successCheckVerdict.suggestion.errorMessagePath ?? undefined,
                                                            });
                                                            onOpenChange(false);
                                                        }}
                                                    >
                                                        <Wand2 className="h-3.5 w-3.5 mr-2" />
                                                        Apply success-check fix
                                                    </Button>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* Compact call meta */}
                            {result.meta && (
                                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                                    {result.meta.reserveAmount && (
                                        <Badge variant="outline" className="text-[10px]">
                                            Reserve: {result.meta.reserveStatus ?? "N/A"}
                                        </Badge>
                                    )}
                                    <span className="font-mono opacity-70">
                                        {result.meta.method} {result.meta.resolvedPath}
                                    </span>
                                    <span className="font-mono opacity-70">
                                        parser: {result.meta.parserType}
                                    </span>
                                </div>
                            )}

                            <Tabs defaultValue={hasMapping ? "mapped" : "parsed"}>
                                <TabsList className="w-full">
                                    <TabsTrigger value="mapped" disabled={!hasMapping} className="flex-1">
                                        {translate("billers.endpoints.mappedOutput")}
                                        {!hasMapping && <span className="ml-1 text-[10px] opacity-50">({translate("billers.endpoints.noMapping")})</span>}
                                    </TabsTrigger>
                                    <TabsTrigger value="annotation" disabled={!result.stages?.mappingAnnotation} className="flex-1">
                                        {translate("billers.endpoints.pathAudit")}
                                    </TabsTrigger>
                                    <TabsTrigger value="suggestions" disabled={!hasApplicableMappingSuggestions} className="flex-1">
                                        Suggestions
                                        {hasApplicableMappingSuggestions && (
                                            <Badge variant="outline" className="ml-1 text-[10px]">
                                                {(result.suggestions.responseMapping ?? []).filter(isApplicableMappingSuggestion).length}
                                            </Badge>
                                        )}
                                    </TabsTrigger>
                                    <TabsTrigger value="parsed" className="flex-1">
                                        {translate("billers.endpoints.parsed")}
                                    </TabsTrigger>
                                    <TabsTrigger value="raw" className="flex-1">
                                        {translate("billers.endpoints.raw")}
                                    </TabsTrigger>
                                </TabsList>

                                {/* Mapped output */}
                                <TabsContent value="mapped">
                                    {result.stages?.mapped ? (
                                        <pre className="bg-muted rounded-md p-3 text-xs font-mono overflow-x-auto whitespace-pre-wrap max-h-64">
                                            {JSON.stringify(result.stages.mapped, null, 2)}
                                        </pre>
                                    ) : (
                                        <p className="text-xs text-muted-foreground py-4 text-center">
                                            {translate("billers.endpoints.noMapping")} configured for this endpoint.
                                        </p>
                                    )}
                                </TabsContent>

                                {/* Path audit — shows each mapping key with resolved/unresolved status */}
                                <TabsContent value="annotation">
                                    {result.stages?.mappingAnnotation ? (
                                        <div className="border rounded-md divide-y text-xs font-mono">
                                            {Object.entries(result.stages.mappingAnnotation as Record<string, any>).map(([key, info]) => (
                                                <div
                                                    key={key}
                                                    className={`flex items-start gap-3 px-3 py-2 ${info.resolved ? "bg-green-50 dark:bg-green-900/20" : "bg-destructive/5"}`}
                                                >
                                                    {info.resolved
                                                        ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
                                                        : <XCircle className="h-3.5 w-3.5 text-destructive mt-0.5 shrink-0" />}
                                                    <div className="flex-1 min-w-0">
                                                        <div className="flex items-center gap-2">
                                                            <span className="font-semibold">{key}</span>
                                                            <span className="text-muted-foreground">←</span>
                                                            <span className="text-muted-foreground">{info.path}</span>
                                                        </div>
                                                        {info.resolved ? (
                                                            <div className="text-green-700 dark:text-green-400 truncate">
                                                                {typeof info.value === "object"
                                                                    ? JSON.stringify(info.value)
                                                                    : String(info.value)}
                                                            </div>
                                                        ) : (
                                                            <div className="text-destructive">{translate("billers.endpoints.pathNotFound")}</div>
                                                        )}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <p className="text-xs text-muted-foreground py-4 text-center">
                                            No responseMapping configured — no path audit available.
                                        </p>
                                    )}
                                </TabsContent>

                                {/* Suggestions — auto-corrected paths */}
                                <TabsContent value="suggestions">
                                    {hasApplicableMappingSuggestions ? (
                                        <div className="space-y-4">
                                            {(result.suggestions.responseMapping ?? []).filter(isApplicableMappingSuggestion).length > 0 && (
                                                <div className="border rounded-md divide-y text-xs">
                                                    <div className="bg-muted px-3 py-2 font-medium text-muted-foreground">
                                                        Corrected response mapping paths
                                                    </div>
                                                    {(result.suggestions.responseMapping ?? [])
                                                        .filter(isApplicableMappingSuggestion)
                                                        .map((suggestion: any) => (
                                                            <label
                                                                key={suggestion.key}
                                                                className="flex items-start gap-3 px-3 py-2 cursor-pointer hover:bg-muted/50"
                                                            >
                                                                <Checkbox
                                                                    checked={selectedSuggestions.has(suggestion.key)}
                                                                    onCheckedChange={(checked) => {
                                                                        setSelectedSuggestions((prev) => {
                                                                            const next = new Set(prev);
                                                                            if (checked) next.add(suggestion.key);
                                                                            else next.delete(suggestion.key);
                                                                            return next;
                                                                        });
                                                                    }}
                                                                    className="mt-0.5"
                                                                />
                                                                <div className="flex-1 min-w-0 font-mono">
                                                                    <div className="flex items-center gap-2">
                                                                        <span className="font-semibold">{suggestion.key}</span>
                                                                        <span className="text-muted-foreground">←</span>
                                                                        <span className="text-destructive line-through">{suggestion.oldPath}</span>
                                                                        <span className="text-muted-foreground">→</span>
                                                                        <span className="text-emerald-600 dark:text-emerald-400">{suggestion.suggestedPath}</span>
                                                                    </div>
                                                                    <div className="text-muted-foreground truncate">
                                                                        sample: {typeof suggestion.suggestedValue === "object"
                                                                            ? JSON.stringify(suggestion.suggestedValue)
                                                                            : String(suggestion.suggestedValue)}
                                                                    </div>
                                                                </div>
                                                            </label>
                                                        ))}
                                                </div>
                                            )}
                                        </div>
                                    ) : (
                                        <p className="text-xs text-muted-foreground py-4 text-center">
                                            No corrections suggested for this response.
                                        </p>
                                    )}
                                </TabsContent>

                                {/* Parsed (post-XML/SOAP parsing, pre-mapping) */}
                                <TabsContent value="parsed">
                                    <p className="text-[10px] text-muted-foreground mb-1">
                                        {translate("billers.endpoints.parserLabel").replace("{type}", result.meta?.parserType)}
                                    </p>
                                    <pre className="bg-muted rounded-md p-3 text-xs font-mono overflow-x-auto whitespace-pre-wrap max-h-64">
                                        {result.stages?.parsed != null
                                            ? JSON.stringify(result.stages.parsed, null, 2)
                                            : translate("billers.endpoints.produceNoOutput")}
                                    </pre>
                                </TabsContent>

                                {/* Raw response */}
                                <TabsContent value="raw">
                                    <pre className="bg-muted rounded-md p-3 text-xs font-mono overflow-x-auto whitespace-pre-wrap max-h-64">
                                        {result.stages?.raw || translate("billers.endpoints.empty")}
                                    </pre>
                                </TabsContent>
                            </Tabs>

                            {hasApplicableMappingSuggestions && onApplySuggestions && (
                                <Button
                                    variant="outline"
                                    className="w-full"
                                    onClick={handleApplyMappingSuggestions}
                                    disabled={selectedSuggestions.size === 0}
                                >
                                    <Wand2 className="h-4 w-4 mr-2" />
                                    Apply selected suggestions to endpoint
                                </Button>
                            )}
                        </div>
                    )}
                </div>
            </DialogContent>
        </Dialog>
    );
}
