# FDH Bank Backend API Documentation

Welcome to the FDH Bank backend API documentation. This documentation is automatically generated from the TypeScript source code.

## 🏗️ Architecture

This is a **Next.js 16** application with:
- **GraphQL API** (GraphQL Yoga) for both admin and mobile clients
- **Prisma ORM** for PostgreSQL database access
- **TypeScript** for type safety
- **Server-Sent Events (SSE)** for real-time monitoring
- **WebAuthn** for secure authentication

## 📚 Key Areas

### GraphQL API
- **Admin Endpoint**: `/api/graphql` - Full admin functionality
- **Mobile Endpoint**: `/api/mobile/graphql` - Mobile app API
- **Schema**: Comprehensive type definitions for all operations

### API Routes
- RESTful endpoints for specific functionality
- File uploads, authentication, webhooks
- Server-Sent Events for monitoring

### Components
- React components using shadcn/ui
- Custom DataTable with translations
- Form components and layouts

### Utilities
- Helper functions and constants
- GraphQL utilities and resolvers
- Database utilities and migrations

## 🔍 Navigation

Use the sidebar to explore:
- **Modules**: Browse by file/module
- **Classes**: Object-oriented components
- **Interfaces**: TypeScript type definitions
- **Functions**: Utility and helper functions

## 📖 Code Documentation Standards

All code should be documented using TSDoc format:

\`\`\`typescript
/**
 * Description of what the function does
 *
 * @param paramName - Description of parameter
 * @returns Description of return value
 * @throws {ErrorType} Description of when error is thrown
 *
 * @example
 * \`\`\`typescript
 * const result = myFunction('input');
 * \`\`\`
 */
export function myFunction(paramName: string): ReturnType {
  // Implementation
}
\`\`\`

## 🚀 Generating Documentation

To regenerate this documentation:

\`\`\`bash
npm run docs:generate
\`\`\`

To view documentation locally:

\`\`\`bash
npm run docs:serve
\`\`\`

## 🔗 Related Documentation

- [Mobile UI Design System](../../projects/active/fdh-bank-backend-information/MOBILE_UI_DESIGN_SYSTEM.md)
- [Mobile Preview Implementation](../../projects/active/fdh-bank-backend-information/MOBILE_PREVIEW_IMPLEMENTATION.md)
- [GraphQL Schema Documentation](./docs/graphql/schema.md)
