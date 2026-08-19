"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Eye, EyeOff, ShieldAlert } from "lucide-react";
import { AuthSplitLayout } from "@/components/auth/auth-split-layout";
import { AuthFormContainer } from "@/components/auth/auth-form-container";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function PasswordInput({
  id,
  label,
  value,
  visible,
  onToggle,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  visible: boolean;
  onToggle: () => void;
  onChange: (value: string) => void;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Input
          id={id}
          type={visible ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required
          className="pr-10 h-11 rounded-lg"
        />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="absolute right-0 top-0 h-full text-muted-foreground"
          onClick={onToggle}
        >
          {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </Button>
      </div>
    </div>
  );
}

export default function ForceChangePasswordPage() {
  const [form, setForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [show, setShow] = useState({
    current: false,
    new: false,
    confirm: false,
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (form.newPassword !== form.confirmPassword) {
      setError("New passwords don't match.");
      return;
    }

    if (form.newPassword.length < 8) {
      setError("New password must be at least 8 characters.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/force-change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          currentPassword: form.currentPassword,
          newPassword: form.newPassword,
        }),
      });

      const data = await response.json();

      if (response.ok) {
        toast.success("Password changed successfully.");
        await new Promise((resolve) => setTimeout(resolve, 100));
        window.location.href = "/";
      } else {
        setError(data.error || "Failed to change password. Please try again.");
      }
    } catch {
      setError("An error occurred. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const toggleShow = (field: keyof typeof show) =>
    setShow((prev) => ({ ...prev, [field]: !prev[field] }));

  return (
    <AuthSplitLayout>
      <AuthFormContainer>
        <div className="text-center mb-8">
          <div className="flex justify-center mb-4">
            <ShieldAlert className="h-12 w-12 text-amber-500" />
          </div>
          <h2 className="text-3xl font-bold text-primary">Password Expired</h2>
          <p className="text-muted-foreground mt-2 text-sm">
            Your password has expired. Please set a new password to continue.
          </p>
        </div>

        {error && (
          <div className="mb-4 rounded-md bg-destructive/10 border border-destructive/20 px-4 py-3 text-sm text-destructive">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <PasswordInput
            id="current-password"
            label="Current Password"
            value={form.currentPassword}
            visible={show.current}
            onToggle={() => toggleShow("current")}
            onChange={(v) => setForm((prev) => ({ ...prev, currentPassword: v }))}
          />
          <PasswordInput
            id="new-password"
            label="New Password"
            value={form.newPassword}
            visible={show.new}
            onToggle={() => toggleShow("new")}
            onChange={(v) => setForm((prev) => ({ ...prev, newPassword: v }))}
          />
          <PasswordInput
            id="confirm-password"
            label="Confirm New Password"
            value={form.confirmPassword}
            visible={show.confirm}
            onToggle={() => toggleShow("confirm")}
            onChange={(v) => setForm((prev) => ({ ...prev, confirmPassword: v }))}
          />

          <p className="text-xs text-muted-foreground">
            You cannot reuse any of your last 3 passwords.
          </p>

          <Button
            type="submit"
            disabled={submitting}
            className="w-full bg-fdh-orange hover:bg-fdh-orange/90 text-white rounded-full py-3 h-auto text-lg font-semibold shadow-lg disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting ? "Changing..." : "Change Password →"}
          </Button>
        </form>
      </AuthFormContainer>
    </AuthSplitLayout>
  );
}
