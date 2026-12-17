# Product Requirements Document: Secret Santa, Sorted

**Document Status:** Draft for review (pre-implementation)  
**Target Environment:** Local full-stack demonstration (zero AWS account, credentials, or payment method required), preserving full compatibility with the existing AWS SAM backend architecture.

---

## 1. Project Overview and Goal

**Secret Santa, Sorted** is a Secret Santa gift exchange web application designed to help groups organize gift exchanges with budgets, private wishlists, mutual participant restrictions, fair draws, private recipient reveals, and minimal-disruption dropout recovery.

### Immediate Hackathon Goal
Run and demonstrate the complete end-to-end application locally on a developer machine **without an AWS account, AWS credentials, or a payment method**, while using the real backend matching, recovery, validation, and privacy logic and keeping AWS open-source tools/templates intact for future cloud deployment.

### Eventual Product Capabilities
Users must be able to:
- Create a gift exchange with a budget, currency, exchange date, and joining deadline.
- Join an exchange using an invitation code or link.
- Create and edit a personal wishlist and delivery note.
- Add mutual restricted participant pairs (organiser only).
- Generate a valid Secret Santa draw obeying all restrictions.
- View **only** their own assigned recipient, wishlist, and delivery note.
- Handle a participant dropping out after the draw while changing as few remaining assignments as possible and locking committed gifts.
- Display clear errors whenever a valid draw or recovery is impossible.

---

## 2. Current Project State (Based on Code Inspection)

