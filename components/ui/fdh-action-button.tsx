import * as React from "react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import {
  Eye,
  Pencil,
  Trash2,
  Plus,
  Check,
  X,
} from "lucide-react"

export type FdhActionButtonVariant =
  | "view"
  | "edit"
  | "delete"
  | "create"
  | "approve"
  | "reject"
  | "warning"
  | "success"
  | "submit"
  | "cancel"
  | "back"
  | "default"

type IconComponent = React.ComponentType<{ className?: string }>

const VARIANT_ICON_MAP: Record<FdhActionButtonVariant, IconComponent | undefined> = {
  view: Eye,
  edit: Pencil,
  delete: Trash2,
  create: Plus,
  approve: Check,
  reject: X,
  warning: undefined,
  success: undefined,
  submit: undefined,
  cancel: undefined,
  back: undefined,
  default: undefined,
}

const VARIANT_STYLE_MAP: Record<FdhActionButtonVariant, string> = {
  view:    "border-primary text-primary hover:bg-primary hover:text-white dark:border-primary dark:text-primary dark:hover:bg-primary dark:hover:text-white",
  edit:    "border-primary text-primary hover:bg-primary hover:text-white dark:border-primary dark:text-primary dark:hover:bg-primary dark:hover:text-white",
  approve: "border-primary text-primary hover:bg-primary hover:text-white dark:border-primary dark:text-primary dark:hover:bg-primary dark:hover:text-white",
  default: "border-primary text-primary hover:bg-primary hover:text-white dark:border-primary dark:text-primary dark:hover:bg-primary dark:hover:text-white",
  delete:  "border-red-600 text-red-600 hover:bg-red-600 hover:text-white dark:border-red-400 dark:text-red-400 dark:hover:bg-red-500 dark:hover:text-white",
  reject:  "border-red-600 text-red-600 hover:bg-red-600 hover:text-white dark:border-red-400 dark:text-red-400 dark:hover:bg-red-500 dark:hover:text-white",
  warning: "border-fdh-orange text-fdh-orange hover:bg-fdh-orange hover:text-white dark:border-fdh-orange dark:text-fdh-orange dark:hover:bg-fdh-orange dark:hover:text-white",
  success: "border-emerald-600 text-emerald-600 hover:bg-emerald-600 hover:text-white dark:border-emerald-400 dark:text-emerald-400 dark:hover:bg-emerald-500 dark:hover:text-white",
  submit:  "bg-fdh-orange hover:bg-fdh-orange/90 text-white",
  cancel:  "border-slate-400 text-slate-600 hover:bg-slate-600 hover:text-white dark:border-slate-500 dark:text-slate-400 dark:hover:bg-slate-600 dark:hover:text-white",
  back:    "border-slate-400 text-slate-600 hover:bg-slate-600 hover:text-white dark:border-slate-500 dark:text-slate-400 dark:hover:bg-slate-600 dark:hover:text-white",
  create:  "bg-primary text-primary-foreground hover:bg-primary/90",
}

const VARIANT_BUTTON_VARIANT_MAP: Record<
  FdhActionButtonVariant,
  React.ComponentProps<typeof Button>["variant"]
> = {
  view: "outline",
  edit: "outline",
  delete: "outline",
  reject: "outline",
  approve: "outline",
  create: "default",
  warning: "outline",
  success: "outline",
  submit: "default",
  cancel: "outline",
  back: "outline",
  default: "outline",
}

export interface FdhActionButtonProps
  extends Omit<React.ComponentProps<typeof Button>, "variant"> {
  variant?: FdhActionButtonVariant
  icon?: React.ReactNode
}

export function FdhActionButton({
  variant = "default",
  icon,
  children,
  className,
  asChild,
  ...props
}: FdhActionButtonProps) {
  const buttonVariant = VARIANT_BUTTON_VARIANT_MAP[variant]
  const styleClasses = VARIANT_STYLE_MAP[variant]
  const DefaultIcon =
    !asChild && icon === undefined ? VARIANT_ICON_MAP[variant] : undefined

  return (
    <Button
      variant={buttonVariant}
      className={cn(styleClasses, className)}
      asChild={asChild}
      {...props}
    >
      {asChild ? (
        children
      ) : (
        <>
          {icon !== undefined ? (
            icon
          ) : DefaultIcon ? (
            <DefaultIcon className="size-4" />
          ) : null}
          {children}
        </>
      )}
    </Button>
  )
}
