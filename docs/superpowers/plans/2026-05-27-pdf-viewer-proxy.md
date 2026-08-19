# PDF Viewer Proxy Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Terms & Conditions and Privacy Policy PDFs render correctly on Android by serving HTML+PDF.js from the generic file proxy, and fix all broken/missing document routes in the Flutter mobile app.

**Architecture:** The generic file proxy `/api/files/[bucket]/[filename]` detects PDF requests and returns an HTML page embedding PDF.js; raw bytes are available via `?raw=true`. The specific `/api/terms/latest` and `/api/privacy/latest` routes become thin redirects to the proxy. The Flutter app gets centralised URL constants and consistent named routes across all three modules.

**Tech Stack:** Next.js 15 (App Router), TypeScript, pdfjs-dist 4.x (legacy UMD build), Vitest, Flutter/Dart, GetX

---

## File Map

### Backend (`fdh-bank-backend`)

| File | Action | Responsibility |
|---|---|---|
| `public/pdfjs/pdf.min.js` | Create | PDF.js UMD library (static asset) |
| `public/pdfjs/pdf.worker.min.js` | Create | PDF.js rendering worker (static asset) |
| `lib/utils/pdf-viewer.ts` | Create | `createPdfViewerResponse()` — generates HTML+PDF.js NextResponse |
| `__tests__/lib/utils/pdf-viewer.test.ts` | Create | Tests for pdf-viewer utility |
| `app/api/files/[bucket]/[filename]/route.ts` | Modify | Add PDF viewer branch; `?raw=true` bypass |
| `__tests__/app/api/files/route.test.ts` | Create | Tests for file proxy PDF detection |
| `app/api/terms/latest/route.ts` | Modify | Replace stream with redirect to file proxy |
| `app/api/privacy/latest/route.ts` | Modify | Replace stream with redirect to file proxy |
| `__tests__/app/api/terms-latest.test.ts` | Create | Tests for terms redirect |

### Mobile (`fhdmobile`)

| File | Action | Responsibility |
|---|---|---|
| `lib/dynamic/services/api_endpoints.dart` | Modify | Add `termsAndConditions` and `privacyPolicy` URL constants |
| `lib/routes/wallet_routes.dart` | Modify | Add `termsScreen` route; update privacy URL to use constant |
| `lib/routes/banking_routes.dart` | Modify | Add `termsScreen` route; fix broken privacy URL |
| `lib/routes/vb_routes.dart` | Modify | Add `termsScreen` route; fix broken privacy URL |
| `lib/common/landing/more_screen.dart` | Modify | Use `DynamicApiEndpoints` constants instead of inline strings |

---

## Task 1: Install PDF.js static assets

**Files:**
- Create: `public/pdfjs/pdf.min.js`
- Create: `public/pdfjs/pdf.worker.min.js`

**Working directory:** `fdh-bank-backend`

- [ ] **Step 1: Install pdfjs-dist as dev dependency**

```bash
npm install pdfjs-dist@4.4.168 --save-dev
```

Expected output: `added 1 package` (pdfjs-dist has no runtime deps)

