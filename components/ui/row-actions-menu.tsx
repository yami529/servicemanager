"use client";

import React from "react";
import { MoreHorizontal } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import {
  FdhActionButton,
  type FdhActionButtonVariant,
} from "@/components/ui/fdh-action-button";
import { cn } from "@/lib/utils";

export type RowAction = {
  label: string;
  /** Auto-inferred from label when omitted. */
  variant?: FdhActionButtonVariant;
  icon?: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  hidden?: boolean;
};

type RowActionsMenuProps = {
  actions: RowAction[];
  /** Max inline buttons before overflow into More. Default 3. */
  maxVisible?: number;
};

const LABEL_VARIANT_MAP: Record<string, FdhActionButtonVariant> = {
  view: "view",
  details: "view",
  edit: "edit",
  update: "edit",
  delete: "delete",
  remove: "delete",
  approve: "approve",
  verify: "approve",
  enable: "approve",
  reject: "reject",
  cancel: "reject",
  revoke: "reject",
  block: "reject",
  deny: "reject",
  freeze: "warning",
  warn: "warning",
  flag: "warning",
  hold: "warning",
  unfreeze: "success",
  release: "success",
  resend: "success",
  unlock: "success",
};

function inferVariant(action: RowAction): FdhActionButtonVariant {
  if (action.variant) return action.variant;
  return LABEL_VARIANT_MAP[action.label.toLowerCase()] ?? "default";
}

/** Text + hover-bg color for a given variant, used inside the More dropdown. */
function dropdownItemClass(variant: FdhActionButtonVariant): string {
  switch (variant) {
    case "delete":
    case "reject":
      return "text-destructive focus:bg-destructive/10 focus:text-destructive";
    case "warning":
      return "text-fdh-orange focus:bg-fdh-orange/10 focus:text-fdh-orange";
    case "success":
      return "text-emerald-600 focus:bg-emerald-600/10 focus:text-emerald-600";
    default:
      return "text-primary focus:bg-primary/10 focus:text-primary";
  }
}

export function RowActionsMenu({ actions, maxVisible = 3 }: RowActionsMenuProps) {
  const visible = actions.filter((a) => !a.hidden);
  if (visible.length === 0) return null;

  const inlineCount = visible.length <= maxVisible ? visible.length : maxVisible - 1;
  const inlineActions = visible.slice(0, inlineCount);
  const overflowActions = visible.slice(inlineCount);

  return (
    <div className="flex items-center gap-1.5">
      {inlineActions.map((action, i) => {
        const variant = inferVariant(action);
        return (
          <FdhActionButton
            key={i}
            variant={variant}
            size="sm"
            icon={action.icon}
            onClick={action.onClick}
            disabled={action.disabled}
          >
            {action.label}
          </FdhActionButton>
        );
      })}

      {overflowActions.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="h-8 gap-1 px-2">
              <MoreHorizontal className="size-4" />
              <span>More</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {overflowActions.map((action, i) => {
              const variant = inferVariant(action);
              return (
                <DropdownMenuItem
                  key={i}
                  onClick={action.onClick}
                  disabled={action.disabled}
                  className={cn("flex items-center gap-2", dropdownItemClass(variant))}
                >
                  {action.icon}
                  {action.label}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}
