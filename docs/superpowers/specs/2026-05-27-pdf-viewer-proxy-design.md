# PDF Viewer Proxy — Design Spec
**Date:** 2026-05-27  
**Scope:** Backend (Next.js) + Mobile (Flutter)  
**Status:** Approved, pending implementation

---

## Problem

`/api/terms/latest` and `/api/privacy/latest` stream raw `application/pdf` bytes. iOS WKWebView renders these natively; Android WebView cannot — users see a blank screen. Additionally:

- `banking_routes.dart` and `vb_routes.dart` in the mobile app point to `/page/privacy-policy` (a 404).
- No `termsScreen` route exists in any mobile module (wallet, banking, VB).
- T&C and Privacy PDF URLs are not centralized — scattered and inconsistent across callsites.

---

## Goals

1. PDF documents render correctly on both iOS and Android inside the existing `WebScreen` widget — no new mobile dependencies.
2. All PDFs served from any MinIO bucket via the generic proxy get the viewer automatically.
3. All six More screen document routes (3 modules × T&C + Privacy) use a single correct URL constant.

---

## Non-Goals

- FDH branding inside the PDF viewer HTML.
- Caching or offline access to PDF content.
- Changes to the `WebScreen` widget itself.
- Changes to any non-PDF bucket file serving.

---

## Architecture

### Flow

```
Mobile WebScreen
  → GET /api/terms/latest
      → reads published-manifest.json from MinIO
      → 302 redirect → /api/files/terms-and-conditions/{publishedId}
          → filename ends with .pdf, no ?raw param
          → returns HTML + PDF.js viewer
              → PDF.js fetch() → /api/files/terms-and-conditions/{publishedId}?raw=true
                  → raw PDF bytes from MinIO
                  → rendered onto <canvas> elements
```

### Same flow for privacy:
```
GET /api/privacy/latest
  → redirect → /api/files/privacy-policy/{publishedId}
      → HTML + PDF.js viewer
```

### Any other PDF file from any bucket:
```
GET /api/files/{any-bucket}/document.pdf
  → HTML + PDF.js viewer (automatic)

GET /api/files/{any-bucket}/document.pdf?raw=true
  → raw bytes (existing behavior, used by PDF.js internally)
```

---

## Backend Changes

### 1. PDF.js static assets — `/public/pdfjs/`

Download `pdfjs-dist` and place into `/public/pdfjs/`:
- `pdf.min.js`
- `pdf.worker.min.js`

Served as static files by Next.js. No CDN, no CSP modification, no npm dependency added to production bundle.

### 2. New utility — `lib/utils/pdf-viewer.ts`

```ts
export function createPdfViewerResponse(rawPdfUrl: string, title: string): NextResponse
```

Returns a `NextResponse` with `Content-Type: text/html`. The HTML:
- Loads `/pdfjs/pdf.min.js` (same-origin)
- Sets `pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.js'`
- On load: fetches `rawPdfUrl`, renders each page sequentially onto stacked `<canvas>` elements
- Layout: white background, canvases centered, responsive to container width
- Shows a loading indicator while pages render

### 3. Modified — `app/api/files/[bucket]/[filename]/route.ts`

Add PDF detection branch before the existing raw-bytes return:

```ts
const isPdf = filename.endsWith('.pdf');
const wantsRaw = request.nextUrl.searchParams.has('raw');

if (isPdf && !wantsRaw) {
  const rawUrl = `${request.nextUrl.origin}/api/files/${bucket}/${filename}?raw=true`;
  return createPdfViewerResponse(rawUrl, filename);
}

// existing raw bytes logic below...
```

The `?raw=true` branch: existing behavior, unchanged — returns raw bytes with `Content-Type: application/pdf`.

### 4. Modified — `app/api/terms/latest/route.ts`

Replace the stream-buffer response with a redirect:

```ts
const publishedId = manifest.publishedId;
if (!publishedId) return new NextResponse("Not found", { status: 404 });

return NextResponse.redirect(
  new URL(`/api/files/${BUCKETS.TERMS_AND_CONDITIONS}/${publishedId}`, request.url)
);
```

