"use client";

import { useState } from "react";
import { AdminSidebar } from "@/components/admin-sidebar";
import { AuthProvider } from "@/components/providers/auth-provider";
import { SessionTimeoutProvider } from "@/components/providers/session-timeout-provider";
import { Button } from "@/components/ui/button";
import { Menu } from "lucide-react";
import Image from "next/image";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <AuthProvider>
      <SessionTimeoutProvider>
        <div className="flex min-h-screen bg-background">
        {/* Desktop Sidebar */}
        <div className="hidden md:sticky md:top-0 md:h-screen md:block">
          <AdminSidebar />
        </div>

        {/* Mobile Sidebar Overlay */}
        {mobileMenuOpen && (
          <>
            <div
              className="fixed inset-0 z-40 bg-black/50 md:hidden"
              onClick={() => setMobileMenuOpen(false)}
            />
            <div className="fixed left-0 top-0 z-50 h-full w-64 overflow-y-auto md:hidden">
              <AdminSidebar
                className="rounded-none h-full"
                onClose={() => setMobileMenuOpen(false)}
              />
            </div>
          </>
        )}

        <main className="flex-1 overflow-auto">
          {/* Mobile Header */}
          <div className="sticky top-0 z-30 flex items-center gap-3 border-b bg-background px-4 py-2 md:hidden">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </Button>
            <Image
              src="/images/logo/darklogo.svg"
              alt="FDH Bank"
              width={100}
              height={28}
              className="h-7 w-auto"
            />
          </div>
          {children}
        </main>
        </div>
      </SessionTimeoutProvider>
    </AuthProvider>
  );
}
