import { AuditUserType } from '@/lib/audit/audit-types';
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { verifyTokenEdge } from "@/lib/auth/jwt-edge";

// Public routes that don't require authentication
const publicRoutes = [
  "/login",
  "/forgot-password",
  "/reset-password",
  "/setup-password",
  "/force-change-password",
  "/api/auth/login",
  "/api/auth/passkey/login", // Allow passkey login start/complete
  "/api/auth/logout",
  "/api/auth/forgot-password",
  "/api/auth/reset-password",
  "/api/auth/validate-reset-token",
  "/api/auth/force-change-password",
  "/api/auth/refresh",
  "/api/graphql", // Allow GraphQL for mobile login and public operations
  "/api/graphql/stream", // SSE streaming endpoint for subscriptions
  "/api/mobile/graphql",
  "/api/terms", // Allow public access to terms and conditions
  "/api/privacy", // Allow public access to privacy policy
  "/terms",
  "/privacy",
  "/api/services/airtel-airtime-test",
  "/api/services/tnm-airtime-test",
  "/api/i18n", // Allow access to translations
  "/health", // Allow health checks
];

// Third-party API routes (handled by endpoint-level JWT verification)
const thirdPartyRoutes = [
  "/api/registrations/status",
  "/api/registrations",
  "/api/forex",
  "/api/users",
  "/api/merchants",
  "/api/admin-users",
  "/api/third-party",
  "/api/upload",
  "/api/files",
];

// Blocked IPs (Permanently)
const blockedIPs = [
  "163.7.9.54",
];

export default async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Generate or propagate a correlation ID for every request.
  const requestId =
    request.headers.get("x-request-id") ||
    request.headers.get("x-correlation-id") ||
    crypto.randomUUID();

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-request-id", requestId);

  const ip =
    request.headers.get("cf-connecting-ip") ||
    request.headers.get("x-forwarded-for")?.split(",")[0] ||
    request.headers.get("x-real-ip") ||
    "unknown";

  const next = () => NextResponse.next({ request: { headers: requestHeaders } });

  // Check if IP is blocked
  if (blockedIPs.includes(ip)) {
    console.warn(`[Security] Blocking request from banned IP ${ip}: ${pathname}`);
    return new NextResponse(null, { status: 403, statusText: "Forbidden" });
  }

  // Get token from cookie or header
  const token =
    request.cookies.get("admin_token")?.value ||
    request.headers.get("authorization")?.split(" ")[1];

  // Debug logging (remove in production)
  if (pathname === "/" || pathname === "/login") {
    console.log(`[Middleware] Path: ${pathname}, Token exists: ${!!token}`);
  }

  // Security: Block suspicious requests
  if (
    pathname.endsWith(".php") ||
    pathname.includes("/wp-") ||
    pathname.includes("/.env") ||
    pathname.includes(".git")
  ) {
    const ip =
      request.headers.get("cf-connecting-ip") ||
      request.headers.get("x-forwarded-for")?.split(",")[0] ||
      request.headers.get("x-real-ip") ||
      "unknown";
    console.warn(`[Security] Blocking suspicious request from IP ${ip}: ${pathname} (${request.method})`);
    return new NextResponse(null, { status: 403, statusText: "Forbidden" });
  }

  // If user is authenticated and trying to access login page, redirect to dashboard
  if (pathname === "/login" && token) {
    const user = await verifyTokenEdge(token);
    if (user && user.context === AuditUserType.ADMIN) {
      console.log(`[Middleware] Authenticated user on /login, redirecting to /`);
      return NextResponse.redirect(new URL("/", request.url));
    }
  }

  // Allow public routes
  if (publicRoutes.some((route) => pathname.startsWith(route))) {
    return next();
  }

  // Allow third-party routes (they have their own JWT verification)
  if (thirdPartyRoutes.some((route) => pathname.startsWith(route))) {
    return next();
  }

  // Allow static files and Next.js internals
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/static") ||
    pathname.includes(".")
  ) {
    return next();
  }

  // Check if token exists and is valid
  if (!token) {
    // Redirect to login for page routes
    if (!pathname.startsWith("/api")) {
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.searchParams.set("redirect", pathname);
      return NextResponse.redirect(url);
    }

    // Return 401 for API routes
    const response = NextResponse.json(
      { error: "Unauthorized", message: "Authentication required" },
      { status: 401 }
    );
    
    // Clear any existing token cookie
    response.cookies.set({
      name: "admin_token",
      value: "",
      maxAge: 0,
      path: "/",
    });
    
    return response;
  }

  // Verify token
  const user = await verifyTokenEdge(token);

  if (!user) {
    if (pathname.startsWith("/api")) {
      const response = NextResponse.json(
        { error: "Unauthorized", message: "Invalid or expired token" },
        { status: 401 }
      );
      
      // Clear invalid cookie
      response.cookies.set({
        name: "admin_token",
        value: "",
        maxAge: 0,
        path: "/",
      });
      
      return response;
    }

    // Redirect to login for page routes
    const response = NextResponse.redirect(new URL("/login", request.url));
    // Clear invalid cookie
    response.cookies.set({
      name: "admin_token",
      value: "",
      maxAge: 0,
      path: "/",
    });

    return response;
  }

  // Check if admin context is required for admin panel routes
  if (!pathname.startsWith("/api") && user.context !== AuditUserType.ADMIN) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  // For API routes, check context based on the endpoint
  if (pathname.startsWith("/api")) {
    // Admin-only API routes (admin panel operations)
    const adminOnlyApiRoutes = [
      "/api/admin",
    ];

    const isAdminOnlyRoute = adminOnlyApiRoutes.some(route => pathname.startsWith(route));

    // Block non-admin users from admin-specific APIs
    if (isAdminOnlyRoute && user.context !== AuditUserType.ADMIN) {
      return NextResponse.json(
        { error: "Forbidden", message: "Admin access required" },
        { status: 403 }
      );
    }
  }

  // Force password change if expired
  if (user.passwordExpired === true && pathname !== "/force-change-password") {
    const url = request.nextUrl.clone();
    url.pathname = "/force-change-password";
    return NextResponse.redirect(url);
  }

  // User is authenticated, continue
  return next();
}

// Configure which routes to run middleware on
export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public files (images, etc)
     */
    "/((?!_next/static|_next/image|favicon.ico|images|.*\\.png$|.*\\.jpg$|.*\\.jpeg$|.*\\.gif$|.*\\.svg$|.*\\.ico$).*)",
  ],
};
