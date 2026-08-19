"use client";

import { useEffect, useState, useActionState, useRef } from "react";
import { toast } from "sonner";
import type { Provider, Biller, BillerEndpoint } from "@prisma/client";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FdhActionButton } from "@/components/ui/fdh-action-button";
import { COMMON_TABLE_HEADERS } from "@/components/data-table";
import { upsertProvider } from "./actions";

interface ProviderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "create" | "edit";
  initialData: Provider | null;
  region: string;
  billers: BillerWithEndpoints[];
}

type BillerWithEndpoints = Biller & { endpoints: BillerEndpoint[] };

export function ProviderDialog({ open, onOpenChange, mode, initialData, region, billers }: ProviderDialogProps) {
  const [state, formAction, isPending] = useActionState(upsertProvider, { message: "", success: false });
  const toastedRef = useRef<string | null>(null);
  const [hasAirtimeApi, setHasAirtimeApi] = useState(initialData?.hasAirtimeApi ?? false);
  const [selectedBillerId, setSelectedBillerId] = useState(initialData?.billerId ?? "");
  const [selectedEndpointId, setSelectedEndpointId] = useState(initialData?.postEndpointId ?? "");

  useEffect(() => {
    if (open) {
      toastedRef.current = null;
    }
  }, [open]);

  useEffect(() => {
    if (!state.message) return;

    const resultKey = `${state.success}-${state.message}`;
    if (toastedRef.current === resultKey) return;
    toastedRef.current = resultKey;

    if (state.success) {
      toast.success(state.message);
      onOpenChange(false);
    } else {
      toast.error(state.message);
    }
  }, [state, onOpenChange]);

  useEffect(() => {
    if (initialData) {
      setHasAirtimeApi(initialData.hasAirtimeApi);
      setSelectedBillerId(initialData.billerId ?? "");
      setSelectedEndpointId(initialData.postEndpointId ?? "");
    } else {
      setHasAirtimeApi(false);
      setSelectedBillerId("");
      setSelectedEndpointId("");
    }
  }, [initialData]);

  // Reset endpoint if the selected biller no longer contains it
  useEffect(() => {
    const biller = billers.find((b) => b.id === selectedBillerId);
    const endpointExists = biller?.endpoints.some((e) => e.id === selectedEndpointId);
    if (!endpointExists) {
      setSelectedEndpointId("");
    }
  }, [selectedBillerId, billers, selectedEndpointId]);

  const selectedBiller = billers.find((b) => b.id === selectedBillerId);
  const availableEndpoints = selectedBiller?.endpoints ?? [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>{mode === "create" ? "Add Provider" : "Edit Provider"}</DialogTitle>
          <DialogDescription>
            {mode === "create" ? "Register a new mobile network operator." : "Update provider details."}
          </DialogDescription>
        </DialogHeader>
        <form action={formAction}>
          <div className="grid gap-4 py-4">
            <input type="hidden" name="id" value={initialData?.id ?? ""} />
            <input type="hidden" name="hasAirtimeApi" value={String(hasAirtimeApi)} />
            <input type="hidden" name="billerId" value={selectedBillerId} />
            <input type="hidden" name="postEndpointId" value={selectedEndpointId} />

            <div className="grid grid-cols-4 items-center gap-4">
              <Label htmlFor="region" className="text-right">Region</Label>
              <div className="col-span-3">
                <Badge variant="outline" className="capitalize">{region}</Badge>
                <p className="text-xs text-muted-foreground mt-1">
                  The active system region. Change it in System Settings if needed.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-4 items-center gap-4">
              <Label htmlFor="mno" className="text-right">MNO Code</Label>
              <Input
                id="mno"
                name="mno"
                defaultValue={initialData?.mno}
                placeholder="e.g. vodacom, airtel"
                className="col-span-3"
                required
              />
            </div>

            <div className="grid grid-cols-4 items-center gap-4">
              <Label htmlFor="displayName" className="text-right">{COMMON_TABLE_HEADERS.name}</Label>
              <Input
                id="displayName"
                name="displayName"
                defaultValue={initialData?.displayName}
                placeholder="e.g. Vodacom Mozambique"
                className="col-span-3"
                required
              />
            </div>

            <div className="grid grid-cols-4 items-center gap-4">
              <Label className="text-right">Airtime API</Label>
              <div className="col-span-3 flex items-center gap-2">
                <Switch
                  id="hasAirtimeApi"
                  checked={hasAirtimeApi}
                  onCheckedChange={setHasAirtimeApi}
                />
                <Label htmlFor="hasAirtimeApi" className="font-normal text-muted-foreground">
                  Has airtime top-up API
                </Label>
              </div>
            </div>

            {hasAirtimeApi && (
              <>
                <div className="grid grid-cols-4 items-center gap-4">
                  <Label htmlFor="billerId" className="text-right">Biller</Label>
                  <div className="col-span-3">
                    <Select value={selectedBillerId} onValueChange={setSelectedBillerId}>
                      <SelectTrigger id="billerId">
                        <SelectValue placeholder="Select a biller" />
                      </SelectTrigger>
                      <SelectContent>
                        {billers.length === 0 && (
                          <SelectItem value="__none__" disabled>No billers available</SelectItem>
                        )}
                        {billers.map((biller) => (
                          <SelectItem key={biller.id} value={biller.id}>
                            {biller.displayName || biller.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground mt-1">
                      The biller that handles airtime top-ups for this provider.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-4 items-center gap-4">
                  <Label htmlFor="postEndpointId" className="text-right">Payment Endpoint</Label>
                  <div className="col-span-3">
                    <Select
                      value={selectedEndpointId}
                      onValueChange={setSelectedEndpointId}
                      disabled={!selectedBillerId || availableEndpoints.length === 0}
                    >
                      <SelectTrigger id="postEndpointId">
                        <SelectValue
                          placeholder={
                            !selectedBillerId
                              ? "Select a biller first"
                              : availableEndpoints.length === 0
                                ? "No payment endpoints"
                                : "Select payment endpoint"
                          }
                        />
                      </SelectTrigger>
                      <SelectContent>
                        {availableEndpoints.map((endpoint) => (
                          <SelectItem key={endpoint.id} value={endpoint.id}>
                            {endpoint.name} ({endpoint.method} {endpoint.path})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground mt-1">
                      The active PAYMENT endpoint used to execute the top-up.
                    </p>
                  </div>
                </div>
              </>
            )}
          </div>
          <DialogFooter>
            <FdhActionButton variant="cancel" type="button" onClick={() => onOpenChange(false)}>
              {COMMON_TABLE_HEADERS.cancel}
            </FdhActionButton>
            <FdhActionButton
              variant="submit"
              type="submit"
              disabled={isPending || (hasAirtimeApi && (!selectedBillerId || !selectedEndpointId))}
            >
              {isPending ? "Saving..." : mode === "create" ? COMMON_TABLE_HEADERS.create : COMMON_TABLE_HEADERS.update}
            </FdhActionButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
