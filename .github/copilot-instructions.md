# Copilot Instructions for Service Manager

## 📋 Project Overview

This is a **Next.js 16** application for FDH Bank service management. The application provides:
- **GraphQL API** (GraphQL Yoga) for admin and mobile clients
- **Prisma ORM** for PostgreSQL database access
- **Server-Sent Events (SSE)** for real-time monitoring
- **WebAuthn** for secure authentication
- **MinIO** for object storage
- **Redis** for caching and pub/sub
- **React 19** with TypeScript and Tailwind CSS for UI

## 🏗️ Project Structure

### Core Directories
- **`/app`** - Next.js App Router pages and API routes
  - `(auth)` - Authentication pages (login, forgot password)
  - `(dashboard)` - Dashboard and main application pages
  - `api/` - API routes including GraphQL endpoints
- **`/components`** - React components using shadcn/ui
  - `ui/` - Base UI components (buttons, forms, tables)
  - Feature-specific components (auth, wallet, dashboard, etc.)
- **`/lib`** - Core utilities and services
  - `graphql/` - GraphQL schema, resolvers, and types
  - `services/` - Business logic and external service integrations
  - `db/` - Database utilities
  - `auth/` - Authentication helpers
  - `storage/` - MinIO storage utilities
  - `redis/` - Redis client and utilities
- **`/prisma`** - Database schema and migrations
  - `schema/` - Modular schema files
  - `seed/` - Database seed scripts
- **`/types`** - TypeScript type definitions
- **`/scripts`** - Build and utility scripts

### Key Files
- `package.json` - Dependencies and npm scripts
- `tsconfig.json` - TypeScript configuration
- `eslint.config.mjs` - ESLint configuration (Next.js standards)
- `next.config.ts` - Next.js configuration
- `docker-compose.dev.yml` - Local development services
- `README_DOCS.md` - Architecture and documentation guide

## 🔧 Development Workflow

### Environment Setup

1. **Copy environment file**:
   ```bash
   cp .env.local .env
   ```
   
2. **Install dependencies**:
   ```bash
   npm install
   ```

3. **Generate Prisma client**:
   ```bash
   npm run prisma:generate
   ```

4. **Start development server**:
   ```bash
   npm run dev
   ```
   Application runs on `http://localhost:3000`

### Development Commands

- `npm run dev` - Start Next.js development server
- `npm run dev:clean` - Clean rebuild with Prisma regeneration
- `npm run build` - Build for production
- `npm run lint` - Run ESLint
- `npm run prisma:generate` - Generate Prisma client
- `npm run prisma:merge` - Merge modular Prisma schemas
- `npm run db:push` - Push schema changes to database
- `npm run docs:generate` - Generate TypeDoc documentation
- `npm run seed:admin` - Seed admin user
- `npm run seed:all` - Seed all data

### Docker Services

All services can be started with Docker Compose:
```bash
docker compose up
# or for development override:
docker compose -f docker-compose.yml -f docker-compose.dev.yml up
```

Services include:
- PostgreSQL (port 5432)
- Redis (port 6379)
- MinIO (ports 9000 API, 9001 console)
- MailHog (ports 1025 SMTP, 8025 Web UI - email testing, optional)

## 📝 Code Standards

### TypeScript
- **Strict mode enabled** - All TypeScript strict checks are on
- **Path aliases**: Use `@/` for root-level imports (e.g., `@/lib/db`)
- **Type safety**: Prefer interfaces over types where appropriate
- Follow existing patterns in the codebase

### Documentation
Use TSDoc format for all functions and classes:
```typescript
/**
 * Description of what the function does
 *
 * @param paramName - Description of parameter
 * @returns Description of return value
 * @throws {ErrorType} Description of when error is thrown
 *
 * @example
 * ```typescript
 * const result = myFunction('input');
 * ```
 */
```

