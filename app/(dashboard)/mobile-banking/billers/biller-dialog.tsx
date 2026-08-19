"use client";

import { useEffect, useActionState, useRef } from "react";
import { toast } from "sonner";
import { Biller } from "@prisma/client";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/components/providers/i18n-provider";
import { upsertBiller } from "./actions";
import { useRouter } from "next/navigation";
import { useRegionCurrency } from "@/hooks/use-region-currency";

interface BillerDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    initialData: Biller | null;
    mode: "create" | "edit";
}

export function BillerDialog({ open, onOpenChange, initialData, mode }: BillerDialogProps) {
    const { translate } = useI18n();
    const router = useRouter();
    const regionCurrency = useRegionCurrency();
    const [state, formAction, isPending] = useActionState(upsertBiller, {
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
        if (!state.message) return;

        const resultKey = `${state.success}-${state.message}-${state.approvalRequired ?? ""}`;
        if (toastedRef.current === resultKey) return;
        toastedRef.current = resultKey;

        let msg = translate(state.message);
        if ((state as any).params) {
            Object.entries((state as any).params).forEach(([key, val]) => {
                msg = msg.replace(`{${key}}`, String(val));
            });
        }

        if (state.approvalRequired) {
            toast.success(msg || translate("billers.messages.submittedForApproval"));
            onOpenChange(false);
            router.push("/administration/approvals");
        } else if (state.success) {
            toast.success(msg);
            onOpenChange(false);
        } else {
            toast.error(msg);
        }
    }, [state, onOpenChange, router, translate]);

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[500px]">
                <DialogHeader>
                    <DialogTitle className="text-left">
                        {mode === "create" ? translate("billers.addBiller") : translate("billers.editBiller")}
                    </DialogTitle>
                    <DialogDescription className="text-left">
                        {mode === "create" ? translate("billers.registerNewBiller") : translate("billers.updateBillerConfig")}
                    </DialogDescription>
                </DialogHeader>
                <form action={formAction}>
                    <div className="flex flex-col gap-4 py-4 max-h-[65vh] overflow-y-auto px-1">
                        <input type="hidden" name="id" value={initialData?.id ?? ""} />

                        <div className="grid grid-cols-2 gap-3">
                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="name" className="whitespace-nowrap">
                                    {translate("common.table.columns.name")}
                                </Label>
                                <Input
                                    id="name"
                                    name="name"
                                    defaultValue={initialData?.name ?? ""}
                                    placeholder="e.g. ESCOM"
                                    required
                                />
                            </div>

                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="slug" className="whitespace-nowrap">
                                    {translate("billers.slug")}
                                </Label>
                                <Input
                                    id="slug"
                                    name="slug"
                                    defaultValue={initialData?.slug ?? ""}
                                    placeholder="e.g. escom"
                                    required
                                />
                            </div>
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="displayName" className="whitespace-nowrap">
                                Display Name
                            </Label>
                            <Input
                                id="displayName"
                                name="displayName"
                                defaultValue={initialData?.displayName ?? ""}
                                placeholder="Public name shown to users"
                            />
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="suspenseAccount" className="whitespace-nowrap">
                                {translate("billers.suspenseAccount")}
                            </Label>
                            <Input
                                id="suspenseAccount"
                                name="suspenseAccount"
                                defaultValue={initialData?.suspenseAccount ?? ""}
                                placeholder="T24 suspense account number"
                                required
                            />
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="reserveTransactionType" className="whitespace-nowrap text-xs">
                                    Reserve TX Type
                                </Label>
                                <Input
                                    id="reserveTransactionType"
                                    name="reserveTransactionType"
                                    defaultValue={initialData?.reserveTransactionType ?? "AC40"}
                                    placeholder="e.g. AC, ACN2"
                                />
                            </div>
                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="reserveCommissionType" className="whitespace-nowrap text-xs">
                                    Reserve Commission Type
                                </Label>
                                <Input
                                    id="reserveCommissionType"
                                    name="reserveCommissionType"
                                    defaultValue={initialData?.reserveCommissionType ?? "EDTFTFDH"}
                                    placeholder="e.g. AC, NCHECOMM"
                                />
                            </div>
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="baseUrl" className="whitespace-nowrap">
                                {translate("billers.baseUrl")}
                            </Label>
                            <Input
                                id="baseUrl"
                                name="baseUrl"
                                defaultValue={initialData?.baseUrl ?? ""}
                                placeholder="https://api.biller.example.com"
                                required
                            />
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="currency" className="whitespace-nowrap">
                                    {translate("common.table.columns.currency")}
                                </Label>
                                <Select name="currency" defaultValue={initialData?.currency ?? regionCurrency ?? ""}>
                                    <SelectTrigger id="currency">
                                        <SelectValue placeholder={regionCurrency ?? "Currency"} />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="MWK">MWK — {translate("common.currencies.MWK")}</SelectItem>
                                        <SelectItem value="USD">USD — {translate("common.currencies.USD")}</SelectItem>
                                        <SelectItem value="ZAR">ZAR — {translate("common.currencies.ZAR")}</SelectItem>
                                        <SelectItem value="GBP">GBP — {translate("common.currencies.GBP")}</SelectItem>
                                        <SelectItem value="EUR">EUR — {translate("common.currencies.EUR")}</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="username" className="whitespace-nowrap">
                                    {translate("common.table.columns.username")}
                                </Label>
                                <Input
                                    id="username"
                                    name="username"
                                    defaultValue={initialData?.username ?? ""}
                                    placeholder="ESB username"
                                    autoComplete="off"
                                />
                            </div>
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="reserveCommissionCode" className="whitespace-nowrap text-xs">
                                Reserve Commission Code
                            </Label>
                            <Input
                                id="reserveCommissionCode"
                                name="reserveCommissionCode"
                                defaultValue={initialData?.reserveCommissionCode ?? "DEBIT PLUS CHARGES"}
                                placeholder="DEBIT PLUS CHARGES or CREDIT LESS CHARGES"
                            />
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="password" className="whitespace-nowrap">
                                {translate("billers.password")}
                            </Label>
                            <Input
                                id="password"
                                name="password"
                                type="password"
                                defaultValue={initialData?.password ?? ""}
                                placeholder="ESB password"
                                autoComplete="new-password"
                            />
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="internalKey" className="whitespace-nowrap">
                                Internal Key
                            </Label>
                            <Input
                                id="internalKey"
                                name="internalKey"
                                type="password"
                                defaultValue={((initialData?.config as any)?.internalKey as string) ?? ""}
                                placeholder="JWT token for Internal-Key auth strategy"
                                autoComplete="new-password"
                            />
                            <p className="text-xs text-muted-foreground">
                                Used when an endpoint auth strategy is set to INTERNAL_KEY.
                            </p>
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="description" className="whitespace-nowrap">
                                {translate("common.table.columns.description")}
                            </Label>
                            <Textarea
                                id="description"
                                name="description"
                                defaultValue={initialData?.description ?? ""}
                                placeholder="Administrative notes..."
                                rows={3}
                            />
                        </div>
                    </div>
                    <DialogFooter className="gap-2 pt-2 border-t mt-4">
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)} className="whitespace-nowrap">
                            {translate("common.actions.cancel")}
                        </Button>
                        <Button type="submit" disabled={isPending} className="whitespace-nowrap">
                            {isPending
                                ? translate("common.state.saving")
                                : mode === "create"
                                    ? translate("billers.addBiller")
                                    : translate("common.actions.save")}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
