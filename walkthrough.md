# Security Summary

**Reviewed Files**: 22 (server routes, AI/Firebase/Maps services, validation utilities, Firestore rules, frontend pages, and configuration files)
**Issues Resolved**: 5

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| CORS & Security Headers | `server.ts` | 209–231 | API responses had no explicit cross-origin allowlist or baseline defensive headers (`X-Content-Type-Options`, `Referrer-Policy`). | Medium | Fixed | Added `ALLOWED_ORIGINS` exact-origin allowlist check, `Vary: Origin`, `X-Content-Type-Options: nosniff`, and `Referrer-Policy: strict-origin-when-cross-origin` while preserving iframe compatibility (`X-Frame-Options` intentionally omitted). |
| Unbounded Rate-Limit Store | `server.ts` | 143–167 | In-memory IP rate-limit buckets could grow indefinitely across distinct client IPs without eviction. | Medium | Fixed | Added expired-bucket pruning and a hard 2,000-entry eviction cap inside `checkRateLimit`. |
| Unhandled Markdown Fences in JSON Parsing | `server.ts`, `src/services/safetyAssistantService.ts`, `src/services/partnerMatchingService.ts` | 893, 784 | Direct `JSON.parse` calls on model text could throw on fenced responses and break downstream UI rendering. | Low | Fixed | Centralized parsing onto `safeParseJson` (`src/services/tripPlannerService.ts:305–317`) and clamped numeric/currency bounds on `/api/ai/budget-insights`. |
| Reverse Geocoding Input Handling | `server.ts` | 243–286 | `/api/maps/geocode` rejected coordinate lookups (`lat`/`lng`), causing GPS address resolution in Travel Safety to fail with `400`. | Medium | Fixed | Added finite latitude (`[-90, 90]`) and longitude (`[-180, 180]`) validation and routed valid coordinate requests to server-side `latlng` geocoding. |
| Email Verification & Password Recovery Flow | `src/services/firebase.ts`, `src/pages/AuthPage.tsx`, `src/pages/ProfileSettingsPage.tsx` | 209–256 | Cloud sync rules require `email_verified == true`, yet email/password users lacked verification trigger/resend UI and self-service password reset. | Medium | Fixed | Triggered `sendEmailVerification` upon registration, added `resetPassword` and `resendVerificationEmail`, and surfaced corresponding UI flows in Auth and Profile Settings. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & Secrets | `server.ts`, `.env.example` | `GEMINI_API_KEY` and server geocoding keys are read strictly from `process.env`; no secret keys are hardcoded or sent in browser bundles. |
| Log Redaction | `src/services/tripPlannerService.ts` | `sanitizeGeminiErrorForLog` strips `AIza...` keys, `Bearer ...` tokens, and `?key=` query strings before structured logging. |
| Firestore Access Control | `firestore.rules` | Enforces authenticated ownership (`request.auth.uid`), verified-email gate (`email_verified == true`), group membership checks, blocklist checks, and field-length bounds across all collections. |
| Input Validation & XSS Safety | `src/utils/validation.ts`, `src/utils/booking.ts` | Zero usage of `dangerouslySetInnerHTML`, `innerHTML`, `eval`, or `new Function`; trip, expense, booking, and partner URLs validate lengths and reject unsafe non-HTTPS schemes. |
| Request Timeouts & Concurrency | `server.ts`, `src/services/tripPlannerService.ts` | Outbound Gemini and Geocoding calls enforce timeouts (`45s` / `10s`) and client UI forms guard against duplicate concurrent submissions. |

## PoC Verification

### Unbounded Rate-Limit Store & Reverse Geocoding Validation
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Coordinate Bounds & Unbounded Map Growth |
| Impact | Medium |
| Affected File | `server.ts:143-167`, `server.ts:243-286` |
| Test Scenario | `GET /api/maps/geocode?lat=12.9716&lng=77.5946` and invalid `GET /api/maps/geocode?lat=999&lng=77.59` |

#### How It Was Fixed
`server.ts` now validates `lat` and `lng` as finite numbers within valid geographic bounds (`[-90, 90]` and `[-180, 180]`) before constructing the upstream Google Geocoding URL via `URL.searchParams.set`, rejecting out-of-range coordinates with HTTP `400`. In parallel, `checkRateLimit` prunes expired buckets and caps the map at 2,000 keys.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request enters `app.get('/api/maps/geocode', ...)` at `server.ts:243`. | Query parameters extracted and `address` truncated to 160 chars. |
| 2 | `isReverseLookup` at `server.ts:248-255` checks `Number.isFinite(lat/lng)` and range `[-90, 90]` / `[-180, 180]`. | Out-of-range `lat=999` fails check and returns HTTP `400` at `server.ts:258`; valid `12.9716, 77.5946` proceeds. |
| 3 | Upstream URL constructed via `url.searchParams.set('latlng', ...)` at `server.ts:278-285` with `AbortSignal.timeout(10000)`. | **Handled Safely** |

#### Conclusion
**Fix Verified** — Invalid coordinate payloads are blocked at input validation and valid GPS lookups execute server-side without exposing server keys or hanging upstream sockets.

### Structured Log Redaction & CORS Origin Allowlist
#### Summary
| Field | Value |
|---|---|
| Issue Type | Potential Credential Exposure in Logs / Permissive Origin Headers |
| Impact | Medium |
| Affected File | `src/services/tripPlannerService.ts:197-232`, `server.ts:209-231` |
| Test Scenario | Error containing `AIza...`, `Bearer ...`, and `?key=...`; cross-origin request with arbitrary `Origin` header |

#### How It Was Fixed
`sanitizeGeminiErrorForLog` applies regex redaction over error strings before structured server logging, and `server.ts` only reflects `Access-Control-Allow-Origin` when `req.headers.origin` matches a comma-separated entry in `ALLOWED_ORIGINS`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Error enters `sanitizeGeminiErrorForLog(err)` (`tripPlannerService.ts:197`). | Regex passes (`lines 221-225`) replace keys and Bearer tokens with `[REDACTED_KEY]` / `[REDACTED]`. |
| 2 | Cross-origin browser request arrives at Express middleware (`server.ts:214`). | `allowedOrigins.includes(origin)` evaluates false for unlisted origins; no wildcard `*` header is emitted. |
| 3 | Final result | **Handled Safely** |

#### Conclusion
**Fix Verified** — Unlisted origins never receive permissive CORS headers and error logs redact key/token patterns.
