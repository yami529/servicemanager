"use client";

import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/utils";

interface AuthSplitLayoutProps {
  children: React.ReactNode;
  className?: string;
}

export function AuthSplitLayout({ children, className }: AuthSplitLayoutProps) {
  return (
    <div className={cn("flex h-screen", className)}>
      {/* Left side - Form */}
      <div className="w-full md:w-1/2 bg-background p-6 flex flex-col overflow-y-auto">
        <div className="flex items-center mb-8 shrink-0">
          <Image
            src="/images/logo/BLUE PNG/FDH LOGO-06.png"
            alt="FDH Bank"
            width={64}
            height={64}
            className="mr-4"
          />
          <h1 className="text-2xl font-bold text-primary">FDH Bank</h1>
        </div>
        
        <div className="flex-1 flex flex-col">
          {children}
        </div>

        {/* Footer links for T&C and Privacy - Global for all Auth pages */}
        <div className="mt-8 pt-6 border-t flex flex-col sm:flex-row items-center justify-center gap-4 text-xs text-muted-foreground shrink-0">
          <Link href="/terms" target="_blank" className="hover:text-primary underline-offset-4 hover:underline">
            Terms & Conditions
          </Link>
          <span className="hidden sm:block text-muted-foreground/30">•</span>
          <Link href="/privacy" target="_blank" className="hover:text-primary underline-offset-4 hover:underline">
            Privacy Policy
          </Link>
        </div>
      </div>

      {/* Right side - Background Image - Hidden on mobile */}
      <div className="hidden md:flex md:w-1/2 relative overflow-hidden shrink-0">
        <div className="absolute inset-0 flex items-center justify-center z-10">
          <div className="text-center text-white px-12">
            <h1 className="text-4xl font-light mb-2">Welcome to</h1>
            <h1 className="text-5xl font-bold mb-1">FDH Bank</h1>
            <h1 className="text-5xl font-bold">Admin Panel</h1>
          </div>
        </div>
        <div className="absolute inset-0 bg-[#154E9E]/70" />
        <Image
          src="/images/backgrounds/login.jpg"
          alt="FDH Bank Building"
          fill
          className="object-cover"
          priority
        />
      </div>
    </div>
  );
}
