# Ethio One authentication design

Status: backend routes support password registration/login, OTP verification/resend, refresh rotation, logout, email/SMS password recovery, and authenticated secondary-contact verification. Access tokens now carry a database session ID. The shared session guard is applied to the protected account, subscription, admin, wallet, earn, social, Telegram-link, lottery-admin, and Payo order routes; logout, refresh rotation, password reset, and account suspension therefore revoke access immediately across these guarded routes. Email/phone sign-in requires the matching contact to be verified. Web and mobile clients are wired to the API; the mobile account exposes independent email/phone verification actions. Authentication remains gated behind `AUTH_ENABLED=true`; do not enable it until production secrets, delivery providers, database-backed integration tests, and live delivery checks are complete. Passkeys, device management, recovery codes, and OIDC are not implemented yet.

## Goals
- One Ethio ID for the platform; default account type is `member`.
- Support both email and SMS as first-class verification and recovery channels.
- Accept a verified email address, an international phone number (E.164), or both.
- Let the user choose which available channel receives a verification code; offer the other channel as a fallback.
- If both contacts are supplied, record verification timestamps independently. The account activates after the selected initial channel is verified; the other contact can then be verified from the authenticated account using a separate OTP.
- Keep every new account in `pending_verification` until the required contact ownership check succeeds.
- Never trust client-supplied account roles, verification flags, status, or account type.
- Keep the delivery provider replaceable; do not bind identity records to one SMS/email vendor.

## Proposed API contract
- `POST /api/v1/auth/register` — implemented; validates input, hashes the password with bcryptjs cost 12, creates a pending account, and issues a five-minute OTP for the selected channel.
- `POST /api/v1/auth/verify` — implemented; verifies a challenge and marks only the matching contact method as verified.
- `POST /api/v1/auth/verification/resend` — issue a fresh challenge for an already registered, unverified contact, subject to strict rate limits.
- `POST /api/v1/auth/login` — implemented; verifies password/account status and issues a 15-minute access token plus a refresh credential.
- `POST /api/v1/auth/refresh` — implemented; rotates refresh credentials and revokes the token family if a rotated token is reused.
- `POST /api/v1/auth/logout` — implemented; revokes the supplied refresh credential.
- `POST /api/v1/auth/password/forgot` and `POST /api/v1/auth/password/reset` — implemented for a previously verified email or phone channel; reset delivery uses the matching provider.
- `POST /api/v1/auth/verification/resend` — implemented for an unverified contact on a pending account, with a 60-second resend cooldown.
- `POST /api/v1/auth/contacts/verification/start` — implemented in the pending branch; requires a valid access token, reads the destination only from the signed-in user's saved profile, and sends a five-minute OTP to an unverified contact.
- `POST /api/v1/auth/contacts/verification/confirm` — implemented in the pending branch; requires a valid access token, checks the matching channel's OTP with attempt limits, and marks only that contact verified.
- `GET /api/v1/auth/me` — implemented; returns the authenticated user's safe profile, never password hashes or challenge data.

The router is mounted but returns HTTP 503 unless `AUTH_ENABLED=true`, `AUTH_CHALLENGE_PEPPER`, and `ACCESS_TOKEN_SECRET` are configured. Provider credentials are also required for real OTP delivery. Keep the feature gate off until both delivery providers have been verified.

## Data and credential handling
- Store passwords only as Argon2id hashes; bcrypt is the approved fallback. The current security helper uses bcryptjs with cost factor 12 and rejects passwords over bcrypt's 72-byte input limit. Never store plaintext passwords.
- Store OTP/reset challenge digests, never plaintext codes. The security helper creates cryptographically random six-digit codes and HMAC-SHA256 challenge digests using a separately configured `AUTH_CHALLENGE_PEPPER` (minimum 32 characters). Use one-time use, short expiry, attempt limits, and invalidation after success.
- Bind each challenge to one user, one destination, one purpose, and one channel (`email` or `sms`); never accept a code issued for one channel as proof of another.
- Normalize phone numbers to E.164 before uniqueness checks. Normalize email consistently before storage and comparison.
- Do not log passwords, OTPs, authorization headers, refresh tokens, full contact details, or identity documents.
- Keep refresh tokens hashed at rest using SHA-256, rotate on use, and support revocation by session/device. Opaque refresh tokens are generated with a cryptographically secure random generator. Each 15-minute access token includes its session UUID; authenticated profile and secondary-contact routes verify that the session remains unrevoked, unexpired, and attached to an active account.
- Keep secrets only in Render secret environment settings; never commit them or expose them to mobile builds.