- [ ] **Step 2: Copy legacy UMD build files to public/**

```bash
mkdir -p public/pdfjs
cp node_modules/pdfjs-dist/legacy/build/pdf.min.js public/pdfjs/pdf.min.js
cp node_modules/pdfjs-dist/legacy/build/pdf.worker.min.js public/pdfjs/pdf.worker.min.js
```

Verify:
```bash
ls -lh public/pdfjs/
```
Expected: two files, each ~400–900 KB.

- [ ] **Step 3: Commit**

```bash
git add public/pdfjs/ package.json package-lock.json
git commit -m "chore: add PDF.js 4.4.168 legacy build as static assets"
```

---

## Task 2: Create pdf-viewer utility (TDD)

**Files:**
- Create: `__tests__/lib/utils/pdf-viewer.test.ts`
- Create: `lib/utils/pdf-viewer.ts`

- [ ] **Step 1: Write the failing tests**

Create `__tests__/lib/utils/pdf-viewer.test.ts`:

```typescript
import { describe, it, expect } from 'vitest'
import { createPdfViewerResponse } from '@/lib/utils/pdf-viewer'

describe('createPdfViewerResponse', () => {
  it('returns text/html content type', async () => {
    const response = createPdfViewerResponse('/api/files/terms/file.pdf?raw=true', 'file.pdf')
    expect(response.headers.get('Content-Type')).toBe('text/html; charset=utf-8')
  })

  it('embeds the raw PDF url in the rendered HTML', async () => {
    const rawUrl = '/api/files/terms-and-conditions/123-terms.pdf?raw=true'
    const response = createPdfViewerResponse(rawUrl, '123-terms.pdf')
    const html = await response.text()
    expect(html).toContain(rawUrl)
  })

  it('loads pdf.js from /pdfjs/pdf.min.js', async () => {
    const response = createPdfViewerResponse('/api/files/terms/file.pdf?raw=true', 'file.pdf')
    const html = await response.text()
    expect(html).toContain('/pdfjs/pdf.min.js')
  })

  it('sets workerSrc to /pdfjs/pdf.worker.min.js', async () => {
    const response = createPdfViewerResponse('/api/files/terms/file.pdf?raw=true', 'file.pdf')
    const html = await response.text()
    expect(html).toContain('/pdfjs/pdf.worker.min.js')
  })

  it('sets Cache-Control to no-store', async () => {
    const response = createPdfViewerResponse('/api/files/terms/file.pdf?raw=true', 'file.pdf')
    expect(response.headers.get('Cache-Control')).toBe('no-store')
  })

  it('escapes single quotes in filename to prevent XSS', async () => {
    const response = createPdfViewerResponse('/safe-url', `it's a file.pdf`)
    const html = await response.text()
    expect(html).not.toContain(`it's a file`)
  })
})
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
npx vitest run __tests__/lib/utils/pdf-viewer.test.ts
```

Expected: all fail with `Cannot find module '@/lib/utils/pdf-viewer'`

- [ ] **Step 3: Implement pdf-viewer utility**

Create `lib/utils/pdf-viewer.ts`:

```typescript
import { NextResponse } from "next/server";

export function createPdfViewerResponse(rawPdfUrl: string, filename: string): NextResponse {
    const safeFilename = filename.replace(/'/g, "&#39;").replace(/"/g, "&quot;");
    const safeUrl = JSON.stringify(rawPdfUrl); // JSON.stringify adds quotes and escapes

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, user-scalable=yes">
  <title>${safeFilename}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { background: #525659; min-height: 100vh; display: flex; flex-direction: column; align-items: center; padding: 12px 0; }
    #loading { color: #fff; font-family: sans-serif; font-size: 14px; padding: 40px; }
    #error { color: #ff6b6b; font-family: sans-serif; font-size: 14px; padding: 20px; text-align: center; }
    canvas { display: block; max-width: 100%; margin: 6px auto; box-shadow: 0 2px 8px rgba(0,0,0,0.4); background: #fff; }
  </style>
</head>
<body>
  <div id="loading">Loading document…</div>
  <div id="error" style="display:none"></div>
  <div id="pages"></div>

  <script src="/pdfjs/pdf.min.js"></script>
  <script>
    pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.js';

    var pdfUrl = ${safeUrl};
    var loadingEl = document.getElementById('loading');
    var errorEl = document.getElementById('error');
    var pagesEl = document.getElementById('pages');

    pdfjsLib.getDocument(pdfUrl).promise.then(function(pdf) {
      loadingEl.style.display = 'none';
      var scale = Math.min(1.5, (window.innerWidth - 24) / 595);

      function renderPage(num) {
        pdf.getPage(num).then(function(page) {
          var viewport = page.getViewport({ scale: scale });
          var canvas = document.createElement('canvas');
          var ctx = canvas.getContext('2d');
          canvas.height = viewport.height;
          canvas.width = viewport.width;
          pagesEl.appendChild(canvas);
          page.render({ canvasContext: ctx, viewport: viewport }).promise.then(function() {
            if (num < pdf.numPages) renderPage(num + 1);
          });
        });
      }

      renderPage(1);
    }).catch(function(err) {
      loadingEl.style.display = 'none';
      errorEl.style.display = 'block';
      errorEl.textContent = 'Failed to load document. Please try again.';
      console.error('PDF load error:', err);
    });
  </script>
</body>
</html>`;

    return new NextResponse(html, {
        headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-store",
        },
    });
}
```

- [ ] **Step 4: Run tests to confirm they pass**

```bash
npx vitest run __tests__/lib/utils/pdf-viewer.test.ts
```

Expected: all 6 tests pass.

- [ ] **Step 5: Commit**

```bash
git add lib/utils/pdf-viewer.ts __tests__/lib/utils/pdf-viewer.test.ts
git commit -m "feat: add createPdfViewerResponse utility with PDF.js viewer HTML"
```

---

## Task 3: Modify generic file proxy to serve PDF viewer (TDD)

**Files:**
- Create: `__tests__/app/api/files/route.test.ts`
- Modify: `app/api/files/[bucket]/[filename]/route.ts`

- [ ] **Step 1: Write failing tests**

Create `__tests__/app/api/files/route.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/storage/minio', () => ({
  BUCKETS: {
    TERMS_AND_CONDITIONS: 'terms-and-conditions',
    PRIVACY_POLICY: 'privacy-policy',
    PROFILE_IMAGES: 'profile-images',
    DOCUMENTS: 'documents',
    KYC_DOCUMENTS: 'kyc-documents',
    RECEIPTS: 'receipts',
    ATTACHMENTS: 'attachments',
    BACKUPS: 'backups',
    BANNERS: 'banners',
    REPORTS_EXPORTS: 'reports-exports',
  },
  downloadFile: vi.fn(),
  getFileMetadata: vi.fn(),
}))

vi.mock('@/lib/utils/pdf-viewer', () => ({
  createPdfViewerResponse: vi.fn().mockReturnValue(
    new Response('<html>viewer</html>', {
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    })
  ),
}))

import { GET } from '@/app/api/files/[bucket]/[filename]/route'
import { downloadFile, getFileMetadata } from '@/lib/storage/minio'
import { createPdfViewerResponse } from '@/lib/utils/pdf-viewer'
import { NextRequest } from 'next/server'

function makeRequest(url: string) {
  return new NextRequest(url)
}

function makeParams(bucket: string, filename: string) {
  return { params: Promise.resolve({ bucket, filename }) }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(downloadFile).mockResolvedValue(Buffer.from('fake-bytes'))
  vi.mocked(getFileMetadata).mockResolvedValue({ metaData: {} } as any)
})

describe('GET /api/files/[bucket]/[filename]', () => {
  it('returns HTML viewer for PDF files without ?raw', async () => {
    const req = makeRequest('http://localhost/api/files/terms-and-conditions/doc.pdf')
    await GET(req, makeParams('terms-and-conditions', 'doc.pdf'))
    expect(createPdfViewerResponse).toHaveBeenCalledWith(
      'http://localhost/api/files/terms-and-conditions/doc.pdf?raw=true',
      'doc.pdf'
    )
  })

  it('returns raw PDF bytes when ?raw=true', async () => {
    const req = makeRequest('http://localhost/api/files/terms-and-conditions/doc.pdf?raw=true')
    const response = await GET(req, makeParams('terms-and-conditions', 'doc.pdf'))
    expect(createPdfViewerResponse).not.toHaveBeenCalled()
    expect(response.headers.get('Content-Type')).toBe('application/pdf')
  })

  it('returns raw image bytes for non-PDF files (no viewer)', async () => {
    const req = makeRequest('http://localhost/api/files/profile-images/photo.png')
    const response = await GET(req, makeParams('profile-images', 'photo.png'))
    expect(createPdfViewerResponse).not.toHaveBeenCalled()
    expect(response.headers.get('Content-Type')).toBe('image/png')
  })

  it('returns 400 for an unlisted bucket', async () => {
    const req = makeRequest('http://localhost/api/files/secret-bucket/file.pdf')
    const response = await GET(req, makeParams('secret-bucket', 'file.pdf'))
    expect(response.status).toBe(400)
  })

  it('returns 404 when file does not exist in MinIO', async () => {
    vi.mocked(downloadFile).mockRejectedValue(new Error('NoSuchKey'))
    const req = makeRequest('http://localhost/api/files/terms-and-conditions/missing.pdf?raw=true')
    const response = await GET(req, makeParams('terms-and-conditions', 'missing.pdf'))
    expect(response.status).toBe(404)
  })
})
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
npx vitest run __tests__/app/api/files/route.test.ts
```

Expected: the PDF viewer test fails (`createPdfViewerResponse` not called yet).

- [ ] **Step 3: Update the file proxy route**

Replace the full contents of `app/api/files/[bucket]/[filename]/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { BUCKETS, downloadFile, getFileMetadata } from "@/lib/storage/minio";
import { createPdfViewerResponse } from "@/lib/utils/pdf-viewer";

interface Props {
    params: Promise<{ bucket: string; filename: string }>;
}

export async function GET(request: NextRequest, { params }: Props) {
    try {
        const { bucket, filename } = await params;

        const allowedBuckets = Object.values(BUCKETS) as string[];
        if (!allowedBuckets.includes(bucket)) {
            return new NextResponse("Invalid bucket", { status: 400 });
        }

        try {
            const isPdf = filename.toLowerCase().endsWith(".pdf");
            const wantsRaw = request.nextUrl.searchParams.has("raw");

            if (isPdf && !wantsRaw) {
                const rawUrl = `${request.nextUrl.origin}/api/files/${bucket}/${encodeURIComponent(filename)}?raw=true`;
                return createPdfViewerResponse(rawUrl, filename);
            }

            const fileBuffer = await downloadFile(bucket, filename);
            const metadata = await getFileMetadata(bucket, filename);

            let contentType = "application/octet-stream";
            if (isPdf) contentType = "application/pdf";
            else if (filename.endsWith(".png")) contentType = "image/png";
            else if (filename.endsWith(".jpg") || filename.endsWith(".jpeg")) contentType = "image/jpeg";
            else if (filename.endsWith(".gif")) contentType = "image/gif";
            else if (filename.endsWith(".svg")) contentType = "image/svg+xml";
            else {
                const meta = metadata as any;
                if (meta.contentType) contentType = meta.contentType;
                else if (meta.metaData?.["content-type"]) contentType = meta.metaData["content-type"];
            }

            return new NextResponse(new Uint8Array(fileBuffer), {
                headers: {
                    "Content-Type": contentType,
                    "Cache-Control": "public, max-age=3600",
                    "Content-Length": fileBuffer.length.toString(),
                },
            });
        } catch (error) {
            console.error(`Error serving file from ${bucket}/${filename}:`, error);
            return new NextResponse("File not found", { status: 404 });
        }
    } catch (error) {
        console.error("General file proxy error:", error);
        return new NextResponse("Internal Server Error", { status: 500 });
    }
}
```

- [ ] **Step 4: Run tests to confirm they pass**

```bash
npx vitest run __tests__/app/api/files/route.test.ts
```

Expected: all 5 tests pass.

- [ ] **Step 5: Commit**

```bash
git add app/api/files/[bucket]/[filename]/route.ts __tests__/app/api/files/route.test.ts
git commit -m "feat: serve PDF viewer HTML from file proxy; raw bytes via ?raw=true"
```

---

## Task 4: Convert /api/terms/latest to redirect (TDD)

**Files:**
- Create: `__tests__/app/api/terms-latest.test.ts`
- Modify: `app/api/terms/latest/route.ts`

- [ ] **Step 1: Write failing tests**

Create `__tests__/app/api/terms-latest.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/storage/minio', () => ({
  BUCKETS: { TERMS_AND_CONDITIONS: 'terms-and-conditions' },
  downloadFile: vi.fn(),
}))

import { GET } from '@/app/api/terms/latest/route'
import { downloadFile } from '@/lib/storage/minio'
import { NextRequest } from 'next/server'

beforeEach(() => vi.clearAllMocks())

describe('GET /api/terms/latest', () => {
  it('redirects to the file proxy for the published terms', async () => {
    vi.mocked(downloadFile).mockResolvedValue(
      Buffer.from(JSON.stringify({ publishedId: '123-terms.pdf', publishedAt: '2026-01-01' }))
    )
    const request = new NextRequest('http://localhost/api/terms/latest')
    const response = await GET(request)
    expect(response.status).toBe(302)
    expect(response.headers.get('Location')).toBe(
      'http://localhost/api/files/terms-and-conditions/123-terms.pdf'
    )
  })

  it('returns 404 when publishedId is null in manifest', async () => {
    vi.mocked(downloadFile).mockResolvedValue(
      Buffer.from(JSON.stringify({ publishedId: null, history: [] }))
    )
    const request = new NextRequest('http://localhost/api/terms/latest')
    const response = await GET(request)
    expect(response.status).toBe(404)
  })

  it('returns 404 when manifest does not exist', async () => {
    vi.mocked(downloadFile).mockRejectedValue(new Error('NoSuchKey'))
    const request = new NextRequest('http://localhost/api/terms/latest')
    const response = await GET(request)
    expect(response.status).toBe(404)
  })

  it('URL-encodes the publishedId in the redirect location', async () => {
    vi.mocked(downloadFile).mockResolvedValue(
      Buffer.from(JSON.stringify({ publishedId: '123-FDH Terms and Conditions.pdf' }))
    )
    const request = new NextRequest('http://localhost/api/terms/latest')
    const response = await GET(request)
    expect(response.headers.get('Location')).toBe(
      'http://localhost/api/files/terms-and-conditions/123-FDH%20Terms%20and%20Conditions.pdf'
    )
  })
})
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
npx vitest run __tests__/app/api/terms-latest.test.ts
```

Expected: fail — current route returns 200 with PDF bytes, not 302.

- [ ] **Step 3: Replace /api/terms/latest/route.ts**

```typescript
import { NextRequest, NextResponse } from "next/server";
import { BUCKETS, downloadFile } from "@/lib/storage/minio";

export async function GET(request: NextRequest) {
    try {
        const manifestBuffer = await downloadFile(BUCKETS.TERMS_AND_CONDITIONS, "published-manifest.json");
        const manifest = JSON.parse(manifestBuffer.toString());
        const publishedId: string | null = manifest.publishedId ?? null;

        if (!publishedId) {
            return new NextResponse("Latest Terms & Conditions not found", { status: 404 });
        }

        const redirectUrl = new URL(
            `/api/files/${BUCKETS.TERMS_AND_CONDITIONS}/${encodeURIComponent(publishedId)}`,
            request.url
        );

        return NextResponse.redirect(redirectUrl, 302);
    } catch (error) {
        console.error("Error resolving latest terms:", error);
        return new NextResponse("Latest Terms & Conditions not found", { status: 404 });
    }
}
```

- [ ] **Step 4: Run tests to confirm they pass**

```bash
npx vitest run __tests__/app/api/terms-latest.test.ts
```

Expected: all 4 tests pass.

- [ ] **Step 5: Commit**

```bash
git add app/api/terms/latest/route.ts __tests__/app/api/terms-latest.test.ts
git commit -m "feat: /api/terms/latest redirects to file proxy instead of streaming PDF"
```

---

## Task 5: Convert /api/privacy/latest to redirect

**Files:**
- Modify: `app/api/privacy/latest/route.ts`
- Create: `__tests__/app/api/privacy-latest.test.ts`

- [ ] **Step 1: Write failing tests**

Create `__tests__/app/api/privacy-latest.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/storage/minio', () => ({
  BUCKETS: { PRIVACY_POLICY: 'privacy-policy' },
  downloadFile: vi.fn(),
}))

import { GET } from '@/app/api/privacy/latest/route'
import { downloadFile } from '@/lib/storage/minio'
import { NextRequest } from 'next/server'

beforeEach(() => vi.clearAllMocks())

describe('GET /api/privacy/latest', () => {
  it('redirects to the file proxy for the published privacy policy', async () => {
    vi.mocked(downloadFile).mockResolvedValue(
      Buffer.from(JSON.stringify({ publishedId: '456-privacy.pdf', publishedAt: '2026-01-01' }))
    )
    const request = new NextRequest('http://localhost/api/privacy/latest')
    const response = await GET(request)
    expect(response.status).toBe(302)
    expect(response.headers.get('Location')).toBe(
      'http://localhost/api/files/privacy-policy/456-privacy.pdf'
    )
  })

  it('returns 404 when publishedId is null', async () => {
    vi.mocked(downloadFile).mockResolvedValue(
      Buffer.from(JSON.stringify({ publishedId: null }))
    )
    const request = new NextRequest('http://localhost/api/privacy/latest')
    const response = await GET(request)
    expect(response.status).toBe(404)
  })

  it('returns 404 when manifest does not exist', async () => {
    vi.mocked(downloadFile).mockRejectedValue(new Error('NoSuchKey'))
    const request = new NextRequest('http://localhost/api/privacy/latest')
    const response = await GET(request)
    expect(response.status).toBe(404)
  })
})
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
npx vitest run __tests__/app/api/privacy-latest.test.ts
```

Expected: fail — current route streams raw PDF bytes.

- [ ] **Step 3: Replace /api/privacy/latest/route.ts**

```typescript
import { NextRequest, NextResponse } from "next/server";
import { BUCKETS, downloadFile } from "@/lib/storage/minio";

export async function GET(request: NextRequest) {
    try {
        const manifestBuffer = await downloadFile(BUCKETS.PRIVACY_POLICY, "published-manifest.json");
        const manifest = JSON.parse(manifestBuffer.toString());
        const publishedId: string | null = manifest.publishedId ?? null;

        if (!publishedId) {
            return new NextResponse("Latest Privacy Policy not found", { status: 404 });
        }

        const redirectUrl = new URL(
            `/api/files/${BUCKETS.PRIVACY_POLICY}/${encodeURIComponent(publishedId)}`,
            request.url
        );

        return NextResponse.redirect(redirectUrl, 302);
    } catch (error) {
        console.error("Error resolving latest privacy policy:", error);
        return new NextResponse("Latest Privacy Policy not found", { status: 404 });
    }
}
```

- [ ] **Step 4: Run tests to confirm they pass**

```bash
npx vitest run __tests__/app/api/privacy-latest.test.ts
```

Expected: all 3 tests pass.

- [ ] **Step 5: Run the full test suite to check for regressions**

```bash
npx vitest run
```

Expected: all tests pass (no regressions in push notifications, auth, etc.)

- [ ] **Step 6: Commit**

```bash
git add app/api/privacy/latest/route.ts __tests__/app/api/privacy-latest.test.ts
git commit -m "feat: /api/privacy/latest redirects to file proxy instead of streaming PDF"
```

---

## Task 6: Add centralised URL constants in Flutter

**Files:**
- Modify: `lib/dynamic/services/api_endpoints.dart`

**Working directory:** `fhdmobile`

- [ ] **Step 1: Add the two constants**

In `lib/dynamic/services/api_endpoints.dart`, add after the `graphqlStreamEndpoint` line (line 10):

```dart
  static const String termsAndConditions = '$baseUrl/terms/latest';
  static const String privacyPolicy = '$baseUrl/privacy/latest';
```

The block should now read:

```dart
class DynamicApiEndpoints {
  static const String mainDomain = 'https://mobile-banking-v2.abakula.com';
  static const String baseUrl = '$mainDomain/api';
  static const String graphqlEndpoint = '$mainDomain/api/mobile/graphql';
  static const String graphqlStreamEndpoint = '$mainDomain/api/mobile/graphql/stream';
  static const String termsAndConditions = '$baseUrl/terms/latest';
  static const String privacyPolicy = '$baseUrl/privacy/latest';
```

- [ ] **Step 2: Verify no analysis errors**

```bash
dart analyze lib/dynamic/services/api_endpoints.dart
```

Expected: `No issues found!`

- [ ] **Step 3: Commit**

```bash
git add lib/dynamic/services/api_endpoints.dart
git commit -m "feat: add termsAndConditions and privacyPolicy URL constants to DynamicApiEndpoints"
```

---

## Task 7: Fix wallet routes — add termsScreen, update privacy URL

**Files:**
- Modify: `lib/routes/wallet_routes.dart`

- [ ] **Step 1: Add the termsScreen constant**

In `lib/routes/wallet_routes.dart`, at line 654, add `termsScreen` immediately before `privacyScreen`:

```dart
  static const String termsScreen = '/wallet/termsScreen';
  static const String privacyScreen = '/wallet/privacyScreen';
```

- [ ] **Step 2: Add termsScreen GetPage and fix privacyScreen URL**

Find the existing `privacyScreen` GetPage (around line 397–403):

```dart
    GetPage(
      name: WalletRoutes.privacyScreen,
      page: () => WebScreen(
        title: 'Privacy Policy',
        url: '${Environment.apiBaseUrl}/privacy/latest',
      ),
    ),
```

Replace it with:

```dart
    GetPage(
      name: WalletRoutes.termsScreen,
      page: () => WebScreen(
        title: Get.find<LanguageController>().getTranslation('termsAndConditions'),
        url: DynamicApiEndpoints.termsAndConditions,
      ),
    ),
    GetPage(
      name: WalletRoutes.privacyScreen,
      page: () => WebScreen(
        title: Get.find<LanguageController>().getTranslation('privacyPolicy'),
        url: DynamicApiEndpoints.privacyPolicy,
      ),
    ),
```

- [ ] **Step 3: Verify analysis is clean**

```bash
dart analyze lib/routes/wallet_routes.dart
```

Expected: `No issues found!`

- [ ] **Step 4: Commit**

```bash
git add lib/routes/wallet_routes.dart
git commit -m "feat(wallet): add termsScreen route; use DynamicApiEndpoints for privacy URL"
```

---

## Task 8: Fix banking routes — add termsScreen, fix privacy URL

**Files:**
- Modify: `lib/routes/banking_routes.dart`

- [ ] **Step 1: Add the termsScreen constant**

At line 551, add `termsScreen` immediately before `privacyScreen`:

```dart
  static const String termsScreen = '/banking/termsScreen';
  static const String privacyScreen = '/banking/privacyScreen';
```

- [ ] **Step 2: Add termsScreen GetPage and fix privacyScreen URL**

Find the existing `privacyScreen` GetPage (around line 381–387):

```dart
    GetPage(
      name: BankingRoutes.privacyScreen,
      page: () => WebScreen(
        title: Get.find<LanguageController>().getTranslation('privacyPolicy'),
        url: '${DynamicApiEndpoints.mainDomain}/page/privacy-policy',
      ),
    ),
```

Replace it with:

```dart
    GetPage(
      name: BankingRoutes.termsScreen,
      page: () => WebScreen(
        title: Get.find<LanguageController>().getTranslation('termsAndConditions'),
        url: DynamicApiEndpoints.termsAndConditions,
      ),
    ),
    GetPage(
      name: BankingRoutes.privacyScreen,
      page: () => WebScreen(
        title: Get.find<LanguageController>().getTranslation('privacyPolicy'),
        url: DynamicApiEndpoints.privacyPolicy,
      ),
    ),
```

- [ ] **Step 3: Verify analysis is clean**

```bash
dart analyze lib/routes/banking_routes.dart
```

Expected: `No issues found!`

- [ ] **Step 4: Commit**

```bash
git add lib/routes/banking_routes.dart
git commit -m "feat(banking): add termsScreen route; fix privacy URL from broken /page/privacy-policy"
```

---

## Task 9: Fix VB routes — add termsScreen, fix privacy URL

**Files:**
- Modify: `lib/routes/vb_routes.dart`

- [ ] **Step 1: Add the termsScreen constant**

At line 287, add `termsScreen` immediately before `privacyScreen`:

```dart
  static const String termsScreen = '/village-banking/termsScreen';
  static const String privacyScreen = '/village-banking/privacyScreen';
```

- [ ] **Step 2: Add termsScreen GetPage and fix privacyScreen URL**

Find the existing `privacyScreen` GetPage (around line 123–129):

```dart
    GetPage(
      name: VBRoutes.privacyScreen,
      page: () => WebScreen(
        title: Get.find<LanguageController>().getTranslation('privacyPolicy'),
        url: '${DynamicApiEndpoints.mainDomain}/page/privacy-policy',
      ),
    ),
```

Replace it with:

```dart
    GetPage(
      name: VBRoutes.termsScreen,
      page: () => WebScreen(
        title: Get.find<LanguageController>().getTranslation('termsAndConditions'),
        url: DynamicApiEndpoints.termsAndConditions,
      ),
    ),
    GetPage(
      name: VBRoutes.privacyScreen,
      page: () => WebScreen(
        title: Get.find<LanguageController>().getTranslation('privacyPolicy'),
        url: DynamicApiEndpoints.privacyPolicy,
      ),
    ),
```

- [ ] **Step 3: Verify analysis is clean**

```bash
dart analyze lib/routes/vb_routes.dart
```

Expected: `No issues found!`

- [ ] **Step 4: Commit**

```bash
git add lib/routes/vb_routes.dart
git commit -m "feat(vb): add termsScreen route; fix privacy URL from broken /page/privacy-policy"
```

---

## Task 10: Fix more_screen to use centralised URL constants

**Files:**
- Modify: `lib/common/landing/more_screen.dart`

- [ ] **Step 1: Update termsAndConditions URL**

In `_handleNavigation`, find:

```dart
      Get.to(
        () => WebScreen(
          title: lang.getTranslation('termsAndConditions'),
          url: '${Environment.apiBaseUrl}/terms/latest',
        ),
      );
```

Replace with:

```dart
      Get.to(
        () => WebScreen(
          title: lang.getTranslation('termsAndConditions'),
          url: DynamicApiEndpoints.termsAndConditions,
        ),
      );
```

- [ ] **Step 2: Update privacyPolicy URL**

Find:

```dart
      Get.to(
        () => WebScreen(
          title: lang.getTranslation('privacyPolicy'),
          url: '${Environment.apiBaseUrl}/privacy/latest',
        ),
      );
```

Replace with:

```dart
      Get.to(
        () => WebScreen(
          title: lang.getTranslation('privacyPolicy'),
          url: DynamicApiEndpoints.privacyPolicy,
        ),
      );
```

- [ ] **Step 3: Remove the now-unused Environment import if no other references remain**

```bash
grep -n "Environment\." lib/common/landing/more_screen.dart
```

If the grep returns nothing, remove the `import 'package:qrpay/config/environment.dart';` line from the top of the file.

- [ ] **Step 4: Verify analysis is clean**

```bash
dart analyze lib/common/landing/more_screen.dart
```

Expected: `No issues found!`

- [ ] **Step 5: Run full Flutter analysis**

```bash
flutter analyze
```

Expected: no new errors introduced.

- [ ] **Step 6: Commit**

```bash
git add lib/common/landing/more_screen.dart
git commit -m "fix(more-screen): use DynamicApiEndpoints constants for T&C and privacy URLs"
```

---

## Task 11: Smoke test on device

These are manual checks — no automated tests for WebView rendering.

- [ ] **Step 1: Start the backend**

```bash
cd /home/jimmy/projects/projects/active/fdh-bank-backend
npm run dev
```

- [ ] **Step 2: Verify the redirect chain in a browser**

Open: `https://mobile-banking-v2.abakula.com/api/terms/latest`

Expected: Browser follows 302 → opens HTML page showing PDF rendered via PDF.js (not a download prompt, not a blank page).

- [ ] **Step 3: Verify raw access still works**

Open: `https://mobile-banking-v2.abakula.com/api/files/terms-and-conditions/1771244561142-FDH Mobile Terms and Conditions.pdf?raw=true`

Expected: Browser shows or downloads the raw PDF (Content-Type: application/pdf).

- [ ] **Step 4: Run Flutter on an Android device/emulator**

```bash
cd /subsystem/home/jimmykamanga/Documents/Play/fhdmobile
flutter run
```

Navigate to More → Terms & Conditions. Expected: PDF renders page-by-page inside the WebScreen on Android.

Navigate to More → Privacy Policy. Expected: same.

- [ ] **Step 5: Verify on iOS (if device available)**

Same navigation. Expected: PDF renders (was already working; confirm no regression).

- [ ] **Step 6: Verify banking module privacy route no longer 404s**

Navigate into the Banking module → drawer/menu → Privacy Policy. Expected: PDF renders (previously gave blank screen from `/page/privacy-policy` 404).
