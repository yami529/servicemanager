import '@testing-library/jest-dom'
import { vi } from 'vitest'

// Vitest does not auto-load .env/.env.local the way Next.js does at runtime,
// so process.env.JWT_SECRET is genuinely unset under the test runner even
// though it's configured for real dev/prod. lib/auth/jwt-secret.ts now
// throws at import time when it's missing (by design, to fail loudly instead
// of silently falling back to an insecure default), so any test that
// exercises the real getJwtSecret()/jwt sign-verify path (not a mocked one)
// needs a value present. This fallback only fires when the env truly has
// none set - it never overrides a real JWT_SECRET.
if (!process.env.JWT_SECRET) {
  process.env.JWT_SECRET = 'test-jwt-secret-do-not-use-in-production'
}

// Mock next/navigation
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
  }),
  usePathname: () => '',
  useSearchParams: () => new URLSearchParams(),
}))

// Mock next/image
vi.mock('next/image', () => ({
  default: ({ src, alt, ...props }: any) => {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt={alt} {...props} />
  },
}))
