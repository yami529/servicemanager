"use client";

// Prevent static prerendering - this page uses client hooks that require runtime
export const dynamic = "force-dynamic";

import { useState, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Key } from "lucide-react";
import { AuthSplitLayout } from "@/components/auth/auth-split-layout";
import { AuthFormContainer } from "@/components/auth/auth-form-container";
import { PasskeyLogin } from "@/components/auth/passkey-login";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirect = searchParams.get("redirect") || "/";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [usePasskey, setUsePasskey] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include", // Important: include cookies
        body: JSON.stringify({ email, password }),
      });

      const data = await response.json();

      if (response.ok) {
        toast.success("Login successful! Redirecting...");
        await new Promise((resolve) => setTimeout(resolve, 100));

        if (data.passwordExpired) {
          window.location.href = "/force-change-password";
        } else {
          window.location.href = redirect;
        }
      } else {
        toast.error(data.error || "Login failed. Please try again.");
        setIsLoading(false);
      }
    } catch (error) {
      console.error("Login error:", error);
      toast.error("An error occurred. Please try again.");
      setIsLoading(false);
    }
  };

  const handlePasskeySuccess = () => {
    toast.success("Login successful! Redirecting...");
    setTimeout(() => {
      window.location.href = redirect;
    }, 100);
  };

  return (
    <AuthSplitLayout>
      <AuthFormContainer>
        <div className="text-center mb-6">
          <h2 className="text-4xl font-bold text-primary mb-3">Sign In</h2>
        </div>

        {/* Toggle between password and passkey */}
        <div className="flex gap-2 mb-6">
          <Button
            type="button"
            variant={!usePasskey ? "default" : "outline"}
            onClick={() => setUsePasskey(false)}
            className="flex-1 rounded-lg font-medium transition"
          >
            Password
          </Button>
          <Button
            type="button"
            variant={usePasskey ? "default" : "outline"}
            onClick={() => setUsePasskey(true)}
            className="flex-1 rounded-lg font-medium transition flex items-center justify-center gap-2"
          >
            <Key className="h-4 w-4" />
            Passkey
          </Button>
        </div>

        {usePasskey ? (
          <PasskeyLogin onSuccess={handlePasskeySuccess} />
        ) : (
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
                className="h-11 rounded-lg"
              />
            </div>

            <div>
              <Label htmlFor="password" className="block text-sm font-medium mb-2">
                Password
              </Label>
              <Input
                type="password"
                id="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="h-11 rounded-lg"
              />
            </div>

            <div className="flex items-center justify-between">
              <Link
                href="/forgot-password"
                className="text-sm font-semibold text-primary hover:underline"
              >
                Forgot your password?
              </Link>
            </div>

            <Button
              type="submit"
              disabled={isLoading}
              className="w-full bg-fdh-orange hover:bg-fdh-orange/90 text-white rounded-full py-3 h-auto text-lg font-semibold shadow-lg disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isLoading ? "Logging in..." : "Log in →"}
            </Button>
          </form>
        )}
      </AuthFormContainer>
    </AuthSplitLayout>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center bg-background">
          <div className="text-center">
            <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
            <p className="mt-4 text-muted-foreground">Loading...</p>
          </div>
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
