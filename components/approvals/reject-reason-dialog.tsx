"use client";

import { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/components/providers/i18n-provider";

interface RejectReasonDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onReject: (reason: string) => void;
  disabled?: boolean;
}

export function RejectReasonDialog({
  open,
  onOpenChange,
  onReject,
  disabled,
}: RejectReasonDialogProps) {
  const { translate } = useI18n();
  const [reason, setReason] = useState("");

  // Reset reason when dialog opens
  useEffect(() => {
    if (open) setReason("");
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{translate("approvals.dialogs.reject.title")}</DialogTitle>
          <DialogDescription>
            {translate("approvals.dialogs.reject.description")}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <textarea
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            placeholder={translate("approvals.dialogs.reject.reasonPlaceholder")}
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
        <DialogFooter>
          <Button variant="outline" className="text-muted-foreground" onClick={() => onOpenChange(false)}>
            {translate("common.actions.cancel")}
          </Button>
          <Button
            variant="destructive"
            onClick={() => onReject(reason)}
            disabled={!reason.trim() || disabled}
          >
            {translate("common.actions.reject")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
