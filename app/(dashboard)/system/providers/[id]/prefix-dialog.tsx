"use client";

import { useEffect, useActionState, useRef } from "react";
import { toast } from "sonner";
import type { ProviderPrefix } from "@prisma/client";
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
import { FdhActionButton } from "@/components/ui/fdh-action-button";
import { COMMON_TABLE_HEADERS } from "@/components/data-table";
import { upsertPrefix } from "../actions";

interface PrefixDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "create" | "edit";
  providerId: string;
  initialData: ProviderPrefix | null;
}

export function PrefixDialog({ open, onOpenChange, mode, providerId, initialData }: PrefixDialogProps) {
  const [state, formAction, isPending] = useActionState(upsertPrefix, { message: "", success: false });
  const toastedRef = useRef<string | null>(null);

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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle>{mode === "create" ? "Add Prefix" : "Edit Prefix"}</DialogTitle>
          <DialogDescription>
            {mode === "create"
              ? "Add a number prefix for this provider."
              : "Update prefix details."}
          </DialogDescription>
        </DialogHeader>
        <form action={formAction}>
          <div className="grid gap-4 py-4">
            <input type="hidden" name="id" value={initialData?.id ?? ""} />
            <input type="hidden" name="providerId" value={providerId} />

            <div className="grid grid-cols-4 items-center gap-4">
              <Label htmlFor="prefix" className="text-right">Prefix</Label>
              <Input
                id="prefix"
                name="prefix"
                defaultValue={initialData?.prefix}
                placeholder="e.g. 84"
                className="col-span-3"
                required
              />
            </div>

            <div className="grid grid-cols-4 items-center gap-4">
              <Label htmlFor="minLength" className="text-right">Min Digits</Label>
              <Input
                id="minLength"
                name="minLength"
                type="number"
                defaultValue={initialData?.minLength ?? ""}
                placeholder="e.g. 9 (optional)"
                className="col-span-3"
              />
            </div>

            <div className="grid grid-cols-4 items-center gap-4">
              <Label htmlFor="maxLength" className="text-right">Max Digits</Label>
              <Input
                id="maxLength"
                name="maxLength"
                type="number"
                defaultValue={initialData?.maxLength ?? ""}
                placeholder="e.g. 9 (optional)"
                className="col-span-3"
              />
            </div>
          </div>
          <DialogFooter>
            <FdhActionButton variant="cancel" type="button" onClick={() => onOpenChange(false)}>
              {COMMON_TABLE_HEADERS.cancel}
            </FdhActionButton>
            <FdhActionButton variant="submit" type="submit" disabled={isPending}>
              {isPending ? "Saving..." : mode === "create" ? COMMON_TABLE_HEADERS.create : COMMON_TABLE_HEADERS.update}
            </FdhActionButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
