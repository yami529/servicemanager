"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { AuthSplitLayout } from "@/components/auth/auth-split-layout";
import { AuthFormContainer } from "@/components/auth/auth-form-container";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);

    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email }),
      });

      const data = await response.json();

      if (response.ok) {
        toast.success("Reset link sent!", {
          description:
            "If an account exists with this email, you will receive a password reset link shortly.",
        });
        setEmail("");
      } else {
        toast.error(data.error || "An error occurred. Please try again.");
      }
    } catch (error) {
      toast.error("An error occurred. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthSplitLayout>
      <AuthFormContainer>
        <div className="text-center mb-6">
          <h2 className="text-4xl font-bold text-primary mb-3">
            Forgot Password?
          </h2>
          <p className="text-muted-foreground">
            Enter your email address and we&apos;ll send you a link to reset your
            password.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div>
            <Label htmlFor="email" className="block text-sm font-medium mb-2">
              Email Address
            </Label>
            <Input
              type="email"
              id="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter your email"
              disabled={isLoading}
              className="h-11 rounded-lg"
            />
          </div>

          <Button
            type="submit"
            disabled={isLoading}
            className="w-full bg-fdh-orange hover:bg-fdh-orange/90 text-white rounded-full py-3 h-auto text-lg font-semibold shadow-lg disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isLoading ? "Sending..." : "Send Reset Link"}
          </Button>

          <div className="text-center">
            <Link
              href="/login"
              className="text-sm font-semibold text-primary hover:underline"
            >
              ← Back to Login
            </Link>
          </div>
        </form>
      </AuthFormContainer>
    </AuthSplitLayout>
  );
}
