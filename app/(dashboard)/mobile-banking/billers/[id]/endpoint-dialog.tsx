"use client";

import { useEffect, useActionState, useRef, useState } from "react";
import { toast } from "sonner";
import { BillerEndpoint } from "@prisma/client";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useI18n } from "@/components/providers/i18n-provider";
import { upsertEndpoint } from "./actions";

interface EndpointDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    billerId: string;
    initialData: BillerEndpoint | null;
    mode: "create" | "edit";
    suggestedMapping?: Record<string, string>;
    suggestedSuccessCheck?: {
        successPath?: string;
        successValues?: string[];
        errorMessagePath?: string;
    };
}

export function EndpointDialog({
    open,
    onOpenChange,
    billerId,
    initialData,
    mode,
    suggestedMapping,
    suggestedSuccessCheck,
}: EndpointDialogProps) {
    const { translate } = useI18n();
    const [isActive, setIsActive] = useState(initialData?.isActive ?? true);
    const [reserveAmount, setReserveAmount] = useState(initialData?.reserveAmount ?? false);
    const [encodePath, setEncodePath] = useState(initialData?.encodePath ?? false);
    const [state, formAction, isPending] = useActionState(upsertEndpoint, {
        message: "",
        success: false,
    });
    const toastedRef = useRef<string | null>(null);

    useEffect(() => {
        if (open) {
            toastedRef.current = null;
        }
    }, [open]);

    useEffect(() => {
        setIsActive(initialData?.isActive ?? true);
        setReserveAmount(initialData?.reserveAmount ?? false);
        setEncodePath(initialData?.encodePath ?? false);
    }, [initialData]);

    useEffect(() => {
        if (!state.message) return;

        const resultKey = `${state.success}-${state.message}`;
        if (toastedRef.current === resultKey) return;
        toastedRef.current = resultKey;

        const msg = translate(state.message);
        if (state.success) {
            toast.success(msg);
            onOpenChange(false);
        } else {
            toast.error(msg);
        }
    }, [state, onOpenChange, translate]);

    // Use suggested mapping/success-check values when the test dialog sends
    // them over. A stable key derived from the suggestions forces the form to
    // re-mount so that defaultValue picks up the new defaults.
    const suggestionKey = JSON.stringify({
        mapping: suggestedMapping,
        successCheck: suggestedSuccessCheck,
    });
    const formKey = `endpoint-form-${initialData?.id ?? "new"}-${suggestionKey}`;

    const queryParamsDefault = initialData?.queryParams
        ? JSON.stringify(initialData.queryParams, null, 2)
        : "";

    // Business-level success/failure config is carried inside responseMapping
    // under reserved __success* keys (see getSuccessCheckConfig in
    // response-normalization.ts). Split them out into their own inputs and
    // keep the "Response Mapping" textarea showing only the real per-field
    // mappings, so there's one place to edit each concern instead of the
    // reserved keys appearing as confusing entries in the raw JSON editor.
    const fullResponseMapping = ((initialData as any)?.responseMapping ?? {}) as Record<string, any>;
    const { __successPath, __successValues, __errorMessagePath, ...realResponseMapping } = fullResponseMapping;

    const effectiveResponseMapping = suggestedMapping ?? realResponseMapping;
    const responseMappingDefault = Object.keys(effectiveResponseMapping).length > 0
        ? JSON.stringify(effectiveResponseMapping, null, 2)
        : "";

    const successPathDefault = suggestedSuccessCheck?.successPath
        ?? (typeof __successPath === "string" ? __successPath : "");
    const errorMessagePathDefault = suggestedSuccessCheck?.errorMessagePath
        ?? (typeof __errorMessagePath === "string" ? __errorMessagePath : "");
    const successValuesDefault = suggestedSuccessCheck?.successValues
        ? suggestedSuccessCheck.successValues.join(", ")
        : Array.isArray(__successValues)
            ? __successValues.join(", ")
            : "";

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[640px] max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="text-left">
                        {mode === "create"
                            ? translate("billers.endpoints.addEndpoint")
                            : translate("billers.endpoints.editEndpoint")}
                    </DialogTitle>
                    <DialogDescription className="text-left">
                        {mode === "create"
                            ? translate("billers.endpoints.registerNew")
                            : translate("billers.endpoints.updateConfig")}
                    </DialogDescription>
                </DialogHeader>
                <form action={formAction} key={formKey}>
                    <div className="flex flex-col gap-4 py-4">
                        <input type="hidden" name="id" value={initialData?.id ?? ""} />
                        <input type="hidden" name="billerId" value={billerId} />

                        {/* Name */}
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="ep-name" className="whitespace-nowrap">
                                {translate("billers.endpoints.name")}
                            </Label>
                            <Input
                                id="ep-name"
                                name="name"
                                defaultValue={initialData?.name ?? ""}
                                placeholder={translate("billers.endpoints.namePlaceholder")}
                                required
                            />
                        </div>

                        {/* Method + Content Type (side by side) */}
                        <div className="grid grid-cols-2 gap-4">
                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="ep-method" className="whitespace-nowrap">
                                    {translate("billers.endpoints.method")}
                                </Label>
                                <Select name="method" defaultValue={initialData?.method ?? "POST"}>
                                    <SelectTrigger id="ep-method">
                                        <SelectValue placeholder="POST" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="POST">POST</SelectItem>
                                        <SelectItem value="GET">GET</SelectItem>
                                        <SelectItem value="PUT">PUT</SelectItem>
                                        <SelectItem value="PATCH">PATCH</SelectItem>
                                        <SelectItem value="DELETE">DELETE</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="ep-contentType" className="whitespace-nowrap">
                                    {translate("billers.endpoints.contentType")}
                                </Label>
                                <Select name="contentType" defaultValue={(initialData as any)?.contentType ?? "none"}>
                                    <SelectTrigger id="ep-contentType">
                                        <SelectValue placeholder="—" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="none">— {translate("common.labels.none")} —</SelectItem>
                                        <SelectItem value="application/xml">application/xml</SelectItem>

                                        <SelectItem value="text/xml">text/xml</SelectItem>
                                        <SelectItem value="application/json">application/json</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>

                        {/* Endpoint Type */}
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="ep-endpointType" className="whitespace-nowrap">
                                Endpoint Type
                            </Label>
                            <Select name="endpointType" defaultValue={(initialData as any)?.endpointType ?? "OTHER"}>
                                <SelectTrigger id="ep-endpointType">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="LOOKUP">Lookup</SelectItem>
                                    <SelectItem value="PAYMENT">Payment</SelectItem>
                                    <SelectItem value="VALIDATION">Validation</SelectItem>
                                    <SelectItem value="STATEMENT">Statement</SelectItem>
                                    <SelectItem value="OTHER">Other</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        {/* Path */}
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="ep-path" className="whitespace-nowrap">
                                {translate("billers.endpoints.path")}
                            </Label>
                            <Input
                                id="ep-path"
                                name="path"
                                defaultValue={initialData?.path ?? ""}
                                placeholder={translate("billers.endpoints.pathPlaceholder")}
                                required
                                className="font-mono text-sm"
                            />
                        </div>

                        {/* Response Parser */}
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="ep-parser" className="whitespace-nowrap">
                                {translate("billers.endpoints.responseParserType")}
                            </Label>
                            <Select name="responseParserType" defaultValue={(initialData as any)?.responseParserType ?? "JSON"}>
                                <SelectTrigger id="ep-parser">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="JSON">{translate("billers.endpoints.parserTypes.JSON")}</SelectItem>
                                    <SelectItem value="XML_GENERIC">{translate("billers.endpoints.parserTypes.XML_GENERIC")}</SelectItem>
                                    <SelectItem value="XML_AIRTEL">{translate("billers.endpoints.parserTypes.XML_AIRTEL")}</SelectItem>
                                    <SelectItem value="SOAP_TNM">{translate("billers.endpoints.parserTypes.SOAP_TNM")}</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        {/* Description */}
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="ep-description" className="whitespace-nowrap">
                                {translate("billers.endpoints.fieldDescription")}
                            </Label>
                            <Textarea
                                id="ep-description"
                                name="description"
                                defaultValue={initialData?.description ?? ""}
                                placeholder={translate("billers.endpoints.descriptionPlaceholder")}
                                rows={2}
                                className="resize-none"
                            />
                        </div>

                        {/* Query Params */}
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="ep-queryParams" className="whitespace-nowrap">
                                {translate("billers.endpoints.queryParams")}
                            </Label>
                            <Textarea
                                id="ep-queryParams"
                                name="queryParams"
                                defaultValue={queryParamsDefault}
                                placeholder={translate("billers.endpoints.queryParamsPlaceholder")}
                                rows={3}
                                className="font-mono text-xs resize-y"
                            />
                        </div>

                        {/* Body Template */}
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="ep-bodyTemplate" className="whitespace-nowrap">
                                {translate("billers.endpoints.bodyTemplate")}
                            </Label>
                            <Textarea
                                id="ep-bodyTemplate"
                                name="bodyTemplate"
                                defaultValue={(initialData as any)?.bodyTemplate ?? ""}
                                placeholder={translate("billers.endpoints.bodyTemplatePlaceholder")}
                                rows={10}
                                className="font-mono text-xs resize-y"
                            />
                        </div>

                        {/* Response Mapping */}
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="ep-responseMapping" className="whitespace-nowrap">
                                {translate("billers.endpoints.responseMapping")}
                            </Label>
                            <Textarea
                                id="ep-responseMapping"
                                name="responseMapping"
                                defaultValue={responseMappingDefault}
                                placeholder={translate("billers.endpoints.responseMappingPlaceholder")}
                                rows={6}
                                className="font-mono text-xs resize-y"
                            />
                            <p className="text-xs text-muted-foreground leading-relaxed">
                                {translate("billers.endpoints.dotPathsNote")}<br />
                                <span className="font-mono">XML_GENERIC</span> → <code className="bg-muted px-1 rounded">response.account.name</code>, <code className="bg-muted px-1 rounded">response.account.attribute_3</code><br />
                                <span className="font-mono">XML_AIRTEL</span> → <code className="bg-muted px-1 rounded">COMMAND.TXNSTATUS</code>, <code className="bg-muted px-1 rounded">COMMAND.MESSAGE</code><br />
                                <span className="font-mono">SOAP_TNM</span> → <code className="bg-muted px-1 rounded">Envelope.Body.rechargeResponse.RechargeResponse.ResponseMsg</code><br />
                                <span className="font-mono">JSON</span> → top-level or nested keys as returned by the API<br />
                                {translate("billers.endpoints.keysBecomePrefix")} <code className="bg-muted px-1 rounded">step_N_result.fieldName</code> {translate("billers.endpoints.keysBecomeSuffix")}
                                {translate("billers.endpoints.leaveEmptyLegacy")}
                            </p>
                        </div>

                        {/* Business-level success/failure check */}
                        <div className="flex flex-col gap-1.5 rounded-md border p-3">
                            <Label className="text-xs font-semibold uppercase text-muted-foreground">
                                {translate("billers.endpoints.successCheck")}
                            </Label>
                            <p className="text-xs text-muted-foreground leading-relaxed">
                                {translate("billers.endpoints.successCheckNote")}
                            </p>
                            <div className="grid grid-cols-2 gap-4 mt-1">
                                <div className="flex flex-col gap-1.5">
                                    <Label htmlFor="ep-successPath" className="whitespace-nowrap text-xs">
                                        {translate("billers.endpoints.successPath")}
                                    </Label>
                                    <Input
                                        id="ep-successPath"
                                        name="successPath"
                                        defaultValue={successPathDefault}
                                        placeholder="response.status"
                                        className="font-mono text-xs"
                                    />
                                </div>
                                <div className="flex flex-col gap-1.5">
                                    <Label htmlFor="ep-errorMessagePath" className="whitespace-nowrap text-xs">
                                        {translate("billers.endpoints.errorMessagePath")}
                                    </Label>
                                    <Input
                                        id="ep-errorMessagePath"
                                        name="errorMessagePath"
                                        defaultValue={errorMessagePathDefault}
                                        placeholder="response.message"
                                        className="font-mono text-xs"
                                    />
                                </div>
                            </div>
                            <div className="flex flex-col gap-1.5 mt-1">
                                <Label htmlFor="ep-successValues" className="whitespace-nowrap text-xs">
                                    {translate("billers.endpoints.successValues")}
                                </Label>
                                <Input
                                    id="ep-successValues"
                                    name="successValues"
                                    defaultValue={successValuesDefault}
                                    placeholder="success, 200, SUCCESS"
                                    className="font-mono text-xs"
                                />
                            </div>
                        </div>

                        {/* Injected placeholders help text */}
                        {((initialData as any)?.endpointType === 'PAYMENT' || reserveAmount) && (
                            <div className="flex flex-col gap-1.5 rounded-md border p-3 bg-blue-50/50 dark:bg-blue-900/10 border-blue-200 dark:border-blue-800">
                                <Label className="text-xs font-semibold uppercase text-blue-700 dark:text-blue-400">
                                    Workflow-Injected Placeholders
                                </Label>
                                <p className="text-xs text-blue-700 dark:text-blue-400 leading-relaxed">
                                    When this endpoint is executed from a workflow step, the executor injects these placeholders automatically. You can reference them in path, body template, and query params.
                                </p>
                                <ul className="text-xs text-blue-700 dark:text-blue-400 list-disc list-inside space-y-0.5">
                                    <li><code className="font-mono">{`{externalTxnId}`}</code> — the reservation/reference transaction ID generated when funds are held.</li>
                                    <li><code className="font-mono">{`{debitAccount}`}</code> — when Reserve Funds is enabled, this is the biller suspense account; otherwise it is the customer's source account.</li>
                                    <li><code className="font-mono">{`{debitAccountType}`}</code> — <code className="font-mono">SUSPENSE</code> when reserved, or the configured account type.</li>
                                    <li><code className="font-mono">{`{amount}`}</code>, <code className="font-mono">{`{currency}`}</code>, <code className="font-mono">{`{accountNumber}`}</code> — mapped from the workflow step parameter mapping.</li>
                                </ul>
                            </div>
                        )}

                        {/* Toggles */}
                        <div className="flex flex-col gap-4 pt-2">
                            <div className="flex items-center gap-3">
                                <Switch
                                    id="ep-reserveAmount"
                                    checked={reserveAmount}
                                    onCheckedChange={setReserveAmount}
                                />
                                <input type="hidden" name="reserveAmount" value={String(reserveAmount)} />
                                <Label htmlFor="ep-reserveAmount" className="whitespace-nowrap cursor-pointer">
                                    Reserve Funds Before Execution
                                </Label>
                            </div>

                            <div className="flex items-center gap-3">
                                <Switch
                                    id="ep-isActive"
                                    checked={isActive}
                                    onCheckedChange={setIsActive}
                                />
                                <input type="hidden" name="isActive" value={String(isActive)} />
                                <Label htmlFor="ep-isActive" className="whitespace-nowrap cursor-pointer">
                                    {translate("billers.endpoints.isActive")}
                                </Label>
                            </div>

                            <div className="flex items-center gap-3">
                                <Switch
                                    id="ep-encodePath"
                                    checked={encodePath}
                                    onCheckedChange={setEncodePath}
                                />
                                <input type="hidden" name="encodePath" value={String(encodePath)} />
                                <Label htmlFor="ep-encodePath" className="whitespace-nowrap cursor-pointer">
                                    Encode path after placeholder replacement
                                </Label>
                            </div>
                        </div>
                    </div>

                    <DialogFooter className="gap-2">
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)} className="whitespace-nowrap">
                            {translate("common.actions.cancel")}
                        </Button>
                        <Button type="submit" disabled={isPending} className="whitespace-nowrap">
                            {isPending
                                ? translate("common.state.saving")
                                : mode === "create"
                                    ? translate("billers.endpoints.addEndpoint")
                                    : translate("common.actions.save")}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
