"use client";

import { useState, useEffect } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { toast } from "sonner";
import { Eye, EyeOff, Lock, CheckCircle2, UserPlus } from "lucide-react";
import { Suspense } from "react";
import { AuthSplitLayout } from "@/components/auth/auth-split-layout";
import { AuthFormContainer } from "@/components/auth/auth-form-container";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function SetupPasswordContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get("token");

  const [validating, setValidating] = useState(true);
  const [tokenValid, setTokenValid] = useState(false);
  const [userInfo, setUserInfo] = useState<{
    email: string;
    name: string | null;
  } | null>(null);

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!token) {
      toast.error("Invalid setup link");
      setValidating(false);
      return;
    }

    validateToken();
  }, [token]);

  const validateToken = async () => {
    try {
      const response = await fetch(
        `/api/auth/validate-reset-token?token=${token}`
      );
      const data = await response.json();

      if (data.valid) {
        setTokenValid(true);
        setUserInfo(data.user);
      } else {
        toast.error(data.error || "Invalid or expired setup link");
        setTokenValid(false);
      }
    } catch (error) {
      console.error("Token validation error:", error);
      toast.error("Failed to validate setup link");
      setTokenValid(false);
    } finally {
      setValidating(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (password.length < 8) {
      toast.error("Password must be at least 8 characters long");
      return;
    }

    if (password !== confirmPassword) {
      toast.error("Passwords do not match");
      return;
    }

    setSubmitting(true);

    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ token, password }),
      });

      const data = await response.json();

      if (response.ok) {
        toast.success("Account setup complete!", {
          description: "You can now login with your new password",
        });

        // Redirect to login after 2 seconds
        setTimeout(() => {
          router.push("/login");
        }, 2000);
      } else {
        toast.error(data.error || "Failed to set up password");
      }
    } catch (error) {
      console.error("Setup password error:", error);
      toast.error("An error occurred. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const getPasswordStrength = (pass: string) => {
    let strength = 0;
    if (pass.length >= 8) strength++;
    if (pass.length >= 12) strength++;
    if (/[a-z]/.test(pass) && /[A-Z]/.test(pass)) strength++;
    if (/\d/.test(pass)) strength++;
    if (/[^a-zA-Z0-9]/.test(pass)) strength++;
    return strength;
  };

  const passwordStrength = getPasswordStrength(password);
  const strengthColors = [
    "bg-red-500",
    "bg-orange-500",
    "bg-yellow-500",
    "bg-lime-500",
    "bg-green-500",
  ];
  const strengthLabels = ["Very Weak", "Weak", "Fair", "Good", "Strong"];

  if (validating) {
    return (
      <AuthSplitLayout>
        <AuthFormContainer>
          <div className="text-center">
            <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
            <p className="mt-4 text-muted-foreground">
              Validating setup link...
            </p>
          </div>
        </AuthFormContainer>
      </AuthSplitLayout>
    );
  }

  if (!tokenValid) {
    return (
      <AuthSplitLayout>
        <AuthFormContainer>
          <div className="bg-card text-card-foreground rounded-xl border shadow-sm p-8 w-full text-center">
            <div className="mb-6">
              <div className="w-16 h-16 bg-destructive/10 rounded-full flex items-center justify-center mx-auto mb-4">
                <Lock className="w-8 h-8 text-destructive" />
              </div>
              <h1 className="text-2xl font-bold text-foreground mb-2">
                Invalid Setup Link
              </h1>
              <p className="text-muted-foreground">
                This account setup link is invalid or has expired. Please
                contact your administrator for a new invitation.
              </p>
            </div>
            <Button
              onClick={() => router.push("/login")}
              className="w-full bg-primary hover:bg-primary/90"
            >
              Go to Login
            </Button>
          </div>
        </AuthFormContainer>
      </AuthSplitLayout>
    );
  }

  return (
    <AuthSplitLayout>
      <AuthFormContainer>
        {/* Logo */}
        <div className="text-center mb-8">
          <div className="flex justify-center mb-4">
            <div className="w-20 h-20 bg-gradient-to-br from-primary to-fdh-orange rounded-full flex items-center justify-center">
              <UserPlus className="w-10 h-10 text-white" />
            </div>
          </div>
          <h1 className="text-2xl font-bold text-primary">
            Welcome to FDH Bank!
          </h1>
          <p className="text-muted-foreground mt-2">
            Hello, <strong>{userInfo?.name || userInfo?.email}</strong>
          </p>
          <p className="text-sm text-muted-foreground mt-1">
            Set up your password to activate your account
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Password Field */}
          <div>
            <Label htmlFor="password" className="block text-sm font-medium mb-1">
              Create Password
            </Label>
            <div className="relative">
              <Input
                type={showPassword ? "text" : "password"}
                id="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Create a strong password"
                disabled={submitting}
                className="h-11 rounded-lg pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
              </button>
            </div>

            {/* Password Strength Indicator */}
            {password && (
              <div className="mt-2">
                <div className="flex gap-1 mb-1">
                  {[...Array(5)].map((_, i) => (
                    <div
                      key={i}
                      className={`h-1 flex-1 rounded ${
                        i < passwordStrength
                          ? strengthColors[passwordStrength - 1]
                          : "bg-muted"
                      }`}
                    />
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">
                  Strength:{" "}
                  <span className="font-medium">
                    {strengthLabels[passwordStrength - 1] || "Very Weak"}
                  </span>
                </p>
              </div>
            )}
          </div>

          {/* Confirm Password Field */}
          <div>
            <Label
              htmlFor="confirmPassword"
              className="block text-sm font-medium mb-1"
            >
              Confirm Password
            </Label>
            <div className="relative">
              <Input
                type={showConfirmPassword ? "text" : "password"}
                id="confirmPassword"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirm your password"
                disabled={submitting}
                className="h-11 rounded-lg pr-10"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                {showConfirmPassword ? <EyeOff size={20} /> : <Eye size={20} />}
              </button>
            </div>

            {/* Match Indicator */}
            {confirmPassword && (
              <div className="mt-2 flex items-center gap-1 text-sm">
                {password === confirmPassword ? (
                  <>
                    <CheckCircle2
                      size={16}
                      className="text-emerald-600 dark:text-emerald-400"
                    />
                    <span className="text-emerald-600 dark:text-emerald-400">
                      Passwords match
                    </span>
                  </>
                ) : (
                  <span className="text-destructive">
                    Passwords do not match
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Password Requirements */}
          <div className="bg-muted border border-border rounded-lg p-4">
            <p className="text-sm text-foreground font-medium mb-2">
              Password Requirements:
            </p>
            <ul className="text-xs text-muted-foreground space-y-1">
              <li className="flex items-center gap-2">
                <span
                  className={
                    password.length >= 8
                      ? "text-emerald-600 dark:text-emerald-400"
                      : ""
                  }
                >
                  {password.length >= 8 ? "✓" : "○"}
                </span>
                At least 8 characters
              </li>
              <li className="flex items-center gap-2">
                <span
                  className={
                    /[A-Z]/.test(password) && /[a-z]/.test(password)
                      ? "text-emerald-600 dark:text-emerald-400"
                      : ""
                  }
                >
                  {/[A-Z]/.test(password) && /[a-z]/.test(password) ? "✓" : "○"}
                </span>
                Mix of uppercase and lowercase
              </li>
              <li className="flex items-center gap-2">
                <span
                  className={
                    /\d/.test(password)
                      ? "text-emerald-600 dark:text-emerald-400"
                      : ""
                  }
                >
                  {/\d/.test(password) ? "✓" : "○"}
                </span>
                At least one number
              </li>
              <li className="flex items-center gap-2">
                <span
                  className={
                    /[^a-zA-Z0-9]/.test(password)
                      ? "text-emerald-600 dark:text-emerald-400"
                      : ""
                  }
                >
                  {/[^a-zA-Z0-9]/.test(password) ? "✓" : "○"}
                </span>
                At least one special character
              </li>
            </ul>
          </div>

          {/* Submit Button */}
          <Button
            type="submit"
            disabled={
              submitting || password !== confirmPassword || password.length < 8
            }
            className="w-full bg-fdh-orange hover:bg-fdh-orange/90 text-white rounded-full py-3 h-auto text-lg font-semibold shadow-lg disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting ? "Setting Up Account..." : "Activate Account"}
          </Button>
        </form>

        {/* Footer */}
        <div className="mt-6 text-center">
          <p className="text-xs text-muted-foreground">
            By setting up your password, you agree to the FDH Bank Admin Panel
            terms and conditions.
          </p>
        </div>
      </AuthFormContainer>
    </AuthSplitLayout>
  );
}

export default function SetupPasswordPage() {
  return (
    <Suspense
      fallback={
        <AuthSplitLayout>
          <AuthFormContainer>
            <div className="text-center">
              <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
              <p className="mt-4 text-muted-foreground">Loading...</p>
            </div>
          </AuthFormContainer>
        </AuthSplitLayout>
      }
    >
      <SetupPasswordContent />
    </Suspense>
  );
}
