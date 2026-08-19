"use client";

import { useEffect, useActionState, useRef } from "react";
import { toast } from "sonner";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { FdhActionButton } from "@/components/ui/fdh-action-button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useI18n } from "@/components/providers/i18n-provider";
import { upsertExchangeRate } from "./actions";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";

interface ExchangeRateDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    initialData: any | null;
    mode: "create" | "edit";
}

export function ExchangeRateDialog({
    open,
    onOpenChange,
    initialData,
    mode,
}: ExchangeRateDialogProps) {
    const { translate } = useI18n();
    const router = useRouter();
    const [state, formAction, isPending] = useActionState(upsertExchangeRate, {
        message: "",
        success: false,
        approvalRequired: false,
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

        if (state.approvalRequired) {
            toast.success(state.message || "Submitted for approval");
            onOpenChange(false);
            router.push("/administration/approvals");
        } else if (state.success) {
            toast.success(state.message);
            onOpenChange(false);
        } else {
            toast.error(state.message);
        }
    }, [state, onOpenChange, router]);

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[500px]">
                <DialogHeader>
                    <DialogTitle>
                        {mode === "create" ? translate("exchangeRates.dialog.createTitle") : translate("exchangeRates.dialog.editTitle")}
                    </DialogTitle>
                    <DialogDescription>
                        {translate("exchangeRates.dialog.description")}
                    </DialogDescription>
                </DialogHeader>
                <form action={formAction} className="space-y-6 py-4">
                    <input type="hidden" name="id" value={initialData?.id || ""} />

                    <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                            <Label htmlFor="currency">{translate("common.table.columns.code")}</Label>
                            <Input
                                id="currency"
                                name="currency"
                                defaultValue={initialData?.currency}
                                placeholder="e.g. USD"
                                required
                                disabled={mode === "edit"}
                            />
                            {mode === "edit" && <input type="hidden" name="currency" value={initialData?.currency} />}
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="name">{translate("common.table.columns.name")}</Label>
                            <Input
                                id="name"
                                name="name"
                                defaultValue={initialData?.name}
                                placeholder="e.g. US Dollar"
                                required
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-6 p-4 rounded-xl bg-muted/50 border border-border">
                        <div className="space-y-4">
                            <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Standard</h4>
                            <div className="space-y-2">
                                <Label htmlFor="buying" className="text-xs">{translate("common.table.columns.buying")}</Label>
                                <Input
                                    id="buying"
                                    name="buying"
                                    type="number"
                                    step="0.000001"
                                    defaultValue={initialData?.buying?.toString()}
                                    required
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="selling" className="text-xs">{translate("common.table.columns.selling")}</Label>
                                <Input
                                    id="selling"
                                    name="selling"
                                    type="number"
                                    step="0.000001"
                                    defaultValue={initialData?.selling?.toString()}
                                    required
                                />
                            </div>
                        </div>

                        <div className="space-y-4 border-l pl-6">
                            <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Small Notes</h4>
                            <div className="space-y-2">
                                <Label htmlFor="smallNoteBuying" className="text-xs">{translate("common.table.columns.buying")}</Label>
                                <Input
                                    id="smallNoteBuying"
                                    name="smallNoteBuying"
                                    type="number"
                                    step="0.000001"
                                    defaultValue={initialData?.smallNoteBuying?.toString() || "0"}
                                    required
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="smallNoteSelling" className="text-xs">{translate("common.table.columns.selling")}</Label>
                                <Input
                                    id="smallNoteSelling"
                                    name="smallNoteSelling"
                                    type="number"
                                    step="0.000001"
                                    defaultValue={initialData?.smallNoteSelling?.toString() || "0"}
                                    required
                                />
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center space-x-2 px-1">
                        <Switch
                            id="isActive"
                            name="isActive"
                            defaultChecked={initialData?.isActive ?? true}
                        />
                        <Label htmlFor="isActive">{translate("common.table.columns.active")}</Label>
                    </div>

                    <DialogFooter>
                        <FdhActionButton
                            variant="cancel"
                            type="button"
                            onClick={() => onOpenChange(false)}
                        >
                            {translate("common.actions.cancel")}
                        </FdhActionButton>
                        <FdhActionButton
                            variant="submit"
                            type="submit"
                            disabled={isPending}
                        >
                            {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : (mode === "create" ? translate("common.actions.create") : translate("common.actions.update"))}
                        </FdhActionButton>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