### GraphQL
- **Schema-first approach**: Define types in GraphQL schema
- **Resolvers**: Implement in `lib/graphql/resolvers/`
- **Type generation**: Prisma types are used for GraphQL types
- **Endpoints**:
  - Admin: `/api/graphql`
  - Mobile: `/api/mobile/graphql`

### React Components
- **Functional components** with TypeScript
- **shadcn/ui** for base components
- **Tailwind CSS** for styling
- Follow existing component patterns
- Use React 19 features (Server Components where appropriate)

### Database
- **Prisma schema** is modular (in `prisma/schema/`)
- `npm run prisma:merge` is run automatically before `npm run db:push` and `npm run prisma:generate` via npm pre-hooks; run it manually only if you're directly editing the merged `schema.prisma` file or using Prisma commands outside these scripts
- Use migrations for schema changes
- Follow existing model naming conventions

### Linting & Formatting
- ESLint configuration follows Next.js standards
- Run `npm run lint` before committing
- Fix linting issues before submitting PRs

## 🚦 Testing

Currently, this project does not have a formal test suite. When adding tests:
- Follow Next.js testing best practices
- Use Jest or Vitest for unit tests
- Use React Testing Library for component tests
- Place test files next to source files with `.test.ts` or `.spec.ts` extensions

## 🔐 Security

- **Never commit** `.env` files with real secrets
- Use environment variables for all sensitive data
- **WebAuthn** is used for secure authentication
- JWT tokens expire in 24 hours (configurable)
- Follow security best practices for API endpoints

## 🎯 Common Tasks

### Adding a New Page
1. Create page file in `/app/(dashboard)/[page-name]/page.tsx`
2. Follow existing page structure and layout patterns
3. Use Server Components by default, Client Components when needed

### Adding a New API Route
1. Create route in `/app/api/[route-name]/route.ts`
2. Export named functions: `GET`, `POST`, `PUT`, `DELETE`
3. Use Next.js request/response types

### Adding a GraphQL Resolver
1. Define schema in `lib/graphql/schema/`
2. Create resolver in `lib/graphql/resolvers/`
3. Register in appropriate schema file

### Database Changes
1. Modify schema files in `prisma/schema/`
2. (Optional) Run `npm run prisma:merge` manually — this also runs automatically before `npm run db:push` and `npm run prisma:generate`
3. Run `npm run db:push` (development) or create migration (production)
4. Run `npm run prisma:generate` to update client

### Adding UI Components
1. Use shadcn/ui components from `/components/ui/`
2. Create feature-specific components in appropriate subdirectory
3. Follow Tailwind CSS conventions
4. Ensure responsive design

## 📚 Additional Resources

- [Next.js Documentation](https://nextjs.org/docs)
- [Prisma Documentation](https://www.prisma.io/docs)
- [GraphQL Yoga Documentation](https://the-guild.dev/graphql/yoga-server)
- [shadcn/ui Documentation](https://ui.shadcn.com)
- Project API docs: `npm run docs:generate && npm run docs:serve`

## 🔍 Code Review Expectations

When submitting PRs:
- Ensure all linting passes (`npm run lint`)
- Build succeeds (`npm run build`)
- Code follows existing patterns and conventions
- TSDoc comments for new functions/classes
- No console.log statements in production code
- Proper error handling
- Type safety maintained throughout
- Environment variables documented if added

## ⚠️ Important Notes

- This is a banking/financial application - security is paramount
- Always validate user input
- Sanitize data before database operations
- Use Prisma's built-in SQL injection protection
- Implement proper authorization checks
- Log security-relevant events
- Handle errors gracefully without exposing sensitive information


## Code Search and Retrieval
- ALWAYS use the global `codebase` command for codebase indexing and retrieval to navigate and understand the codebase.
- **USAGE:** `codebase find "<query>"` for searching, `codebase index` for updating the index.
- **PROHIBITED:** DO NOT use `grep` or standard search tools for looking through the code.
- **CRITICAL:** If no results are found in the index, you MUST ask the user for a way forward.
- The index is automatically scoped to the current project and branch.

