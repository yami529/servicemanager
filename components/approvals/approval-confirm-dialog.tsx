"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Clock, ShieldAlert, CheckCircle } from "lucide-react";

interface ApprovalConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  requiredLevels: number;
  expiryHours: number;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ApprovalConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  requiredLevels,
  expiryHours,
  onConfirm,
  onCancel,
}: ApprovalConfirmDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-amber-500" />
            <DialogTitle>{title}</DialogTitle>
          </div>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="rounded-lg bg-amber-50 p-4 space-y-2">
            <div className="flex items-center gap-2 text-sm text-amber-800">
              <CheckCircle className="h-4 w-4" />
              <span>
                This action requires <strong>{requiredLevels}</strong> approval level
                {requiredLevels > 1 ? "s" : ""} before it takes effect.
              </span>
            </div>
            <div className="flex items-center gap-2 text-sm text-amber-800">
              <Clock className="h-4 w-4" />
              <span>
                The approval request will expire in <strong>{expiryHours}</strong> hour
                {expiryHours > 1 ? "s" : ""} if not acted upon.
              </span>
            </div>
          </div>

          <p className="text-sm text-muted-foreground">
            Once submitted, approvers will be notified and can review the request in the
            Approvals section. You can cancel your request at any time while it is pending.
          </p>
        </div>

        <DialogFooter>
          <Button variant="outline" className="text-muted-foreground" onClick={onCancel}>
            Cancel
          </Button>
          <Button onClick={onConfirm}>
            Submit for Approval
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
