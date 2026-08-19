"use client";

import { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useI18n } from "@/components/providers/i18n-provider";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

export type RegistrationRequestFormValues = {
  phoneNumber: string;
  customerNumber: string;
  emailAddress?: string;
  firstName?: string;
  lastName?: string;
  profileName?: string;
  profileType?: string;
  company?: string;
};

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCompleted?: () => void;
};

export function AddRegistrationDialog({
  open,
  onOpenChange,
  onCompleted,
}: Props) {
  const { translate } = useI18n();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    phoneNumber?: string;
    customerNumber?: string;
  }>({});

  const [form, setForm] = useState<RegistrationRequestFormValues>({
    phoneNumber: "",
    customerNumber: "",
    emailAddress: "",
    firstName: "",
    lastName: "",
    profileName: "",
    profileType: "INDIVIDUAL",
    company: "",
  });

  useEffect(() => {
    if (open) {
      setForm({
        phoneNumber: "",
        customerNumber: "",
        emailAddress: "",
        firstName: "",
        lastName: "",
        profileName: "",
        profileType: "INDIVIDUAL",
        company: "",
      });
      setError(null);
      setFieldErrors({});
    }
  }, [open]);

  const validateForm = (): boolean => {
    const errors: { phoneNumber?: string; customerNumber?: string } = {};

    if (!form.phoneNumber || form.phoneNumber.trim() === "") {
      errors.phoneNumber = translate("registrations.dialogs.add.errors.phoneNumberRequired");
    }

    if (!form.customerNumber || form.customerNumber.trim() === "") {
      errors.customerNumber = translate("registrations.dialogs.add.errors.customerNumberRequired");
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFieldErrors({});

    if (!validateForm()) {
      return;
    }

    setLoading(true);

    try {
      const requestBody = {
        phoneNumber: form.phoneNumber.trim(),
        customerNumber: form.customerNumber.trim(),
        emailAddress: form.emailAddress?.trim() || undefined,
        firstName: form.firstName?.trim() || undefined,
        lastName: form.lastName?.trim() || undefined,
        profileName: form.profileName?.trim() || undefined,
        profileType: form.profileType?.trim() || undefined,
        company: form.company?.trim() || undefined,
      };

      const response = await fetch("/api/admin/registrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestBody),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to create registration request");
      }

      if (result.status === "pending_approval") {
        toast.info(
          result.message || translate("common.messages.approvalRequired")
        );
        onOpenChange(false);
        return;
      }

      onOpenChange(false);
      onCompleted?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{translate("registrations.dialogs.add.title")}</DialogTitle>
          <DialogDescription>
            {translate("registrations.dialogs.add.description")}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="phoneNumber">
                {translate("registrations.dialogs.add.phoneNumber")}{" "}
                <span className="text-destructive">*</span>
              </Label>
              <Input
                id="phoneNumber"
                type="tel"
                placeholder="260971234567"
                value={form.phoneNumber}
                onChange={(e) =>
                  setForm({ ...form, phoneNumber: e.target.value })
                }
                aria-invalid={!!fieldErrors.phoneNumber}
              />
              {fieldErrors.phoneNumber && (
                <p className="text-sm text-destructive">{fieldErrors.phoneNumber}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="customerNumber">
                {translate("registrations.dialogs.add.customerNumber")}{" "}
                <span className="text-destructive">*</span>
              </Label>
              <Input
                id="customerNumber"
                placeholder="C123456"
                value={form.customerNumber}
                onChange={(e) =>
                  setForm({ ...form, customerNumber: e.target.value })
                }
                aria-invalid={!!fieldErrors.customerNumber}
              />
              {fieldErrors.customerNumber && (
                <p className="text-sm text-destructive">{fieldErrors.customerNumber}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="firstName">{translate("registrations.dialogs.add.firstName")}</Label>
              <Input
                id="firstName"
                placeholder="John"
                value={form.firstName}
                onChange={(e) => setForm({ ...form, firstName: e.target.value })}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="lastName">{translate("registrations.dialogs.add.lastName")}</Label>
              <Input
                id="lastName"
                placeholder="Doe"
                value={form.lastName}
                onChange={(e) => setForm({ ...form, lastName: e.target.value })}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="emailAddress">{translate("registrations.dialogs.add.emailAddress")}</Label>
              <Input
                id="emailAddress"
                type="email"
                placeholder="user@example.com"
                value={form.emailAddress}
                onChange={(e) =>
                  setForm({ ...form, emailAddress: e.target.value })
                }
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="profileType">{translate("registrations.dialogs.add.profileType")}</Label>
              <Select
                value={form.profileType}
                onValueChange={(value) =>
                  setForm({ ...form, profileType: value })
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder={translate("registrations.dialogs.add.selectProfileType")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="INDIVIDUAL">{translate("registrations.dialogs.add.profileTypes.individual")}</SelectItem>
                  <SelectItem value="CORPORATE">{translate("registrations.dialogs.add.profileTypes.corporate")}</SelectItem>
                  <SelectItem value="BUSINESS">{translate("registrations.dialogs.add.profileTypes.business")}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="profileName">{translate("registrations.dialogs.add.profileName")}</Label>
              <Input
                id="profileName"
                placeholder="John Doe"
                value={form.profileName}
                onChange={(e) =>
                  setForm({ ...form, profileName: e.target.value })
                }
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="company">{translate("registrations.dialogs.add.company")}</Label>
              <Input
                id="company"
                placeholder="ABC Corporation"
                value={form.company}
                onChange={(e) => setForm({ ...form, company: e.target.value })}
              />
            </div>
          </div>

          {error && (
            <div className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
              {error}
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={loading}
            >
              {translate("common.actions.cancel")}
            </Button>
            <Button type="submit" disabled={loading}>
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {loading
                ? translate("registrations.dialogs.add.adding")
                : translate("registrations.addRegistration")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