## Abuse and session protections
- The API currently applies a shared per-IP limit of 15 authentication requests per 15 minutes. OTP challenges additionally enforce up to five attempts and a five-minute expiry; resend and recovery sends have a 60-second per-account cooldown.
- Migration `024_auth_rate_limits.sql` adds Postgres-backed HMAC-digested counters scoped to action + client IP + identifier for registration, login, verification, resend, and recovery. It does not store raw identifiers or IP addresses and avoids account-wide lockouts. Apply and verify this migration before enabling authentication; monitor table growth and schedule retention cleanup.
- Use generic login and recovery errors so responses do not reveal whether an account exists.
- Browser-cookie transport is implemented behind `AUTH_COOKIE_MODE=true`: host-only `__Host-` Secure/HttpOnly access and refresh cookies, a CSRF double-submit token for unsafe requests, strict configured-Origin checks, and credentialed CORS. The sign-in page, dashboard, shared ETHIO ID client, Social, Wallet, Staff and Moderation pages now use the cookie transport when enabled. Earn, Finance, Admin and Lottery Admin pages still need migration to call `/auth/csrf`, use `credentials: 'include'`, and send `X-CSRF-Token`; do not enable this flag until every client migration and browser E2E tests pass. Never broaden cookies to the shared `.onrender.com` parent domain.
- For native mobile clients, store refresh credentials in OS-protected secure storage; never AsyncStorage/plain preferences. The Expo client currently uses `expo-secure-store`.
- Validate request bodies with strict schemas, size limits, and allowlisted fields.
- Enforce authorization on the server for every protected resource; a UI-hidden button is not access control.

## Verification and account lifecycle
- A verified email does not imply a verified phone, and vice versa; record each timestamp separately.
- If a user supplies both contacts, support verifying either first and the other later; do not silently mark both verified after one OTP.
- Do not set `active` until the configured policy is satisfied.
- Do not accept roles, KYC state, wallet balances, or privileges from registration payloads.
- KYC/Fayda checks are separate workflows and must use approved integrations and explicit consent.
- Keep an audit trail for security-sensitive events without storing secrets or excessive personal data.

## Required tests before enabling routes
- Duplicate email/phone/username and normalization collisions.
- Invalid input, weak passwords, and malformed request bodies.
- Correct/incorrect/expired/replayed OTP and reset challenges for both channels.
- A code issued by SMS cannot verify email, and an email code cannot verify a phone.
- Resend cooldowns, rate limits, provider failures, and anti-enumeration response consistency.
- Pending, active, suspended, and revoked-account behavior.
- Password hash verification; refresh rotation and replay detection.
- Session expiry, immediate access-token rejection after logout/revocation/password reset across guarded APIs, refresh rotation/reuse, browser cookie/CSRF client rollout, and secure-storage integration (mobile).
- Database failure behavior, transaction rollback, and concurrent registration races.

## External provider dependencies still required
- The product decision is set: both email OTP and SMS OTP must be supported.
- Email adapter supports Brevo, Resend, and Gmail SMTP fallback. SMS adapter uses SMSHub for Ethiopian numbers. The actual configured provider and sender approval status must be verified in the hosting environment; repository configuration alone does not prove delivery readiness.
- Provider adapter modules are in `server/providers/`. Configure the selected email provider credentials, `SMSHUB_API_KEY`, `AUTH_CHALLENGE_PEPPER`, `ACCESS_TOKEN_SECRET`, and `AUTH_ENABLED` only in Render secret environment settings; never place them in source code or mobile builds. Do not enable public registration until automated route-level and live provider/database end-to-end tests pass.
- Do not send real OTPs or enable account creation until both required delivery paths are configured and end-to-end delivery is verified.
