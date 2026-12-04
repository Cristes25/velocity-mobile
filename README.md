# velocity

**Offline-first logistics quoting and shipment control for internal teams in Nicaragua.**

Velocity is a cross-platform mobile application (Expo + React Native + TypeScript) that lets freight-forwarding and logistics staff build quotations, control margins, convert accepted quotes into shipments and capture encrypted delivery evidence, all without relying on a stable network connection.

| | |
|---|---|
| **Course** | COP3655 — Cross-Platform Mobile Application Development, Fall 2026 |
| **Specification** | [`docs/Mobile_Development_Final_Project_Specification.pdf`](docs/Mobile_Development_Final_Project_Specification.pdf) |
| **Project constitution** | [`CLAUDE.md`](CLAUDE.md) (mandatory root file, specification §3.0) |
| **Platforms** | Android (standalone APK) · iOS and Android through Expo Go for development |
| **App language** | Spanish user interface; English identifiers in code; detailed technical docs in Spanish |
| **Data** | Synthetic demonstration data only (`Importadora Demo …`, `DEMO-Q-0001`). No real customers, rates, exchange rates or commercial documents |

> **Scope note.** The sync backend in this repository is a **development/demonstration server** that runs on the presenter's computer and is published through an HTTPS ngrok tunnel. It is not production infrastructure. See [Known limitations](#known-limitations).

---

## Table of contents

