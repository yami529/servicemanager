FROM node:20-alpine AS base

# Install dependencies only when needed
FROM base AS deps
WORKDIR /app

# Install OpenSSL for Prisma
RUN apk add --no-cache openssl

# Copy package files
COPY package.json package-lock.json* ./
RUN npm ci

# Rebuild the source code only when needed
FROM base AS builder
WORKDIR /app

# Install OpenSSL for Prisma
RUN apk add --no-cache openssl

COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Generate Prisma Client (dummy URL - no actual connection during build)
RUN DATABASE_URL="postgresql://postgres:Z761HPjTU6li@db:5432/fdh_service_manager" npx prisma generate

# Build Next.js app
RUN npm run build

# Production image, copy all the files and run next
FROM base AS runner
WORKDIR /app

ENV NODE_ENV=production

# Install OpenSSL, postgresql-client for backups, and cloudflared
RUN apk add --no-cache openssl postgresql-client wget && \
  ARCH=$(apk --print-arch) && \
  case "$ARCH" in \
  x86_64) CLOUDFLARED_ARCH="amd64" ;; \
  aarch64) CLOUDFLARED_ARCH="arm64" ;; \
  *) echo "Unsupported architecture: $ARCH" && exit 1 ;; \
  esac && \
  wget -q https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-${CLOUDFLARED_ARCH} -O /usr/local/bin/cloudflared && \
  chmod +x /usr/local/bin/cloudflared && \
  apk del wget

RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

COPY --from=builder /app/public ./public

# Set the correct permission for prerender cache
RUN mkdir .next
RUN chown nextjs:nodejs .next

# Automatically leverage output traces to reduce image size
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

# Copy full node_modules (standalone mode doesn't bundle React 19 properly)
COPY --from=builder --chown=nextjs:nodejs /app/node_modules ./node_modules

# Copy Prisma schema for runtime migrations
COPY --from=builder --chown=nextjs:nodejs /app/prisma ./prisma

# Copy worker scripts and source (needed by start-worker.ts which imports @/lib/...)
COPY --from=builder --chown=nextjs:nodejs /app/scripts ./scripts
COPY --from=builder --chown=nextjs:nodejs /app/lib ./lib
COPY --from=builder --chown=nextjs:nodejs /app/tsconfig.json ./tsconfig.json
COPY --from=builder --chown=nextjs:nodejs /app/instrumentation.ts ./instrumentation.ts
COPY --from=builder --chown=nextjs:nodejs /app/types ./types

# Create backups directory AFTER copying all files with proper permissions
RUN mkdir -p backups && chown -R nextjs:nodejs backups && chmod -R 755 backups

# Copy startup script
COPY --chown=nextjs:nodejs docker/start.sh /app/start.sh
RUN chmod +x /app/start.sh

USER nextjs

EXPOSE 3000

ENV PORT=3000

CMD ["/app/start.sh"]
