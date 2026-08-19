"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useCallback,
  ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Loader2, AlertTriangle } from "lucide-react";

const WARNING_THRESHOLD_MS = 60 * 1000; // 60 seconds
const SESSION_DURATION_MS = 24 * 60 * 60 * 1000; // 24 hours
const REFRESH_DEBOUNCE_MS = 5 * 60 * 1000; // max 1 refresh per 5 minutes

interface SessionTimeoutContextType {
  timeRemaining: number;
  isWarningOpen: boolean;
}

const SessionTimeoutContext = createContext<SessionTimeoutContextType | undefined>(
  undefined
);

export function useSessionTimeout() {
  const context = useContext(SessionTimeoutContext);
  if (context === undefined) {
    throw new Error(
      "useSessionTimeout must be used within a SessionTimeoutProvider"
    );
  }
  return context;
}

function formatSeconds(ms: number) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${seconds}s`;
}

export function SessionTimeoutProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [timeRemaining, setTimeRemaining] = useState(SESSION_DURATION_MS);
  const [isWarningOpen, setIsWarningOpen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const expiresAtRef = useRef<number>(Date.now() + SESSION_DURATION_MS);
  const lastRefreshRef = useRef<number>(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const activityTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const logout = useCallback(async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // ignore
    }
    window.location.href = "/login?redirect=" + encodeURIComponent(window.location.pathname);
  }, []);

  const refreshSession = useCallback(async (silent = false) => {
    const now = Date.now();
    if (now - lastRefreshRef.current < REFRESH_DEBOUNCE_MS && silent) {
      return;
    }

    if (!silent) setIsRefreshing(true);

    try {
      const res = await fetch("/api/auth/refresh", {
        method: "POST",
        credentials: "include",
      });

      if (res.ok) {
        const data = await res.json();
        const newExpiresAt = data.expiresAt
          ? new Date(data.expiresAt).getTime()
          : now + SESSION_DURATION_MS;

        expiresAtRef.current = newExpiresAt;
        lastRefreshRef.current = now;
        setTimeRemaining(Math.max(0, newExpiresAt - now));
        setIsWarningOpen(false);
      } else {
        // Token already expired or invalid
        await logout();
      }
    } catch {
      if (!silent) {
        await logout();
      }
    } finally {
      if (!silent) setIsRefreshing(false);
    }
  }, [logout]);

  // Initial sync + interval tick
  useEffect(() => {
    // Sync with server on mount
    refreshSession(true);

    timerRef.current = setInterval(() => {
      const remaining = Math.max(0, expiresAtRef.current - Date.now());
      setTimeRemaining(remaining);

      if (remaining <= WARNING_THRESHOLD_MS && remaining > 0) {
        setIsWarningOpen(true);
      }

      if (remaining <= 0) {
        setIsWarningOpen(false);
        logout();
      }
    }, 1000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [refreshSession, logout]);

  // Activity listener — refresh silently before we hit the warning
  useEffect(() => {
    const handleActivity = () => {
      const remaining = expiresAtRef.current - Date.now();

      // If we're within 1 minute of expiry and haven't refreshed recently, refresh now
      if (remaining < 60 * 1000 && remaining > 0) {
        refreshSession(true);
        return;
      }

      // Reset warning if user becomes active during warning period
      if (remaining > WARNING_THRESHOLD_MS) {
        setIsWarningOpen(false);
      }
    };

    const events = ["mousedown", "keydown", "touchstart", "scroll"];
    events.forEach((e) => window.addEventListener(e, handleActivity, { passive: true }));

    return () => {
      events.forEach((e) => window.removeEventListener(e, handleActivity));
    };
  }, [refreshSession]);

  return (
    <SessionTimeoutContext.Provider value={{ timeRemaining, isWarningOpen }}>
      {children}

      <Dialog open={isWarningOpen} onOpenChange={setIsWarningOpen}>
        <DialogContent className="sm:max-w-md" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" />
              Session Expiring Soon
            </DialogTitle>
            <DialogDescription>
              Your session will expire in{" "}
              <span className="font-bold text-foreground">
                {formatSeconds(timeRemaining)}
              </span>
              . You will be logged out automatically.
            </DialogDescription>
          </DialogHeader>

          <div className="py-2">
            <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
              <div
                className="h-full bg-destructive transition-all duration-1000 ease-linear"
                style={{
                  width: `${Math.min(100, (timeRemaining / WARNING_THRESHOLD_MS) * 100)}%`,
                }}
              />
            </div>
          </div>

          <DialogFooter className="flex flex-col-reverse sm:flex-row gap-2">
            <Button
              variant="outline"
              onClick={() => logout()}
              disabled={isRefreshing}
              className="w-full sm:w-auto"
            >
              Log Out
            </Button>
            <Button
              onClick={() => refreshSession(false)}
              disabled={isRefreshing}
              className="w-full sm:w-auto"
            >
              {isRefreshing ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Extending...
                </>
              ) : (
                <>Stay Logged In</>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SessionTimeoutContext.Provider>
  );
}