1. [Community problem and target users](#community-problem-and-target-users)
2. [Project objectives](#project-objectives)
3. [Implemented features](#implemented-features)
4. [Technology stack](#technology-stack)
5. [Architecture](#architecture)
6. [Navigation graph](#navigation-graph)
7. [Screen state machine](#screen-state-machine)
8. [Offline-first synchronization](#offline-first-synchronization)
9. [Database and encryption](#database-and-encryption)
10. [Authentication and authorization](#authentication-and-authorization)
11. [Native camera integration](#native-camera-integration)
12. [Lifecycle and memory safety](#lifecycle-and-memory-safety)
13. [Repository structure](#repository-structure)
14. [Getting started](#getting-started)
15. [Android APK](#android-apk)
16. [Testing and verification](#testing-and-verification)
17. [Security considerations](#security-considerations)
18. [Known limitations](#known-limitations)
19. [Academic rubric traceability](#academic-rubric-traceability)
20. [Documentation index](#documentation-index)

---

## Community problem and target users

Small and mid-sized logistics operators in Nicaragua quote air, ocean, land and local services from spreadsheets and messaging apps. Sales and operations staff work from ports, border crossings, warehouses and customer sites where connectivity is intermittent. The result is:

- quotes that cannot be priced or retrieved while offline;
- margin errors from mixing USD and NIO or from floating-point arithmetic;
- duplicated or lost changes when several people edit the same quote;
- commercial data (costs, margins, customers) stored unprotected on personal phones.

**Target users:** internal sales executives, pricing analysts and operations coordinators of a logistics company (not end customers; a customer portal is out of scope).

## Project objectives

1. Quote and price logistics services **fully offline**, with exact monetary arithmetic and explicit currencies.
2. Keep every commercial record **encrypted at rest** on the device, with keys held only by the OS KeyStore/Keychain.
3. Synchronize reliably when connectivity returns: **transactional outbox, idempotent pushes, bounded retries and visible conflicts**, never silent data loss.
4. Model every screen as an explicit **Loading / Success / Error / Offline** state machine under strict **reactive MVVM**.
5. Integrate a native hardware API (**camera**) securely for shipment delivery evidence.
6. Ship a polished, standalone **Android APK** suitable for a live offline-drop demonstration.

## Implemented features

| Area | What it does | Main source |
|---|---|---|
| **Dashboard** | Quote/shipment counts, revenue, profit and margin computed from local records, separated by currency; recent activity | [`src/features/dashboard/`](src/features/dashboard/), [`src/domain/metrics.ts`](src/domain/metrics.ts) |
| **Pricing intelligence (Analytics)** | Profitability by service (FCL/LCL, FTL/LTL, air, local, customs) and by charge category; freight vs. local charges; validity and conversion indicators. Aggregate margin = Σ profit / Σ revenue | [`src/domain/pricing-intelligence.ts`](src/domain/pricing-intelligence.ts), [`src/features/dashboard/analytics-view-model.ts`](src/features/dashboard/analytics-view-model.ts) |
| **Quotes** | List with validity and service filters; detail; status workflow (draft → sent → accepted/rejected) | [`src/features/quotes/`](src/features/quotes/) |
| **Quote Builder** | Collapsible sections, dependent logistics forms (container types, packages, weight/volume, Incoterms), charge catalog (Category → Concept → Unit, no invented tariffs), per-line cost and sale, USD/NIO with dated exchange rate and source, calendar with Managua dates, encrypted autosaved draft | [`src/features/quotes/quote-editor-view-model.ts`](src/features/quotes/quote-editor-view-model.ts), [`src/features/quotes/builder/`](src/features/quotes/builder/), [`src/domain/charge-catalog.ts`](src/domain/charge-catalog.ts), [`src/domain/service-form.ts`](src/domain/service-form.ts) |
| **Pricing engine** | Quantity × unit price in `BigInt` minor units, single half-away-from-zero rounding, per-currency totals, conversion only with an explicit rate. Profit = sale − cost; margin = profit / sale × 100; markup = profit / cost × 100, with zero-denominator handling | [`src/domain/pricing.ts`](src/domain/pricing.ts), [`src/domain/money.ts`](src/domain/money.ts) |
| **Quote Studio (commercial PDF)** | Customer-facing quote built from an explicit allow-list DTO (no costs, profit, margin, markup or internal notes); escaped HTML with CSP `default-src 'none'`; PDF generated offline; temporary file deleted after sharing, on exit and on startup | [`src/domain/commercial-quote.ts`](src/domain/commercial-quote.ts), [`src/domain/commercial-quote-html.ts`](src/domain/commercial-quote-html.ts), [`src/infrastructure/documents/quote-document-service.ts`](src/infrastructure/documents/quote-document-service.ts) |
| **Quote → shipment conversion** | Accepted quotes become shipments with a cost-free logistics snapshot; deterministic shipment id and an exclusive-transaction check make it idempotent (repeated taps create one shipment) | [`src/domain/shipment-conversion.ts`](src/domain/shipment-conversion.ts), `LocalShipmentRepository.createFromQuote` in [`src/data/repositories/local-repositories.ts`](src/data/repositories/local-repositories.ts) |
| **Shipments** | List, detail, status, events, encrypted photographic evidence | [`src/features/shipments/`](src/features/shipments/) |
| **Profile, security and sync center** | Session login/logout, sync state, pending/failed operations, conflict resolution ("keep mine" / "use server"), live sample of an encrypted payload | [`src/features/profile/`](src/features/profile/) |

Service lines: **air, sea, land, local and customs** (customs-only quotes do not force a freight mode). Out of scope (per [`CLAUDE.md`](CLAUDE.md) §7): AI features, customer portal and full customs management.

## Technology stack

| Layer | Technology |
|---|---|
| Framework | Expo SDK 58 (`expo ~58.1.1`), React Native 0.88.1, React 19.3, React Compiler enabled |
| Language | TypeScript 6 (strict) |
| Navigation | Expo Router 58 (file-based, typed routes) under `src/app/` |
| Local database | `expo-sqlite` (plain SQLite, **no SQLCipher**) with WAL and versioned migrations |
| Cryptography | `expo-crypto` AES-256-GCM (native), CSPRNG key generation, `randomUUID` |
| Secure storage | `expo-secure-store` → Android KeyStore / iOS Keychain (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`) |
| Connectivity | `expo-network` + server `/health` probe |
| Hardware | `expo-camera` |
| Files / documents | `expo-file-system`, `expo-print`, `expo-sharing` |
| UI | Custom design tokens ([`src/ui/theme.ts`](src/ui/theme.ts)), `expo-symbols`, Inter (`@expo-google-fonts/inter`) with system fallback |
| Backend (demo) | Node.js 22, **zero npm dependencies** (`node:http`, `node:crypto`), JSON file persistence |
| Testing | Jest 30 + `jest-expo`; real SQLite via `node:sqlite` and real HTTP against the sync server |
| Quality | ESLint 9 (`eslint-config-expo`), `tsc --noEmit`, `expo-doctor` |
| Build | EAS Build, `preview` profile → internal-distribution APK |

Every runtime dependency was reviewed through the [DEPENDENCY RFC](docs/DEPENDENCY_RFC.md) protocol (specification §5.0).

---

## Architecture

Velocity enforces **reactive MVVM with the Repository pattern** (constitution rule 1). Views never import networking, SQL or cryptography; they subscribe to ViewModels through `useSyncExternalStore`.

```mermaid
flowchart TB
  subgraph View["View — src/app, features/*/*-screen.tsx, src/ui"]
    V["Screens and components<br/>presentation, events, accessibility"]
  end
  subgraph VM["ViewModel — features/*/*-view-model.ts, src/core"]
    VMs["ViewModel base class extends Observable<br/>state, commands, validation, lifecycle"]
  end
  subgraph Domain["Domain — src/domain (pure, no I/O)"]
    D["Money, pricing engine, validation,<br/>logistics, metrics, commercial DTO"]
  end
  subgraph Data["Repository — src/data"]
    R["Repository contracts and local repositories"]
    LS["LocalStore: encrypted rows + outbox"]
    SE["SyncEngine and AuthService"]
  end
  subgraph Infra["Infrastructure — src/infrastructure"]
    DB[("SQLite velocity.db")]
    C["AES-256-GCM cipher"]
    SS["SecureStore<br/>KeyStore / Keychain"]
    H["HttpClient<br/>returns Result, never throws"]
    N["Connectivity, file vault, PDF"]
  end
  Server[("Demo sync server<br/>Node.js + JSON")]

  V -- "useViewModel()" --> VMs
  VMs --> R
  VMs --> D
  R --> LS
  R --> D
  SE --> LS
  SE --> H
  LS --> DB
  LS --> C
  C --> SS
  H -- "HTTPS via ngrok" --> Server
```

| Rule (CLAUDE.md §2) | How it is enforced | Evidence |
|---|---|---|
| 1. MVVM only; no network logic in views | `ViewModel` base class ([`src/core/view-model.ts`](src/core/view-model.ts)), `useViewModel` hook ([`src/core/use-view-model.ts`](src/core/use-view-model.ts)); single composition root ([`src/app-shell/services.ts`](src/app-shell/services.ts)) | [`view-model.test.ts`](src/core/__tests__/view-model.test.ts); import audit in [`docs/FINAL_AUDIT.md`](docs/FINAL_AUDIT.md) |
| 2. Network calls wrapped, local fallback | `HttpClient` is the only network module and returns `Result` instead of throwing ([`src/infrastructure/network/http-client.ts`](src/infrastructure/network/http-client.ts)); screens always read from SQLite | [`http-client.test.ts`](src/infrastructure/network/__tests__/http-client.test.ts) |
| 3. KeyStore/Keychain for tokens; zero plain-text keys | [`src/infrastructure/storage/secure-kv.ts`](src/infrastructure/storage/secure-kv.ts), [`src/infrastructure/security/session-store.ts`](src/infrastructure/security/session-store.ts), [`src/infrastructure/security/data-cipher.ts`](src/infrastructure/security/data-cipher.ts) | [`local-store.test.ts`](src/data/__tests__/local-store.test.ts), [`sync-engine.test.ts`](src/data/__tests__/sync-engine.test.ts) |
| 4. Dispose streams, timers and controllers on view pop | `ViewModel.detach()` aborts the `AbortController`, runs `track()` cleanups and invalidates the run generation | [`view-model.test.ts`](src/core/__tests__/view-model.test.ts), [`quote-editor-view-model.test.ts`](src/features/__tests__/quote-editor-view-model.test.ts) |

Full details (in Spanish): [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Navigation graph

Expo Router, file-based, under [`src/app/`](src/app/). The root `Stack` ([`src/app/_layout.tsx`](src/app/_layout.tsx)) hosts a custom JS tab bar ([`src/app/(tabs)/_layout.tsx`](src/app/%28tabs%29/_layout.tsx)) and the detail/modal routes.

```mermaid
flowchart LR
  Boot(["Bootstrap<br/>key check + migrations"]) --> Tabs
  subgraph Tabs["(tabs)"]
    Home["Inicio<br/>(tabs)/index"]
    Quotes["Cotizaciones<br/>(tabs)/quotes"]
    Ships["Envíos<br/>(tabs)/shipments"]
    Profile["Perfil<br/>(tabs)/profile"]
  end
  Home --> Analytics["analytics"]
  Quotes --> New["quote/new"]
  Quotes --> QD["quote/[id]"]
  QD -- "draft only" --> Edit["quote/[id]/edit"]
  QD --> Studio["quote/[id]/preview<br/>Quote Studio + PDF"]
  QD -- "accepted: create shipment" --> SD
  Ships --> SD["shipment/[id]"]
  SD --> Cam["shipment/[id]/camera<br/>full-screen modal"]
  Boot -. "unknown route" .-> NF["+not-found"]
```

Deep links use the `velocity://` scheme. Every `[id]` parameter is validated against `/^[A-Za-z0-9-]{1,64}$/` in the ViewModel before any query (e.g. `velocity://quote/../../etc` is rejected).

## Screen state machine

Every data screen derives from `LocalDataViewModel` ([`src/features/shared/local-data-view-model.ts`](src/features/shared/local-data-view-model.ts)) and renders through `LocalStateScreen` ([`src/features/shared/local-state-screen.tsx`](src/features/shared/local-state-screen.tsx)). The type is defined in [`src/core/screen-state.ts`](src/core/screen-state.ts):

```ts
type ScreenState<T> = loading | success(data) | offline(data) | error(message, retryable)
```

```mermaid
stateDiagram-v2
  [*] --> Loading : attach()
  Loading --> Success : local read OK, online
  Loading --> Offline : local read OK, no network
  Loading --> Error : storage or key failure
  Success --> Offline : connectivity lost
  Offline --> Success : connectivity restored
  Success --> Success : ChangeBus (local write or pull)
  Offline --> Offline : ChangeBus (local write)
  Error --> Loading : retry (if retryable)
  Success --> [*] : detach()
  Offline --> [*] : detach()
  Error --> [*] : detach()
```

**Offline is a success state with data**, not an error: data is always read locally first. Synchronization status is tracked **independently** (`describeSync` in [`src/features/shared/sync-status.ts`](src/features/shared/sync-status.ts)) and shown as a header badge: *offline*, *server unreachable*, *syncing*, *N pending*, *sign-in required*, *needs review* (failed/conflict), *up to date* or *no server configured*.

## Offline-first synchronization

### Transactional outbox

Each local write stores the encrypted entity **and** its outbox operation in a single SQLite exclusive transaction (`LocalStore` in [`src/data/local-store.ts`](src/data/local-store.ts)). Either both are committed or neither is.

```mermaid
flowchart LR
  VM["ViewModel command<br/>e.g. save quote"] --> Repo["Repository"]
  Repo --> TX
  subgraph TX["withExclusiveTransactionAsync"]
    E["UPSERT quotes<br/>payload = AES-GCM(entity)"]
    O["INSERT sync_outbox<br/>opId (UUID), baseVersion, version,<br/>payload = AES-GCM(operation)"]
  end
  TX --> Bus["ChangeBus.notify()"]
  Bus --> UI["ViewModels reload from SQLite"]
  Bus --> Eng["SyncEngine.run()"]
```

### Sync cycle

`SyncEngine` ([`src/data/sync/sync-engine.ts`](src/data/sync/sync-engine.ts)) is triggered by reconnection, return to foreground (`AppState`), local changes and a manual button. Only one run executes at a time; concurrent requests coalesce into one extra cycle that shares the same promise.

```mermaid
sequenceDiagram
  autonumber
  participant App as SyncEngine
  participant DB as SQLite outbox
  participant KS as SecureStore
  participant S as Sync server
  App->>S: GET /health (4 s timeout)
  alt no network, timeout, tunnel 502/503/504 or HTML
    App-->>App: phase = offline / server_unreachable (attempts NOT consumed)
  else healthy
    App->>KS: load session (owner account)
    alt no valid session
      App-->>App: phase = auth_required (nothing transmitted, queue kept)
    else session OK
      loop pending ops in order
        App->>DB: read + decrypt op
        App->>S: POST /sync/push (Bearer, Idempotency-Key = opId)
        alt 200 applied or duplicate
          App->>DB: delete op, set synced_version (one transaction)
        else 409 version conflict
          App->>DB: status = conflict (user resolves in Profile)
        else 401
          App->>KS: clear token, phase = auth_required
        else 403
          App->>DB: status = failed (immediately)
        else other error
          App->>DB: attempts++, backoff 2 s to 60 s, after 5 attempts status = failed
        end
      end
      App->>S: GET /sync/pull?since=cursor
      App->>DB: upsert encrypted rows, advance cursor
      App-->>App: phase = idle ("up to date" only when server confirmed everything)
    end
  end
```

| Guarantee | Mechanism |
|---|---|
| Idempotency | `opId` (UUID) sent as `Idempotency-Key`; server stores applied ids per organization |
| Ordering | Outbox processed by `seq`, per entity |
| Optimistic concurrency | `baseVersion` → `409 conflict`; resolved by the user with "Conservar la mía" (rebase) or "Usar la del servidor" (`SyncEngine.resolveConflict`) |
| Bounded retries | `MAX_ATTEMPTS = 5`, exponential backoff 2 s → 60 s, then `failed` (visible, retryable manually) |
| No silent loss | Failed and conflicted operations remain in the outbox and are shown in the Profile sync center |

Setup guide (Spanish): [`docs/SYNC_SETUP.md`](docs/SYNC_SETUP.md).

## Database and encryption

> **Velocity does not use SQLCipher and does not encrypt the whole database file.** SQLCipher is not available in Expo Go. Instead, every commercial record is encrypted at the **application level** with AES-256-GCM before it is written to SQLite.

```mermaid
flowchart TB
  subgraph Device["Device sandbox"]
    subgraph Sec["SecureStore (Android KeyStore / iOS Keychain)<br/>WHEN_UNLOCKED_THIS_DEVICE_ONLY"]
      K1["vel.data.key.v1<br/>AES-256 data key"]
      K2["vel.vault.key.v1<br/>AES-256 evidence key"]
      T["vel.session.token.v1<br/>session token, expiry, user, org"]
    end
    subgraph SQL["velocity.db (plain SQLite, WAL)"]
      Q["quotes / shipments / drafts / sync_outbox<br/>clear: id, version, timestamps, queue state<br/>payload: v1:AES-256-GCM, AAD = table:id"]
      M["app_meta: sync_cursor, key_check canary"]
    end
    F["documents/evidence/ID.bin<br/>AES-256-GCM photo, AAD = id"]
  end
  K1 -. "encrypts" .-> Q
  K1 -. "canary" .-> M
  K2 -. "encrypts" .-> F
```

| What | Where | Protection |
|---|---|---|
| Quotes, shipments, drafts, outbox operations | SQLite `payload` column | AES-256-GCM (`expo-crypto` native), random nonce per message, 128-bit tag, AAD `"<table>:<id>"` prevents row swapping |
| Data key | SecureStore `vel.data.key.v1` | Generated by the native CSPRNG; never logged, never in the bundle |
| Delivery photos | `Paths.document/evidence/<id>.bin` | AES-256-GCM with a separate key `vel.vault.key.v1` |
| Session token | SecureStore `vel.session.token.v1` | Keychain/KeyStore only |
| Commercial PDF | `cache/quote-exports/` | **Plain file**, temporary; deleted after sharing, on screen exit and on every startup |

**Fail-closed bootstrap** ([`src/infrastructure/db/database.ts`](src/infrastructure/db/database.ts), `verifyOrInitKey`): the app refuses to start with an explicit error, and never falls back to unencrypted storage, when SecureStore is unavailable (`KEYSTORE_UNAVAILABLE`), AES-GCM is unavailable (`ENCRYPTION_UNAVAILABLE`), the key is missing while encrypted data exists (`KEY_LOST`, **data is not deleted**) or the key does not decrypt the canary (`KEY_MISMATCH`).

**Metadata left in clear text** (needed for queries and sync): ids, versions, timestamps, outbox status/attempts/generic error text, the shipment↔quote link (`s-<quoteId>`), draft ids and ciphertext length. The exact inventory is in [`docs/SECURITY.md`](docs/SECURITY.md).

Schema and migrations: [`src/infrastructure/db/migrations.ts`](src/infrastructure/db/migrations.ts) (tables `quotes`, `shipments`, `sync_outbox`, `drafts`, `app_meta`; `PRAGMA user_version`).

## Authentication and authorization

### Remote authentication (sync server)

| Control | Implementation ([`server/sync-server.js`](server/sync-server.js), [`server/lib/auth.js`](server/lib/auth.js)) |
|---|---|
| Accounts | Created by the operator with `npm run users`; **no default accounts or passwords in code** |
| Password hashing | `scrypt` (N = 2¹⁷, r = 8, p = 1, 16-byte random salt), `timingSafeEqual`; dummy hash for unknown users (no enumeration) |
| Session tokens | 256-bit random; server stores **only the SHA-256**; 8-hour expiry; `POST /auth/logout` revokes |
| Rate limiting | Login: 10 per IP and 5 failures per account per 15 min; API: 300 req/min per IP. Behind ngrok (`TRUST_PROXY=1`) the **last** `X-Forwarded-For` entry is used |
| Authorization | Every record carries `orgId`. Users read and write only their organization's records (cross-org write → `403`, read → `404`) |
| Input validation | JSON only (`415`), 64 KB body limit (`413`), id pattern, allowed entities, payload shape checks, generic errors, security headers |
| Demo controls | `/demo/outage` and `/demo/touch` live on a separate loopback-only port (`4001`) that is never tunneled |

### Client session and local workspace access

- The session is stored **only** in SecureStore. The password exists only for the duration of the login request (`AuthService`, [`src/data/sync/auth-service.ts`](src/data/sync/auth-service.ts)).
- **The session authorizes synchronization, not local reading.** Local data is protected by the device-bound key and the OS lock screen. A signed-in user can keep working offline after the session expires; pending changes are kept and resume after signing in again.
- **Workspace owner:** the first account that signs in on a device becomes its owner (stored in SecureStore). Queued operations are transmitted only with that account's session; another account is rejected and its token revoked, so pending work is never attributed to a different user.
- **There is no independent local application lock** (PIN or biometrics). Anyone holding the **unlocked** phone can open Velocity and read locally stored data, with or without a session and also after *sign out*. This is documented as accepted finding **V-05**; closing it would require `expo-local-authentication` through a new DEPENDENCY RFC.

Details (Spanish): [`docs/SECURITY.md`](docs/SECURITY.md).

## Native camera integration

Delivery evidence for shipments ([`src/features/shipments/evidence-camera-screen.tsx`](src/features/shipments/evidence-camera-screen.tsx), [`evidence-camera-view-model.ts`](src/features/shipments/evidence-camera-view-model.ts), [`src/infrastructure/storage/encrypted-file-vault.ts`](src/infrastructure/storage/encrypted-file-vault.ts)):

- Contextual `CAMERA` permission with a Spanish rationale; denial handled with a clear message and an "Open settings" action when permanently denied.
- Audio blocked (`microphonePermission: false`, `recordAudioAndroid: false`, `RECORD_AUDIO` in `blockedPermissions`); external storage permissions blocked.
- Capture with `exif: false`, `quality: 0.5`, `shutterSound: false`; 3 MB size limit.
- The temporary plaintext capture is encrypted into the vault and **deleted in `finally`**; orphaned ciphertext is deleted if registering the evidence fails. Photos never reach the system gallery.
- The gallery decrypts images **in memory only** (data URI) and releases them on exit. It uses React Native `Image` rather than `expo-image` so decrypted images are not written to a disk cache.
- Only photo **metadata** is synchronized; the encrypted image stays on the device.

## Lifecycle and memory safety

| Concern | Implementation |
|---|---|
| View pop / unmount | `useViewModel` calls `detach()` in the effect cleanup → aborts `AbortController`, runs every `track()`ed disposer (listeners, timers, subscriptions), bumps the run generation so late async results are discarded |
| Background / foreground | `AppState` listeners in [`src/app-shell/services.ts`](src/app-shell/services.ts): flush drafts on background, trigger sync on foreground |
| Drafts | Encrypted autosave 600 ms after typing stops; forced save on background and on exit; recover-or-discard prompt on return |
| Rotation | `orientation: default`; state lives in ViewModels and SQLite, not in component state; responsive layouts with a 760 dp max width |
| Sync engine | `SyncEngine.start()` returns an unsubscribe; `stop()` cancels timers and in-flight requests |
| Temporary files | PDF exports purged on share, exit and startup; camera temp files shredded after encryption |

---

## Repository structure

```text
velocity-mobile/
├── CLAUDE.md                  # Mobile Systems Constitution (mandatory, spec §3.0)
├── AGENTS.md                  # Expo tooling notes for AI coding agents
├── app.json                   # Expo config: package, permissions, plugins, allowBackup=false
├── eas.json                   # EAS Build "preview" profile (internal APK)
├── .env.example               # Template for EXPO_PUBLIC_SYNC_URL (no secrets)
├── .easignore                 # EAS upload filter (excludes server/, .env*, docs/, DB files)
├── assets/                    # Icons and splash (Expo template art, see limitations)
├── docs/                      # Specification, architecture, security, audits, runbooks
├── server/                    # Demo sync server (Node.js, no dependencies)
│   ├── sync-server.js         #   HTTP API: /health, /auth/*, /sync/push, /sync/pull, /entities
│   ├── manage-users.js        #   CLI: add / passwd / list users
│   └── lib/                   #   auth (scrypt, rate limiter), users store, synthetic seed
└── src/
    ├── app/                   # Expo Router routes (views only)
    ├── app-shell/             # Bootstrap ViewModel/screen and composition root (services.ts)
    ├── core/                  # Observable, ViewModel base, useViewModel, ScreenState
    ├── domain/                # Pure business logic: money, pricing, logistics, validation, metrics
    ├── data/                  # LocalStore, repositories, ChangeBus, SyncEngine, AuthService
    ├── features/              # Screens + ViewModels per feature (dashboard, quotes, shipments, profile)
    ├── infrastructure/        # SQLite, cipher, SecureStore, HTTP, connectivity, file vault, PDF
    ├── ui/                    # Design tokens and reusable components
    └── test-support/          # node:sqlite and node:crypto adapters for tests
```

## Getting started

### Prerequisites

- **Node.js 22.x** (verified with 22.15.0; the tests use the built-in `node:sqlite` module) and npm.
- **Expo Go** (SDK 58) on an Android or iOS device, for development.
- **ngrok** account and agent on the development PC, to expose the sync server over HTTPS (optional: the app works fully offline without a server).
- **EAS CLI** (`npx eas-cli@latest`) and access to the Expo project, only to build the APK.

### 1. Install and run the app (Expo Go)

```bash
git clone https://github.com/Cristes25/velocity-mobile.git
cd velocity-mobile
npm ci
cp .env.example .env.local      # then edit EXPO_PUBLIC_SYNC_URL (optional)
npx expo start --tunnel --clear # or: npx expo start --lan --clear
```

Scan the QR code with Expo Go. Without `EXPO_PUBLIC_SYNC_URL` the app runs with local data only and shows "Sin servidor".

### 2. Backend configuration and account provisioning

```powershell
# Create an account (password prompted hidden, min. 10 chars, stored only as a scrypt hash
# in server/data/users.json, which is git-ignored). Organization "demo" sees the synthetic seed data.
npm run users -- add <username> demo "<Display name>"
npm run users -- list
npm run users -- passwd <username>

# Start the server (listens on 127.0.0.1:4000 only; demo controls on 127.0.0.1:4001)
$env:TRUST_PROXY = "1"   # only when running behind ngrok
npm run sync-server
```

Server state is written atomically to `server/data/state.json` and `server/data/users.json` (both git-ignored and excluded from EAS uploads).

### 3. HTTPS tunnel

```powershell
ngrok config add-authtoken <token>          # token stays in ngrok's own config, never in this repo
ngrok http 4000 --url=https://<your-domain>.ngrok-free.app   # tunnel ONLY port 4000, never 4001
Invoke-RestMethod https://<your-domain>.ngrok-free.app/health   # expect ok=True, service=velocity-sync
```

[`docs/SYNC_SETUP.md`](docs/SYNC_SETUP.md) shows how to enter the ngrok authtoken without echoing it.

### Environment variables

| Variable | Where | Default | Purpose |
|---|---|---|---|
| `EXPO_PUBLIC_SYNC_URL` | App (`.env.local` for development; `eas.json` → `build.preview.env` for the APK) | unset → sync disabled | Sync server base URL. **Public, embedded in the bundle, not a secret.** Rejected if it contains credentials; public hosts require HTTPS; HTTP only in `__DEV__` to private/LAN hosts ([`src/infrastructure/network/config.ts`](src/infrastructure/network/config.ts)) |
| `PORT` | Server | `4000` | Public API port (the only one tunneled) |
| `CONTROL_PORT` | Server | `4001` | Demo outage/touch controls, always bound to `127.0.0.1` |
| `HOST` | Server | `127.0.0.1` | Use `0.0.0.0` only for LAN HTTP testing |
| `TRUST_PROXY` | Server | unset | `1` behind ngrok so rate limits use the real client address. Do not combine with `HOST=0.0.0.0` |

No other secrets are required by the client. Never put tokens, passwords or the ngrok authtoken in any `EXPO_PUBLIC_*` variable or in `.env*` files.

## Android APK

There are two distinct ways to run Velocity:

| | **Expo Go (development)** | **Standalone APK (delivery)** |
|---|---|---|
| Binary | Expo Go app from the store | Velocity's own APK, package `edu.cop3655.velocity` |
| JavaScript | Downloaded from Metro on the developer PC | Embedded Hermes bytecode; **does not need Metro, the PC or Expo Go** |
| Sync URL | `.env.local` | Baked in at build time from `eas.json` (`preview` profile) |
| KeyStore/Keychain scope | Expo Go's container | Velocity's own app sandbox |
| Manifest / permissions | Expo Go's | Velocity's (`CAMERA`, `INTERNET`, `VIBRATE`, plus `ACCESS_NETWORK_STATE` from libraries; audio and external storage blocked; `allowBackup=false`) |

**Build used for the course submission and defense:**

**https://expo.dev/accounts/beannie/projects/velocity-mobile/builds/da0a5ca9-8219-451a-8005-2e82684018cf**

Verified with `eas build:view` on 2026-12-04: status `FINISHED`, platform Android, profile `preview` (internal distribution, APK), app version `1.0.0` (versionCode 1), Expo SDK 58.0.0, built from git commit `bce70cf` of this repository, completed 2026-12-04 05:34 UTC.

**Install:**

1. Open the link on the Android phone (or scan the QR code on the build page) and tap **Install**. Allow installing from the browser if Android asks.
2. Or download the `.apk` artifact on a PC and run `adb install -r velocity.apk`.

**Notes:**
- The APK points to the demonstration tunnel configured in [`eas.json`](eas.json). When the presenter's PC or tunnel is off, the app keeps working offline and reports **"Servidor caído"**; sign-in and sync require that server.
- Uninstalling the app or clearing its data destroys the KeyStore key and the encrypted local database by design.
- Rebuild: `npx eas-cli@latest build --platform android --profile preview` (requires access to the Expo project).

Build configuration and checklist (Spanish): [`docs/RELEASE_READINESS.md`](docs/RELEASE_READINESS.md), [`docs/ANDROID_QA_CHECKLIST.md`](docs/ANDROID_QA_CHECKLIST.md).

---

## Testing and verification

```bash
npm run typecheck   # tsc --noEmit
npm run lint        # expo lint (ESLint 9)
npm test            # jest (all suites)
npm run doctor      # npx expo-doctor
```

**Results executed on 2026-12-04** (Windows 11, Node 22.15.0, commit `bce70cf`, clean tree):

| Command | Result |
|---|---|
| `npm run typecheck` | Exit 0, no errors |
| `npm run lint` | Exit 0, no problems |
| `npx jest --ci` | **21 suites, 272 tests, all passed** |
| `npx expo-doctor` | **20/20 checks passed** |

**Test suites:**

| Area | Suites |
|---|---|
| Domain (pure logic) | `money`, `pricing`, `pricing-engine`, `pricing-intelligence`, `quote-rules`, `logistics-domain`, `charge-catalog`, `service-form`, `dates`, `commercial-quote` ([`src/domain/__tests__/`](src/domain/__tests__/)) |
| MVVM core | `view-model` ([`src/core/__tests__/`](src/core/__tests__/)) |
| ViewModels | `quote-editor-view-model`, `evidence-camera-view-model`, `presentation`, `commercial-integration` ([`src/features/__tests__/`](src/features/__tests__/)) |
| Persistence and encryption | `local-store` (atomic write + rollback, no plaintext in table dumps, tamper/row-swap detection, `KEY_LOST`/`KEY_MISMATCH`), `logistics-persistence` ([`src/data/__tests__/`](src/data/__tests__/)) |
| Sync and backend | `sync-engine` and `sync-server` against the **real HTTP server** (offline queue, outage and recovery, idempotency, ordering, conflicts, bounded retries, auth, org isolation, rate limits, restart persistence) |
| Network | `http-client` (timeouts, cancellation, status mapping), `config` (URL policy) ([`src/infrastructure/network/__tests__/`](src/infrastructure/network/__tests__/)) |

**What the automated tests do not cover:** tests run under Node with real SQLite (`node:sqlite`) and AES-GCM from `node:crypto` through adapters ([`src/test-support/`](src/test-support/)). They do **not** execute the native `expo-crypto`, SecureStore, camera or PDF modules. Native behavior depends on running on a device ([`docs/ANDROID_QA_CHECKLIST.md`](docs/ANDROID_QA_CHECKLIST.md)).

## Security considerations

Mapped to specification §4.0 (adversarial red-team audit). Full threat model: [`docs/THREAT_MODEL.md`](docs/THREAT_MODEL.md).

| Threat | Mitigation | Residual risk |
|---|---|---|
| Hard-coded API credentials | No secrets in the client; the only build-time variable is a public URL; credentials live on the server ("dynamic proxy routing") | `EXPO_PUBLIC_*` values are readable in the APK by design |
| Unencrypted local SQLite data | AES-256-GCM per record, keys in KeyStore/Keychain, fail-closed bootstrap, `allowBackup=false` | Metadata (ids, versions, timestamps, queue state) remains readable; no full-file encryption |
| Local data theft from an unlocked device | OS lock + `WHEN_UNLOCKED_THIS_DEVICE_ONLY` keys | **No in-app lock** (V-05) |
| Vulnerable deep links / intents | `velocity://` ids validated by regex in every ViewModel; single exported activity | — |
| Binary reverse engineering | Nothing secret to extract; server enforces auth and authorization | JS ships as Hermes bytecode, which is not obfuscation; R8/ProGuard minification is not configured. **No absolute protection is claimed** |
| Network interception | HTTPS required for public hosts; HTTP rejected outside `__DEV__` | TLS terminates at ngrok; ngrok→server hop is loopback on the same PC |
| Shared commercial PDF | Allow-list DTO, escaped HTML, no remote resources, temporary file purged | Once shared, the PDF is outside Velocity's encrypted storage and cannot be revoked |
| Server data at rest | Password and token hashes only; atomic writes | **Server JSON (`state.json`) is not encrypted at rest**; intended for the academic demonstration only |

**Repository hygiene (checked 2026-12-04):** no credentials, tokens, private keys, `.env.local`, SQLite databases or `server/data/` files are tracked or present in Git history. Test files contain only synthetic passwords used in memory. See [`docs/FINAL_AUDIT.md`](docs/FINAL_AUDIT.md) §7.

## Known limitations

- **Demonstration backend:** Node.js + JSON files on the presenter's PC, exposed through ngrok. No managed database, backups, monitoring, identity provider or encryption at rest on the server. Availability depends on the PC and tunnel being on.
- **No SQLCipher / no full-database encryption:** application-level AES-256-GCM on commercial payloads; documented plaintext metadata.
- **No independent local app lock** (PIN/biometrics); remote sign-out does not hide local data (V-05).
- **No device transfer flow:** the first account that signs in owns the device's workspace.
- **Native code paths are not covered by automated tests** (expo-crypto AES, SecureStore, camera, expo-print/sharing).
- **Device QA results are not recorded in this repository:** [`docs/ANDROID_QA_CHECKLIST.md`](docs/ANDROID_QA_CHECKLIST.md) is unfilled. The live defense on 2026-12-04 was completed (reported by the author); no screenshots or recordings are committed.
- **Open low-severity audit items:** Android keyboard behavior on edge-to-edge (V-07) and PDF share timing on some Android targets (V-08) not verified in the repository; generic Expo template app icon (V-09); malformed server changes skipped during pull (V-12); evidence-vault key loss has no dedicated state (V-13). See [`docs/FINAL_AUDIT.md`](docs/FINAL_AUDIT.md).
- **Unused template dependencies** remain in `package.json` (e.g. `@expo/ui`, `expo-image`, `react-native-reanimated`, `react-native-web`); they were not removed to avoid changing the built configuration.
- **Single platform build:** only an Android APK was built; iOS was exercised through Expo Go only.
- **License file:** [`LICENSE`](LICENSE) is the MIT notice inherited from the Expo project template.

## Academic rubric traceability

Weights from specification §6.0. Status reflects repository evidence only; **no grade is claimed**. The full matrix with per-requirement tests is in [`docs/RUBRIC_TRACEABILITY.md`](docs/RUBRIC_TRACEABILITY.md).

| Criterion (weight) | Implementation | Automated evidence | Device / live evidence |
|---|---|---|---|
| **Navigation Graph & Screen States (25%)** | [`src/app/`](src/app/), [`src/core/screen-state.ts`](src/core/screen-state.ts), [`local-data-view-model.ts`](src/features/shared/local-data-view-model.ts), [`states.tsx`](src/ui/components/states.tsx), [`sync-status.ts`](src/features/shared/sync-status.ts), [`src/core/view-model.ts`](src/core/view-model.ts) | `view-model`, `presentation`, `quote-editor-view-model` (deep-link id rejection) | Demonstrated in the live defense (author report); not recorded in repo |
| **Offline Sync & Memory Safety (20%)** | [`local-store.ts`](src/data/local-store.ts) (transactional outbox), [`sync-engine.ts`](src/data/sync/sync-engine.ts), [`services.ts`](src/app-shell/services.ts) (AppState), `ViewModel.detach/track` | `local-store`, `sync-engine`, `sync-server`, `logistics-persistence`, `view-model`, `quote-editor-view-model` | Offline drop demonstrated live (author report); no memory profiling performed |
| **Mobile Security & KeyStore Audit (25%)** | [`data-cipher.ts`](src/infrastructure/security/data-cipher.ts), [`secure-kv.ts`](src/infrastructure/storage/secure-kv.ts), [`session-store.ts`](src/infrastructure/security/session-store.ts), [`database.ts`](src/infrastructure/db/database.ts), [`encrypted-file-vault.ts`](src/infrastructure/storage/encrypted-file-vault.ts), [`config.ts`](src/infrastructure/network/config.ts), [`server/`](server/) | `local-store`, `sync-engine`, `sync-server`, `http-client`, `config`, `evidence-camera-view-model`; secret sweep of files and history | Documented in [`SECURITY.md`](docs/SECURITY.md), [`THREAT_MODEL.md`](docs/THREAT_MODEL.md), [`FINAL_AUDIT.md`](docs/FINAL_AUDIT.md) |
| **Functional Community Mobile Solution (20%)** | [`src/domain/`](src/domain/), [`src/features/`](src/features/), APK build `da0a5ca9…` | 10 domain suites + `commercial-integration` | APK built and verified on EAS; device run reported by the author |
| **Live Defense & Offline Drop Demo (10%)** | [`docs/DEMO_RUNBOOK.md`](docs/DEMO_RUNBOOK.md), `/demo/outage` control port | n/a | Completed 2026-12-04 (author report) |

## Documentation index

Detailed project documentation is written in Spanish, per the project constitution. A full index with descriptions is in [`docs/README.md`](docs/README.md).

| Document | Topic |
|---|---|
| [`docs/Mobile_Development_Final_Project_Specification.pdf`](docs/Mobile_Development_Final_Project_Specification.pdf) | Original course specification (unchanged) |
| [`CLAUDE.md`](CLAUDE.md) | Mobile Systems Constitution |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Layers, storage decision, navigation, sync, design system |
| [`docs/SECURITY.md`](docs/SECURITY.md) | Authentication, authorization, transport, session policy, plaintext metadata inventory |
| [`docs/THREAT_MODEL.md`](docs/THREAT_MODEL.md) | Assets, adversaries, reverse engineering, local data theft, deep links |
| [`docs/DEPENDENCY_RFC.md`](docs/DEPENDENCY_RFC.md) | Dependency RFC register |
| [`docs/LOGISTICS_DOMAIN.md`](docs/LOGISTICS_DOMAIN.md) | Service model and pricing engine |
| [`docs/QUOTE_BUILDER.md`](docs/QUOTE_BUILDER.md) | Quote Builder design and rules |
| [`docs/COMMERCIAL_INTEGRATION.md`](docs/COMMERCIAL_INTEGRATION.md) | Quote Studio, quote→shipment, analytics |
| [`docs/SYNC_SETUP.md`](docs/SYNC_SETUP.md) | Backend, accounts and ngrok setup |
| [`docs/RELEASE_READINESS.md`](docs/RELEASE_READINESS.md) | APK build configuration and status |
| [`docs/ANDROID_QA_CHECKLIST.md`](docs/ANDROID_QA_CHECKLIST.md) | Physical-device test plan |
| [`docs/DEMO_RUNBOOK.md`](docs/DEMO_RUNBOOK.md) | Live defense script |
| [`docs/FINAL_AUDIT.md`](docs/FINAL_AUDIT.md) | Adversarial audit findings and submission audit |
| [`docs/RUBRIC_TRACEABILITY.md`](docs/RUBRIC_TRACEABILITY.md) | Requirement → implementation → evidence matrix |
