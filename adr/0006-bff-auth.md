# ADR-0006: BFF Authentication with httpOnly Cookies and Rotating Refresh Tokens

* **Status:** Accepted
* **Date:** 2026-12-01
* **Authors:** Carlos Vieira
* **Deciders:** Carlos Vieira

## Context
The API is a separate service on another domain. Storing tokens in `localStorage` exposes them to XSS; calling the API from the browser across domains needs CORS and third-party cookies.

## Decision
* The API issues a **15-minute JWT access token** (HS256) and a **7-day opaque refresh token**.
* The **Next.js app is a Backend-for-Frontend**: it receives the tokens in Server Actions and stores them in `httpOnly; Secure; SameSite=Lax` cookies. The browser never talks to the API.
* Refresh tokens are stored hashed (SHA-256), **rotated** on every use, and grouped in a family; reuse of a rotated token revokes the family (theft detection).
* Passwords use **argon2id**. Auth endpoints are rate limited.

## Alternatives Considered

### Alternative 1: Auth.js / NextAuth in the web app
* **Pros:** Less code.
* **Cons:** Puts identity in the UI tier; API would need to trust Next's session format.

### Alternative 2: Hosted identity (Clerk, Auth0, Cognito)
* **Pros:** MFA, social login, compliance out of the box — the right call for a real bank.
* **Cons:** Hides the concepts this project is meant to demonstrate; vendor lock-in.

## Consequences

### Positive (Pros)
* Tokens are unreachable by browser JS; CORS stays closed on the API.
* Stateless access-token verification on the API; revocable sessions through refresh tokens.

### Negative / Neutral (Cons & Technical Debt)
* Access tokens can't be revoked before they expire (≤ 15 min exposure).
* The BFF must implement transparent refresh.

## Compliance & Validation
* Integration tests for rotation and reuse detection; E2E covers login/logout.