### 5. Modified — `app/api/privacy/latest/route.ts`

Same redirect pattern pointing to `BUCKETS.PRIVACY_POLICY`.

---

## Mobile Changes

### 1. New URL constants — `lib/dynamic/services/api_endpoints.dart`

```dart
static const String termsAndConditions = '$baseUrl/terms/latest';
static const String privacyPolicy = '$baseUrl/privacy/latest';
```

### 2. New named routes — all three route files

Add to `wallet_routes.dart`, `banking_routes.dart`, `vb_routes.dart`:

```dart
GetPage(
  name: WalletRoutes.termsScreen,   // banking/vb equivalent in each file
  page: () => WebScreen(
    title: Get.find<LanguageController>().getTranslation('termsAndConditions'),
    url: DynamicApiEndpoints.termsAndConditions,
  ),
),
```

Fix privacy routes in `banking_routes.dart` and `vb_routes.dart` to use `DynamicApiEndpoints.privacyPolicy` (currently broken — pointing to `/page/privacy-policy`).

Wallet privacy route: already uses `${Environment.apiBaseUrl}/privacy/latest` — update to use the new constant.

### 3. Add route name constants

Add to `BankingRoutes`, `VBRoutes`, and `WalletRoutes`:
```dart
static const String termsScreen = '/banking/termsScreen';  // module-prefixed
```

### 4. Refactor `more_screen.dart` navigation

Replace label-string dispatch with `MenuItem`-carried route names. Each `MenuItem` holds a `route` string; `_handleNavigation` calls `Get.toNamed(item.route)` for document items, and `Get.to(() => page)` for native pages (FAQs, Contact, etc.) that don't have named routes.

For T&C and Privacy in the More screen: keep the existing inline `Get.to(() => WebScreen(...))` pattern — the More screen is shared across modules so a module-specific named route is not appropriate. The fix is the URL: replace the hardcoded string with `DynamicApiEndpoints.termsAndConditions` / `DynamicApiEndpoints.privacyPolicy`.

---

## Files Modified

### Backend (`fdh-bank-backend`)
| File | Change |
|---|---|
| `public/pdfjs/pdf.min.js` | New — PDF.js core |
| `public/pdfjs/pdf.worker.min.js` | New — PDF.js worker |
| `lib/utils/pdf-viewer.ts` | New — HTML generator utility |
| `app/api/files/[bucket]/[filename]/route.ts` | Add PDF viewer branch + `?raw` bypass |
| `app/api/terms/latest/route.ts` | Replace stream with redirect |
| `app/api/privacy/latest/route.ts` | Replace stream with redirect |

### Mobile (`fhdmobile`)
| File | Change |
|---|---|
| `lib/dynamic/services/api_endpoints.dart` | Add `termsAndConditions` and `privacyPolicy` constants |
| `lib/routes/wallet_routes.dart` | Add `termsScreen` route; update privacy URL |
| `lib/routes/banking_routes.dart` | Add `termsScreen` route; fix privacy URL |
| `lib/routes/vb_routes.dart` | Add `termsScreen` route; fix privacy URL |
| `lib/common/landing/more_screen.dart` | Use centralized URL constants |

---

## Testing Checklist

- [ ] `/api/terms/latest` returns 302 to `/api/files/terms-and-conditions/{id}`
- [ ] `/api/files/terms-and-conditions/{id}` returns HTML (no `?raw`)
- [ ] `/api/files/terms-and-conditions/{id}?raw=true` returns `application/pdf` bytes
- [ ] PDF.js renders all pages in a browser
- [ ] Android WebView (via Flutter) renders the PDF page
- [ ] iOS WebView renders the PDF page
- [ ] Privacy policy follows identical flow
- [ ] `banking_routes` and `vb_routes` privacy routes no longer 404
- [ ] All three modules have a working `termsScreen` route
- [ ] More screen T&C and Privacy buttons use `DynamicApiEndpoints` constants