An inspection of `e:\hackathon` shows two top-level folders:
- `e:\hackathon\frontend\` — A working React 19 + Vite 8 + TypeScript + Tailwind CSS v4 frontend (also contains `.git` pointing to the project repository).
- `e:\hackathon\backend\` — An existing Node.js 22 ESM AWS Lambda + SAM backend package (`api.mjs`, `matching.mjs`, `index.mjs`, `template.yaml`, `test/backend.test.mjs`).

> [!NOTE]
> **Folder Location Discrepancy:** `backend/README.md` states that `backend/` should be extracted inside the frontend directory (`E:\hackathon\frontend\backend`), whereas in this workspace it currently sits beside it at `e:\hackathon\backend\`. Because `.git` is inside `e:\hackathon\frontend\`, `e:\hackathon\backend\` is currently outside the frontend Git repository.

### What Already Works
- **Frontend UI & Routing (`frontend/src/App.tsx`, `frontend/src/style.css`):**
  - Polished, responsive UI across all routes: `/`, `/login`, `/signup`, `/dashboard`, `/create`, `/join`, `/exchange/:id`, `/exchange/:id/restrictions`, `/exchange/:id/wishlist`, `/exchange/:id/reveal`, `/exchange/:id/recovery`, `/notifications`, and `/settings`.
  - Frontend typecheck (`npm run typecheck`) passes with zero errors, and `npm test` (`src/services/draw.test.ts`) passes on Node v24.12.0.
- **Backend Core Logic & Tests (`backend/src/matching.mjs`, `backend/src/api.mjs`, `backend/test/backend.test.mjs`):**
  - All 6 tests in `node --test backend/test/backend.test.mjs` pass.
  - `matching.mjs` implements an $O(n^3)$ Hungarian algorithm (`match` and `repair`) that guarantees minimum-change recovery and locks participants whose `giftStatus` is `'Purchased'` or `'Sent'`.
  - `api.mjs` implements a full store-agnostic HTTP API handler (`makeHandler(store)`) with strict JWT claim checks (`sub` and `token_use === 'access'`), input validation, privacy-preserving responses (assignments are never returned to the organiser or other participants), optimistic locking (`version` and `assignmentVersion`), and size limits.
  - `index.mjs` adapts `makeHandler(store)` to DynamoDB via `@aws-sdk/lib-dynamodb`.
  - `template.yaml` defines the AWS SAM stack (Cognito UserPool + Client, DynamoDB table, HTTP API with Cognito JWT authorizer, and Lambda function).

### What Uses Mock Data or Simulation
- **Frontend State (`frontend/src/services/mock.ts`, `frontend/src/App.tsx`):**
  - Uses hardcoded fictional exchanges (`winter` / `WINTER26`, `friends` / `FRIENDS`, `old` / `PAST25`) in React state, resetting on every page refresh.
  - Hardcodes current user identity as `'me'` (`Alex Morgan`).
  - `/login` and `/signup` only store the display name in React state and display a demo hint.
  - `Exchange`, `Reveal`, and `Recovery` read and mutate `exchange.assignments` directly in browser memory.
  - `Exchange` uses client-side `makeDraw` and `Recovery` uses client-side `recoverDraw` (`frontend/src/services/draw.ts`), which re-runs `makeDraw` from scratch rather than minimizing changed assignments or locking committed gifts.
  - `/notifications` displays one static hardcoded demo notification; `/settings` disables email editing with `alex@example.com`.

### What Needs to Be Connected & Key Gaps Found
1. **No Frontend–Backend Connection:** `frontend` makes zero HTTP requests. `ExchangeService` and `AuthService` interfaces exist in `frontend/src/model/types.ts` but have no implementations.
2. **Backend Dependencies Not Installed:** `backend/src/node_modules` does not exist yet (only needed by `index.mjs` for `@aws-sdk/client-dynamodb` and `@aws-sdk/lib-dynamodb`; `api.mjs` and `matching.mjs` use Node built-ins only).
3. **No Local Server Runner:** `backend/` only exports a Lambda handler (`index.mjs`) and `makeHandler(store)` (`api.mjs`); there is no local HTTP server entrypoint for running without API Gateway / AWS SAM.
4. **CLI Tooling Gap:** Neither `sam` (AWS SAM CLI) nor `aws` (AWS CLI) is currently installed on this machine (`node`, `npm`, `docker`, `python`, and `git` are installed).
5. **Frontend–Backend Contract Mismatches:**
   - **Invite Codes vs. UUIDs:** Frontend uses short codes (`WINTER26`, 6-char random strings on create); backend uses UUID v4 (`e.id`) as both `id` and `code`, and validates `/events/:id` strictly against `/^\/events\/([0-9a-f-]{36})(?:\/([a-z-]+))?$/`.
   - **Exchange Status:** Frontend uses `'active' | 'completed'`; backend uses `'OPEN' | 'DRAWN' | 'COMPLETED' | 'CANCELLED'` plus `drawn: boolean`.
   - **Assignments & Wishes Privacy:** Frontend `Exchange` expects `assignments: Record<string, string> | null` and `Participant.wishes` for everyone; backend omits `assignments` and exposes only `wishlistReady: boolean` in `GET /events/:id`.
   - **Gift Statuses:** Frontend supports `'Not started' | 'Shopping' | 'Sent'`; backend supports `['Not started', 'Shopping', 'Purchased', 'Sent']` (forward-only) and requires `assignmentVersion`.
   - **Wishlist `image` Field:** Frontend wishlist modal accepts an optional `image` URL; backend `wishlist()` in `api.mjs` currently strips unknown fields and keeps only `id, name, price, url, priority`.
   - **Non-Participating Organiser (`participate: false`):** Supported by backend `POST /events`, missing from frontend `/create` form.
   - **Joining an Exchange:** Frontend `/join` only navigates to `/exchange/:id` if the code exists in memory; it never calls a join mutation to add the user to `participants`.
   - **Deadline Validation:** Backend requires `deadline >= today()` (UTC) on create and join, whereas existing demo fixture `WINTER26` has `deadline: '2026-12-10'` (in the past relative to `2026-12-17`).

---

## 3. User Roles

### 1. Organiser
The authenticated user who creates an exchange (`exchange.organiserId === user.sub`).
- **Participating Organiser (`participate: true`):** Included in `participants`, can manage their own wishlist, be included in restrictions, be assigned a recipient, reveal their recipient, update their gift status, and drop out (or be subject to dropout recovery).
- **Non-Participating Organiser (`participate: false`):** Excluded from `participants`. Can manage the exchange, view participant statuses (`wishlistReady`, `giftStatus`), edit restrictions, run the draw, and run dropout recovery, **but cannot** access `/wishlist` (`403`) or `/my-assignment` (`403`).

**Organiser Permissions:**
- Create an exchange (`POST /events`).
- View exchange summary, participant list (without other people's wishes or addresses), and restrictions (`GET /events/:id`).
- Share the invitation code/link.
- Remove any participant before the draw (`POST /events/:id/dropout` while `OPEN`).
- Add or remove mutual restricted pairs before the draw (`PUT /events/:id/restrictions`).
- Trigger the Secret Santa draw (`POST /events/:id/draw`).
- Preview and execute dropout recovery for any participant after the draw (`POST /events/:id/recovery-preview`, `POST /events/:id/dropout`).
- **Strictly Prohibited:** Never allowed to read the full `assignments` map or view individual assignment changes during draw or recovery.

### 2. Participant
Any authenticated user who joins an exchange via invite code/link (`joined === true` in `participants`).
- **Permissions:**
  - Join an `OPEN` exchange before the deadline (`POST /events/:id/join`, up to 30 participants).
  - View exchange overview and see which participants have joined and whether their wishlist is ready (`wishlistReady`), without seeing restrictions (`restrictions` omitted) or other participants' wishlists.
  - Read and update their own wishlist, city, and delivery note (`GET/PUT /events/:id/wishlist`) while status is `OPEN` or `DRAWN`.
  - View **only** their own assigned recipient (`GET /events/:id/my-assignment`) once drawn.
  - Update their own gift progress (`PATCH /events/:id/gift-status`) monotonically (`Not started` → `Shopping` → `Purchased` → `Sent`) with their current `assignmentVersion`.
  - Leave an exchange themselves (`POST /events/:id/dropout` with self ID), provided their gift is not `Purchased` or `Sent` after the draw.

---

## 4. End-to-End Workflow

1. **Local Demo Sign-In / Persona Selection:** User opens the app, logs in via a fictional demo persona (or switches personas in local dev mode to simulate multiple people such as Organiser and Participants).
2. **Create Exchange (Organiser):** Organiser opens `/create`, enters name, description, positive budget, currency, exchange date, joining deadline ($\ge$ today and $\le$ exchange date), city, and whether they are participating. Backend creates the exchange in `OPEN` state and generates an invitation ID/code.
3. **Invite & Join (Organiser → Participants):** Organiser copies the invite code or `/join?code=...` link from `/exchange/:id`. Participants open `/join` (or click the invite link), enter their display name and city, and join via `POST /events/:id/join`.
4. **Build Wishlists (Participants):** Each participant visits `/exchange/:id/wishlist` to add up to 15 gift ideas (`name`, `price`, `priority`, optional `url`) and a fictional delivery note. Backend marks `wishlistReady: true` on the exchange overview without exposing items to others.
5. **Configure Restrictions (Organiser):** While `OPEN`, organiser opens `/exchange/:id/restrictions` and adds mutual exclusion pairs (`[giverA, giverB]`).
6. **Run the Draw (Organiser):** When participants have joined, organiser clicks **Run the draw** on `/exchange/:id`. Backend calls `match()`, verifies a valid one-to-one assignment exists, sets `status = 'DRAWN'`, sets `assignmentVersion = 1`, and returns only `{ drawn: true, participantCount, version }`.
7. **Reveal Assignment & Track Gift Progress (Participants):** Each participant visits `/exchange/:id/reveal`, clicks **Reveal my recipient**, and fetches `GET /events/:id/my-assignment`. They see only their recipient's name, city, wishlist, and delivery note, and update their gift progress (`Not started` → `Shopping` → `Purchased` → `Sent`).
8. **Dropout Recovery (Organiser or Self-Leave):**
   - **Pre-draw (`OPEN`):** Participant is removed and any restrictions involving them are deleted.
   - **Post-draw (`DRAWN`):** Organiser opens `/exchange/:id/recovery`, selects the departing participant, and clicks **Check recovery** (`POST /events/:id/recovery-preview`). Backend verifies the departing user has not marked `Purchased` or `Sent`, computes the minimum-change replacement via Hungarian `repair()`, and returns only `{ affected, participants, version }`.
   - Organiser confirms (`POST /events/:id/dropout` with `version`). Backend removes the participant, updates assignments atomically, increments `assignmentVersion` and resets `giftStatus` to `'Not started'` **only** for givers whose recipient changed, and saves with optimistic concurrency.
   - Affected participants see an updated-assignment alert when they next refresh or visit `/exchange/:id/reveal`.

---

## 5. Functional Requirements

| Feature | Functional Requirements |
|---|---|
| **Demo Authentication & Persona Switcher** | Must allow signing in as a fictional user or switching between seeded fictional personas locally without AWS Cognito. Must provide a consistent `sub`, `name`, and `email` to the local API adapter. |
| **Create Exchange & Budget** | Must validate non-empty name (max 100 chars), optional description (max 500 chars), positive numeric budget ($\le 1{,}000{,}000$), 3-letter currency (`USD`, `INR`, `GBP`, `EUR`), valid `YYYY-MM-DD` dates with `today <= deadline <= date`, and `participate` boolean. |
| **Join via Code or Link** | Must support `/join` and `/join?code=...`. Must call `POST /events/:id/join` with participant name and optional city. Must allow idempotent re-join for existing members, and reject non-`OPEN` exchanges, past deadlines, or exchanges at the 30-participant limit. |
| **Wishlist & Delivery Notes** | Must allow joined participants (not non-participating organisers) to create, edit, and delete up to 15 wishlist items (`name`, `price`, `priority` in `Most wanted \| Nice to have \| Surprise me`, valid `http`/`https` optional `url`), plus `city` and `delivery` note (max 350 chars). Must persist via `PUT /events/:id/wishlist`. |
| **Restricted Pairs** | Organiser only, while `OPEN`. Must prevent self-pairs and duplicate pairs (treating `[A, B]` and `[B, A]` as equivalent). Must persist via `PUT /events/:id/restrictions`. |
| **Generate Secret Santa Draw** | Organiser only, while `OPEN`. Requires at least 2 joined participants. Must use `matching.mjs` (`match()`) on the backend so every participant gives to and receives from exactly one other participant, with zero self-assignments and zero violated restrictions. |
| **Private Recipient Reveal & Gift Status** | Must fetch `GET /events/:id/my-assignment` only on reveal/assignment view. Must display recipient details only to the matched giver. Must allow forward-only updates (`Not started` → `Shopping` → `Purchased` → `Sent`) via `PATCH /events/:id/gift-status` with `assignmentVersion` concurrency check. |
| **Dropout Recovery** | Post-draw (`DRAWN`), organiser (or departing participant) can preview via `POST /events/:id/recovery-preview` and apply via `POST /events/:id/dropout` with matching `version`. Must use `matching.mjs` (`repair()`) to lock `Purchased`/`Sent` givers and minimize changed assignments. Must reject dropout if departing participant is `Purchased`/`Sent` (`409`) or if no valid recovery exists (`422`). |
| **Demo Reset** | Must provide a clear local action (and CLI/script or API endpoint in dev mode only) to wipe local runtime state and restore fresh fictional seed exchanges with valid future dates. |

---

## 6. Local Development Architecture

The local development setup keeps the **business logic identical** to production while swapping only the cloud transport, database, and Cognito adapters at the boundaries.

```text
+-------------------------------------------------------------------+
|  Browser (React + Vite UI at http://127.0.0.1:5173)               |
|  - Existing routes, styles, and UX                                |
|  - LocalDevAuthAdapter (Dev Persona Switcher / Local Session)     |
|  - HttpExchangeService (fetch -> /events...)                      |
+---------------------------------+---------------------------------+
                                  | Vite dev proxy (/events -> :3001)
                                  v
+-------------------------------------------------------------------+
|  Local Dev Server Adapter (backend/local/dev-server.mjs)          |
|  - Dev-only HTTP server (Node http module)                        |
|  - DevAuthMiddleware: maps local dev bearer token -> JWT claims   |
|    { sub, name, token_use: 'access' } (BLOCKED in production)     |
|  - Invokes REAL backend/src/api.mjs -> makeHandler(store)         |
|  - Dev-only route: POST /__dev/reset (resets seed data)           |
+---------------------------------+---------------------------------+
                                  | Store interface (get/list/create/save)
                                  v
+-------------------------------------------------------------------+
|  Local Persistence Adapter (Development-Only)                     |
|  LocalDynamoStore (backend/local/dynamo-store.mjs)                |
|  - Uses @aws-sdk/client-dynamodb & @aws-sdk/lib-dynamodb          |
|  - Connects to http://127.0.0.1:8000 with dummy static creds      |
|    (accessKeyId: 'local', secretAccessKey: 'local') only          |
|  - Preserves exact optimistic version check (#v = :v)             |
+---------------------------------+---------------------------------+
                                  |
                                  v
+-------------------------------------------------------------------+
|  Docker: amazon/dynamodb-local (via docker-compose.yml)           |
|  - Runs DynamoDB Local on localhost:8000 (-sharedDb)              |
|  - Persists database files in a named Docker volume               |
+-------------------------------------------------------------------+
```

### Separation of Local vs. AWS Production Adapters
| Layer | Local Development Adapter | AWS Production Adapter |
|---|---|---|
| **Auth (Frontend)** | `LocalAuthService` (persona switcher + local session storage of active fictional `sub`, no real passwords) | `AmplifyAuthService` (AWS Amplify + Cognito User Pool SRP login/signup) |
| **Auth (Backend)** | `dev-server.mjs` verifies a dev-only local token format and builds `requestContext.authorizer.jwt.claims` | API Gateway HTTP API `CognitoJwt` authorizer validates real Cognito JWTs before invoking `index.mjs` |
| **API Runtime** | `backend/local/dev-server.mjs` calling `makeHandler(store)` from `backend/src/api.mjs` | AWS Lambda calling `handler` from `backend/src/index.mjs` |
| **Storage** | `LocalDynamoStore` connected to Docker `amazon/dynamodb-local` (`http://127.0.0.1:8000`, dummy credentials only, persistent Docker volume) | AWS DynamoDB Table (`Exchanges` in `template.yaml`) via `backend/src/index.mjs` |

---

## 7. Plan for Connecting Existing Frontend to Backend (Preserving UI)

The visual design (`frontend/src/style.css`), typography, landing page, sidebar layout, cards, modals, and route paths will be preserved. Changes are focused on data flow, types, and service adapters:

1. **Configure Vite Proxy (`frontend/vite.config.ts`):**
   - Proxy `/events` and `/__dev` to the local backend server (`http://127.0.0.1:3001`) during `vite dev`, or use `VITE_API_URL`.
2. **Update Domain Types (`frontend/src/model/types.ts`):**
   - Replace `Exchange.assignments` and `status: 'active' | 'completed'` with backend-aligned types: `status: 'OPEN' | 'DRAWN' | 'COMPLETED' | 'CANCELLED'`, `drawn: boolean`, `version: number`, `myParticipant: PublicParticipant | null`.
   - Update `Participant` view type (`PublicParticipant`) to expose `wishlistReady: boolean` instead of other users' `wishes` or `delivery`.
   - Add `'Purchased'` to `GiftStatus`: `'Not started' | 'Shopping' | 'Purchased' | 'Sent'`.
   - Add `AssignmentResponse` (`state: 'pending' | 'ready'`, `assignmentVersion`, `recipient`, `budget`, `currency`, `giftStatus`).
3. **Create Service Interfaces & Adapters (`frontend/src/services/`):**
   - `auth.ts`: `AuthService` interface with `LocalAuthService` (dev-only, gated by `import.meta.env.DEV && import.meta.env.VITE_AUTH_MODE === 'local'`) and a stub/adapter slot for future `CognitoAuthService`.
   - `api.ts`: `HttpExchangeService` implementing `list()`, `get(id)`, `create()`, `join(id, body)`, `getWishlist(id)`, `saveWishlist(id, body)`, `saveRestrictions(id, pairs)`, `runDraw(id)`, `getMyAssignment(id)`, `updateGiftStatus(id, status, assignmentVersion)`, `previewRecovery(id, participantId)`, `confirmDropout(id, participantId, version)`.
4. **Update `App.tsx` State & Pages:**
   - Replace `initialExchanges` and `makeDraw`/`recoverDraw` imports with async calls to `HttpExchangeService`, adding loading states and inline/toast API error messages.
   - Replace all hardcoded `'me'` comparisons with the signed-in user's `user.sub`.
   - **Dashboard:** Group `OPEN` and `DRAWN` exchanges under active exchanges; `COMPLETED` and `CANCELLED` under past exchanges.
   - **Create (`/create`):** Add optional `participate` toggle (default `true`) and `city` input so both participating and non-participating organisers can be tested.
   - **Join (`/join`):** Collect participant display name (pre-filled from signed-in user) and optional city; call `POST /events/:id/join` before navigating to `/exchange/:id`. *(Note: see Section 17 Decision #1 regarding UUID vs short invite code.)*
   - **Exchange (`/exchange/:id`):** Display `wishlistReady` status badge (`Ready` / `Not added`) instead of `wishes.length`. Replace the local "Add a demo participant" modal option with a clear dev-only hint or persona-switch shortcut (or dev-only quick-join helper that still creates real fictional participants via `POST /events/:id/join` rather than mutating client memory).
   - **Wishlist (`/exchange/:id/wishlist`):** Fetch from `GET /events/:id/wishlist` and save via `PUT /events/:id/wishlist`. Remove or resolve the unused `image` input mismatch (Decision #4).
   - **Reveal (`/exchange/:id/reveal`):** Fetch `GET /events/:id/my-assignment` on mount/focus; clear local state on sign-out or user switch. Add `'Purchased'` option to the gift status selector and send `assignmentVersion`. Compare `assignmentVersion` against last-seen version in session/memory to show an "Your assignment was updated after a dropout" banner if changed.
   - **Recovery (`/exchange/:id/recovery`):** Call `POST /events/:id/recovery-preview` and pass returned `version` into `POST /events/:id/dropout`. Allow removing the organiser only if not needed or allow self-dropout; disable/explain if the selected user's `giftStatus` is `'Purchased'` or `'Sent'`.

---

## 8. Development-Only Approach for Fictional Users and Local Data

To test multi-user flows (creating as Organiser, joining as Participants, hiding wishlists, running draw, revealing different recipients, updating gift progress to `Purchased`, and triggering dropout recovery) on a single browser:

- **Fictional Persona Roster (Dev Only):**
  - `user-alex` — Alex Morgan (`alex@example.com`, Brooklyn, NY)
  - `user-sophie` — Sophie Chen (`sophie@example.com`, Portland, OR)
  - `user-james` — James Wilson (`james@example.com`, Austin, TX)
  - `user-maya` — Maya Patel (`maya@example.com`, Chicago, IL)
  - `user-oliver` — Oliver Reed (`oliver@example.com`, Seattle, WA)
  - `user-emma` — Emma Brooks (`emma@example.com`, Denver, CO)
  - Custom fictional user creation (e.g., signing up with any name/email locally generates a deterministic or UUID-like dev `sub`).
- **Quick Persona Switcher:** In local dev mode, `/login` and a small dev-only switcher in the header/sidebar/settings let the demonstrator switch between fictional users with one click, triggering an immediate refetch of `/events` so the UI strictly reflects only what that user is authorized to see.
- **Seeded Exchanges (with Dynamic Future Dates):**
  - Seeder generates dates relative to today (e.g., `deadline = today + 7 days`, `date = today + 14 days`) so `POST /events/:id/join` does not fail backend deadline validation (`e.deadline >= today()`).
  - Pre-seeded exchanges mirror the original demo scenarios (one `OPEN` exchange organised by Alex ready to join/restrict/draw, one `DRAWN` exchange where Alex and friends can reveal and test dropout recovery, and one `COMPLETED` past exchange).
- **Fictional Data Rule:** All names, emails (`@example.com`), cities, wishlists, and delivery notes (`"Leave by the front porch planter (demo)"`) must be strictly fictional.

---

## 9. Privacy Requirements

Privacy is enforced by the backend contract and must not be weakened by frontend workarounds:
1. **Never Return the Full Assignment Map:** `GET /events`, `GET /events/:id`, `POST /events/:id/draw`, `POST /events/:id/recovery-preview`, and `POST /events/:id/dropout` must **never** include the `assignments` dictionary or any other giver's recipient.
2. **Organiser Blindness:** Even as `role: 'organiser'`, the organiser only receives `drawn: boolean`, `participantCount`, and aggregate `{ affected, participants, version }` during recovery. A non-participating organiser (`participate: false`) receives `403` on `/my-assignment` and `/wishlist`.
3. **Wishlist & Delivery Privacy:** `GET /events/:id` returns only `wishlistReady: boolean` per participant. A participant's `wishes` and `delivery` note are returned **only** on `GET /events/:id/wishlist` (to themselves) and `GET /events/:id/my-assignment` (to their assigned Secret Santa after the draw).
4. **Client State Hygiene:**
   - Remove `assignments` from the frontend `Exchange` model entirely.
   - Clear cached assignment/wishlist React state immediately when switching demo personas or signing out.
   - Never write `assignments`, `recipient`, `wishes`, or `delivery` notes to `localStorage` or `sessionStorage`. Only the local demo session identifier (persona `sub` / dev token) may be stored in `sessionStorage` or `localStorage` if desired for refresh persistence.
5. **No Token Logging:** Neither the local dev server nor `api.mjs` may log `Authorization` headers or tokens.

---

## 10. Simulated Local Authentication vs. Real Production Security

| Aspect | Simulated Local Auth (Dev Only) | Real Production Security (AWS Cognito + API Gateway) |
|---|---|---|
| **Identity Source** | Dev-only persona switcher or local login form creating a fictional `sub` | AWS Cognito User Pool (`UsernameAttributes: [email]`, `AutoVerifiedAttributes: [email]`) |
| **Credential Verification** | None; password is never verified or stored (fictional demo only) | Cognito `ALLOW_USER_SRP_AUTH` with enforced password policy (min 8 chars, upper, lower, number, symbol) |
| **Token Format** | Unsigned or HMAC-signed local dev token (`dev.<base64url-payload>`) parsed only by `backend/local/dev-server.mjs` | Cryptographically signed RS256 Cognito JWT **access token** (`token_use === 'access'`) |
| **Verification Boundary** | `dev-server.mjs` injects `requestContext.authorizer.jwt.claims` before calling `makeHandler(store)` | API Gateway HTTP API `CognitoJwt` authorizer validates signature, issuer, audience, and expiry before Lambda runs |
| **Risk / Security Boundary** | **Not a security boundary.** Anyone with local access can switch personas. | Enforces per-user authentication; users cannot impersonate another `sub`. |

### Production Safety Guardrails
- `backend/src/index.mjs` (the AWS Lambda entrypoint) and `backend/src/api.mjs` must **never** import, mount, or accept local dev auth tokens.
- `backend/local/dev-server.mjs` must explicitly refuse to start if `NODE_ENV === 'production'` or `AWS_LAMBDA_FUNCTION_NAME` is set.
- Frontend local auth adapter (`LocalAuthService`) must be gated behind `import.meta.env.DEV` / `VITE_AUTH_MODE === 'local'` and throw an error if `VITE_AUTH_MODE === 'local'` is detected in a production build (`import.meta.env.PROD`).

---

## 11. AWS SAM Requirements

### Existing Template Inspection (`backend/template.yaml`)
`backend/template.yaml` is valid-looking SAM YAML (`AWSTemplateFormatVersion: '2010-09-09'`, `Transform: AWS::Serverless-2016-10-31`) defining:
- Parameter: `FrontendOrigin` (default `http://localhost:5173`).
- `UserPool` & `UserPoolClient` (Cognito).
- `Exchanges` (DynamoDB `PAY_PER_REQUEST`, hash key `id: S`, SSE enabled).
- `Api` (`AWS::Serverless::HttpApi` with CORS and `CognitoJwt` authorizer).
- `Backend` (`AWS::Serverless::Function`, `nodejs22.x`, `Handler: index.handler`, `CodeUri: src/`, DynamoDB `GetItem`, `PutItem`, `Scan` permissions, routes `/events` and `/events/{proxy+}`).

**Requirement:** Preserve `backend/template.yaml` untouched (unless a bug is explicitly discovered and approved). Do not alter its production Cognito/DynamoDB definitions for local-only convenience.

### Current Local Tooling Reality
- On this machine, **`sam` (AWS SAM CLI) and `aws` (AWS CLI) are NOT installed**; `docker` (Client `29.1.3`, Compose `v2.40.3-desktop.1`), `node` `v24.12.0`, `npm`, and `python` are installed.
- **Docker Status Check:** At inspection time, the Docker Desktop daemon is **not running** (`open //./pipe/dockerDesktopLinuxEngine: The system cannot find the file specified`), so local image cache for `amazon/dynamodb-local` could not be inspected yet. If `amazon/dynamodb-local` is not already pulled locally, **internet access will be required for the initial image download** (`docker compose pull` / first `docker compose up -d`). Once downloaded, DynamoDB Local runs offline without an AWS account or real AWS credentials.
- SAM template linting/building has **not** been executed yet. We must **not** claim SAM validation, Cognito, or live AWS DynamoDB ran when only DynamoDB Local and the local Node dev server were used.

### How SAM Can Be Validated or Built Locally (Without an AWS Account)
Once the AWS SAM CLI is installed locally:
1. **Install backend dependencies** in `backend/src/` (`npm install --prefix backend/src`) so `CodeUri: src/` contains `@aws-sdk/client-dynamodb` and `@aws-sdk/lib-dynamodb`.
2. **Validate template locally (no AWS credentials needed for basic validation; `--lint` uses cfn-lint rules bundled in SAM CLI):**
   ```powershell
   sam validate --template-file backend/template.yaml --lint
   ```
3. **Build Lambda package locally (no AWS credentials needed):**
   ```powershell
   sam build --template-file backend/template.yaml
   ```
4. **Local Database vs. SAM Local API:**
   - **DynamoDB Local (`amazon/dynamodb-local` via `docker-compose.yml`)** runs the official AWS open-source DynamoDB Local container on `localhost:8000` with a persistent Docker volume and dummy static credentials (`local`/`local`).
   - Note limitation: `sam local start-api` primarily targets REST APIs and **does not** natively validate `AWS::Serverless::HttpApi` Cognito JWT authorizers against a live Cognito User Pool without real AWS resources or custom overrides. For full local demo execution without AWS credentials, the Node local dev server (`backend/local/dev-server.mjs`) backed by Docker DynamoDB Local is the primary runtime.

---

## 12. Data Persistence Expectations and Demo Reset

- **Persistence Requirement:** Unlike the current in-memory frontend mock (which loses all changes on browser refresh), local backend data **must persist across browser refreshes, backend restarts, and Docker container restarts**.
- **Storage Mechanism (Docker + DynamoDB Local):**
  - `docker-compose.yml` in the project repository starts `amazon/dynamodb-local` on port `8000` (`-jar DynamoDBLocal.jar -sharedDb -dbPath /home/dynamodblocal/data`) mounted to a named Docker volume (e.g., `dynamodb_local_data:/home/dynamodblocal/data`).
  - A development-only backend adapter (`backend/local/dynamo-store.mjs`) configures `DynamoDBClient` with `endpoint: 'http://127.0.0.1:8000'`, `region: 'us-east-1'`, and explicit dummy static credentials (`accessKeyId: 'local'`, `secretAccessKey: 'local'`) so it **never** reads or requires `~/.aws/credentials`, AWS SSO, or environment AWS keys. It must throw/refuse to load if `NODE_ENV === 'production'` or `AWS_LAMBDA_FUNCTION_NAME` is set.
  - `backend/src/index.mjs` remains completely separate for cloud AWS Lambda + AWS DynamoDB.
  - A local setup script (e.g., `backend/local/init-db.mjs` / npm script) creates the local `Exchanges` table (`KeySchema: [{ AttributeName: 'id', KeyType: 'HASH' }]`) if it does not already exist, and seeds fictional exchanges when empty.
- **Resetting Demo Data:**
  - **In-UI Control (Dev Mode Only):** A visible **"Reset demo data"** button (in Settings or a compact Dev Mode bar) calls `POST /__dev/reset` (only mounted by `dev-server.mjs`), which clears all items from the local `Exchanges` table, re-seeds the fictional exchanges with future dates, and refreshes UI state.
  - **CLI Reset Command:** A PowerShell/npm reset command (e.g., `npm --prefix backend/local run reset-demo` or `node backend/local/reset-db.mjs`) deletes/recreates or clears and re-seeds the `Exchanges` table in DynamoDB Local (or `docker compose down -v` for a full volume wipe).

---

## 13. Error and Empty States

### Empty States (Already Styled, Must Connect to Real Data)
- **Dashboard:** No active exchanges (shows create card/prompt) and no past exchanges (`"No past exchanges just yet."`).
- **Participants Table:** Only the organiser has joined (`1` participant; draw blocked until $\ge 2$).
- **Wishlist:** Empty state (`"Your wishlist is a blank canvas."`) with CTA to add first idea.
- **Restrictions:** Empty state (`"No restrictions yet. Everyone can draw anyone else."`).
- **Reveal (Pre-draw):** `"The secret is still a secret."` (`state === 'pending'`).
- **Reveal (Non-participant or Removed):** `"No assignment available."` (`403` / `404`).
- **Notifications:** `"You're all caught up."` when no unread updates exist.

### Error States (Mapped from Backend HTTP Statuses)
| Scenario | Backend Status | Required UI Behavior |
|---|---|---|
| Missing/invalid session | `401` | Redirect to `/login` (or prompt persona selection) with clear message. |
| Insufficient permission (non-organiser editing restrictions/draw, non-participant opening wishlist/reveal) | `403` | Show clear permission error banner/state and hide/disable unauthorised actions. |
| Unknown exchange ID / non-member accessing exchange | `404` | Show `"We couldn't find that exchange"` / invalid invite code error on `/join` or `/exchange/:id`. |
| Joining past deadline, joining closed exchange, or $\ge 30$ participants | `409` | Display backend error message inline on `/join` (`"Exchange is closed"` / `"Maximum 30 participants"`). |
| Optimistic concurrency conflict (stale `version` on recovery or `assignmentVersion` on gift status) | `409` | Prompt user to refresh/re-preview (`"Exchange changed; preview again"` or `"Assignment changed; refresh first"`). |
| Departing participant has `Purchased` or `Sent` gift status | `409` | Block automated recovery and show `"Departing participant has committed a gift; coordinate manually"`. |
| Exchange serialized size exceeds 350 KB limit | `413` | Show `"Exchange storage limit reached; shorten wishlists."` inline on wishlist save. |
| **Impossible Draw** (e.g., $< 2$ participants, or restrictions leave no valid Hamiltonian/bipartite matching) | `422` | Keep draw modal open and display `"No valid draw. Review restrictions or add participants."` No partial draw saved. |
| **Impossible Recovery** (e.g., remaining people + restrictions + `Purchased`/`Sent` locks cannot form a valid draw) | `422` | Display `"No valid recovery without changing a committed gift or restriction."` Retain original assignments intact. |
| Validation errors (invalid URL, deadline $>$ date or $<$ today, $> 15$ wishes, backward gift status) | `400` | Display specific validation message inline near the offending form. |

---

## 14. Testing and Acceptance Criteria

### Automated Tests Required
1. **Backend Unit & API Tests (`backend/test/backend.test.mjs`):**
   - Preserve all 6 existing tests (restricted matching, impossible matching, minimum-change dropout, brute-force optimality oracle, end-to-end `makeHandler` privacy/auth/versioning).
   - Add integration tests against DynamoDB Local (`LocalDynamoStore` persistence across restarts/queries, `ConditionalCheckFailedException` on stale `version`, `create` duplicate protection, and demo reset seeding).
2. **Frontend Tests & Static Checks:**
   - `npm --prefix frontend run typecheck` (`tsc -b`) must pass with 0 errors.
   - `npm --prefix frontend run build` (`vite build`) must succeed cleanly.
   - Keep `frontend/src/services/draw.test.ts` passing (or mark legacy client-side helper as unused/test-only if retained).
   - Add unit/integration tests for the frontend API adapter / error mapping and privacy checks (verifying no `assignments` field is ever stored or read on `Exchange`).
3. **End-to-End Local Verification (Manual or Automated):**
   - Full browser flow against the running local backend server and Docker DynamoDB Local across multiple personas, including private assignment access and impossible draws/recoveries.

### Acceptance Criteria
- [ ] `docker-compose.yml` starts DynamoDB Local with a named Docker volume, and data persists across container restarts.
- [ ] Complete app runs locally (Docker DynamoDB Local + local backend + Vite frontend) with **zero AWS account, real AWS credentials, or payment method** (dummy SDK credentials only).
- [ ] Organiser can create an exchange with a budget, share an invite code/link, add restrictions, and run a draw.
- [ ] Multiple fictional users can join, save wishlists/delivery notes, and only see their own assigned recipient on `/reveal`.
- [ ] Inspecting network responses (`GET /events`, `GET /events/:id`, `POST /events/:id/draw`, `POST /events/:id/recovery-preview`) confirms the full `assignments` map and other participants' private wishlists/addresses are **never** returned to the browser or organiser.
- [ ] Post-draw dropout preview returns only aggregate counts (`affected`, `participants`), minimizes changed assignments using `matching.mjs`, respects `Purchased`/`Sent` locks, and updates `assignmentVersion` only for affected givers.
- [ ] Impossible draws and impossible recoveries display clear `422`/`409` errors and leave exchange state unchanged.
- [ ] Refreshing the browser and restarting containers preserves exchanges, wishlists, draws, and gift statuses; running the reset command or clicking **Reset demo data** restores the initial fictional seed state.
- [ ] `backend/template.yaml`, `backend/src/matching.mjs`, `backend/src/api.mjs`, and `backend/src/index.mjs` remain valid and production-ready without dev-auth backdoors.
- [ ] README includes clear Windows PowerShell commands for starting Docker/DynamoDB Local, creating the table, resetting demo data, starting the backend, and starting the frontend.

---

## 15. Step-by-Step Implementation Plan

### Blockers & Prerequisites to Resolve First
1. **Start Docker Desktop & Check `amazon/dynamodb-local` Image:** Docker daemon is not currently running on this machine. Start Docker Desktop; if `amazon/dynamodb-local` is not cached locally, internet access is needed for the initial pull.
2. **Install Backend AWS SDK Dependencies:** `backend/src/node_modules` does not exist yet (`@aws-sdk/client-dynamodb`, `@aws-sdk/lib-dynamodb` in `backend/src/package.json`), which are required by the local DynamoDB adapter (`dynamo-store.mjs`) as well as `index.mjs` and `sam build`.
3. **Confirm Repo Layout (`e:\hackathon\backend` vs `e:\hackathon\frontend\backend`):** Decide whether to keep `backend/` at `e:\hackathon\backend\` or move it into `e:\hackathon\frontend\backend\` per `backend/README.md`.
4. **Resolve Remaining Contract Decisions (Section 17):** UUID invite codes vs short codes (like `WINTER26`), wishlist `image` field, `participate` toggle, and `/notifications` behavior.

### Phased Implementation Steps
1. **Phase 1 — Docker Compose & Local DynamoDB Setup:**
   - Add `docker-compose.yml` running `amazon/dynamodb-local` on port `8000` with a named Docker volume (`dynamodb_local_data`).
   - Add `backend/local/init-db.mjs` (table creation script for `Exchanges`) and `backend/local/reset-db.mjs` (clear + re-seed fictional exchanges with dynamic future dates).
2. **Phase 2 — Development-Only Backend Adapter & Dev Server (`backend/local/`):**
   - Implement `dynamo-store.mjs` using `@aws-sdk/client-dynamodb` and `@aws-sdk/lib-dynamodb` pointed at `http://127.0.0.1:8000` with dummy credentials (`accessKeyId: 'local'`, `secretAccessKey: 'local'`, `region: 'us-east-1'`) and production-env guardrails.
   - Implement `dev-server.mjs` wrapping `backend/src/api.mjs`'s `makeHandler(store)`, parsing dev-only local auth tokens, enforcing production-env guardrails, and exposing `POST /__dev/reset` and `GET /__dev/personas`.
   - Add tests verifying `dynamo-store.mjs` CRUD, optimistic concurrency, and reset against DynamoDB Local.
3. **Phase 3 — Frontend Types, Service Layer & UI Connection (`frontend/src/`):**
   - Update `frontend/src/model/types.ts` to match backend DTOs (remove `assignments`, add `drawn`, `version`, `wishlistReady`, `'Purchased'` gift status, `assignmentVersion`).
   - Implement `AuthService` (`LocalAuthService` strictly gated to dev mode) and `HttpExchangeService`.
   - Configure `frontend/vite.config.ts` proxy for `/events` and `/__dev` to local backend.
   - Wire `App.tsx` pages (`/create`, `/join`, `/exchange/:id`, `/restrictions`, `/wishlist`, `/reveal`, `/recovery`, `/settings`) to backend endpoints, add dev persona switcher and **Reset demo data** button, and clear private state on user switch/sign-out.
4. **Phase 4 — Testing & Documentation:**
   - Update README with Windows PowerShell commands for Docker, DynamoDB Local table creation/reset, backend dev server, and frontend Vite dev server.
   - Run `node --test backend/test/backend.test.mjs`, local DynamoDB integration tests, `npm --prefix frontend run typecheck`, `npm --prefix frontend run build`, and `npm --prefix frontend test`.
   - Perform end-to-end local multi-persona browser walkthrough (including private assignment checks, impossible draws, and dropout recovery).
   - (Optional if SAM CLI is installed later) Run `sam validate --lint` and `sam build` against `backend/template.yaml`.

---

## 16. What Remains Unfinished Before a Real AWS Deployment

Even after completing the local full-stack milestone, the following items are **out of scope locally** and must be completed before deploying to AWS:
1. **Real Cognito Frontend Integration:** Install `aws-amplify` in `frontend/`, implement `CognitoAuthService` (`signUp`, `confirmSignUp`, `signIn`, `signOut`, `fetchAuthSession`), and remove/disable dev persona UI in production builds.
2. **AWS CLI & SAM CLI Setup + Deployment:** Install AWS CLI and SAM CLI, run `sam validate --lint`, `sam build`, and `sam deploy --guided` in a real AWS account, and populate `VITE_API_URL`, `VITE_COGNITO_USER_POOL_ID`, and `VITE_COGNITO_CLIENT_ID`.
3. **Production CORS & Hosting:** Set `FrontendOrigin` parameter in `template.yaml` to the deployed HTTPS origin (e.g., Amplify Hosting / CloudFront).
4. **Scalability & Production Hardening (noted in `backend/README.md`):**
   - Replace DynamoDB `ScanCommand` in `backend/src/index.mjs` `list()` with a user-membership index (GSI or membership table) and pagination.
   - Add API Gateway throttling / rate limiting and CloudWatch alarms.
   - Add real email/push notification delivery (SES/SNS/EventBridge) for invites, draw completion, and assignment-change alerts after dropout recovery.
   - Add real event lifecycle transitions to `COMPLETED` and `CANCELLED` (currently `api.mjs` only transitions `OPEN` → `DRAWN`).
   - Run security, penetration, and accessibility audits against the live AWS stack.

---

## 17. Risks, Assumptions, and Decisions Needed from You

### Key Risks
- **UUID Invite Codes vs. Human-Friendly Codes:** In `backend/src/api.mjs`, `code` is set to the 36-character UUID `e.id` and routes strictly match UUIDs. If users expect short codes like `WINTER26`, `/join` will fail unless we add a code index/lookup or keep UUID links/codes.
- **Unmodified Backend vs. Minor Backend Additions:** `api.mjs` drops `Wish.image` and has no `/notifications` endpoint. Adding those requires touching `api.mjs` (or handling them as local-only/omitted).
- **Single-Browser Demo Caching:** If the organiser and participant are tested in the same browser via persona switching, forgetting to clear React state on switch could temporarily show stale recipient data until refetched.
- **External Network Assets:** `frontend/index.html` and `frontend/src/style.css` load Google Fonts and Unsplash photos; offline demos fall back to system fonts and solid background colors.

### Assumptions
- All participants and data in the local hackathon demo are 100% fictional.
- Local development will run on Node.js v24.12.0 (already installed) with `backend/` and `frontend/` running concurrently on localhost ports (e.g., `127.0.0.1:5173` and `127.0.0.1:3001`).
- Existing `backend/src/matching.mjs` and `backend/src/api.mjs` rules (max 30 participants, max 15 wishes, 350 KB exchange size cap, `Purchased`/`Sent` lock during recovery) are the authoritative business rules.

### Decisions Confirmed & Implemented
1. **Invite Codes (Decided):** UUID-based invitation links (`/join?code=<uuid>`) matching `backend/src/api.mjs` directly.
2. **Local Persistence Engine (Decided):** **Docker + DynamoDB Local (`amazon/dynamodb-local`)** with a named Docker volume (`dynamodb_local_data`), `docker-compose.yml`, dev-only `dynamo-store.mjs` using dummy SDK credentials only, table init script (`init-db.mjs`), and reset command (`reset-db.mjs` + `POST /__dev/reset`).
3. **Repository Folder Layout (Decided):** `backend/` moved into `E:\hackathon\frontend\backend\` inside the Git repository, with `docker-compose.yml` at `E:\hackathon\frontend\docker-compose.yml`.
4. **Wishlist `image` URL Field (Decided):** Preserved optional `image` URLs on wishlists with `http`/`https` validation in `backend/src/api.mjs`.
5. **Non-Participating Organiser Option (Decided):** Added `"I’m participating in this exchange"` checkbox (default checked) on `/create` (`participate` flag).
6. **Notifications Page (Decided):** Kept minimal, surfacing assignment-change alerts (`assignmentVersion > 1`) and ready-to-reveal notices for the signed-in participant.
