# Security & Architecture Implementation Summary

### 1. Authentication & Authorization
* Implemented authentication and role-based access control (RBAC).
* Wrapped all GraphQL resolvers with `requireAuth` or `requireRole` middleware/guards to enforce access policies.

### 2. Seller Ownership (Access Control)
* Enforced tenant/seller data isolation by extracting `sellerId` directly from the authenticated context (`authContext`) rather than trusting client-supplied IDs when querying seller items.

### 3. Input Validation
* Implemented a common request body validator (`validateReqBody`) to enforce required fields, data types, and payload structure across endpoints.
* Created a dedicated order creation validator (`validateNewOrder`) to enforce domain-specific business rules and field constraints.

### 4. Database Queries & Injection Prevention
* Used parameterized query variables for all database queries to prevent SQL/NoSQL injection.
* Added recursive request body sanitization to block dangerous keys (`__proto__`, `constructor`, `prototype`), HTML/script tags, and query injection operators.

### 5. Webhook Signature Verification
* Implemented webhook verification that validates the request timestamp to prevent replay attacks.
* Strips the `sha256=` prefix from the incoming signature header and verifies it against an HMAC digest generated from the webhook body and the known carrier secret key.

### 6. API Rate Limiting
* Configured API rate limiting using `express-rate-limit` to protect endpoints against brute-force attempts and traffic abuse.

### 7. Error Handling
* Created a centralized error-handling middleware that returns a consistent, structured error response for known operational errors and defaults to a generic `500 Internal Server Error` for unexpected failures.
* Implemented custom error utilities (`app.errors`) that throw formatted `GraphQLError` instances for GraphQL resolvers, alongside a dedicated `HttpError` class for REST endpoints.

### 8. Environment, Secrets & Tooling Configuration
* Configured an environment loader (`env`) that reads sensitive credentials from dedicated secret files and exposes validated configuration variables to the application.
* Configured ESLint for code quality and security rules, and set up Vite configurations for testing and development proxying.
