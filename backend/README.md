# Secret Santa, Sorted — AWS backend

Backend package for the React/Vite frontend, located as a sibling folder at `E:\hackathon\backend\`.

## Local Development (Docker DynamoDB Local, No AWS Account Needed)

See the root [README.md](../README.md) for full Windows PowerShell setup commands (`docker compose up -d`, `npm --prefix backend run db:init`, `npm --prefix backend run dev`, `npm --prefix backend run db:reset`).

Development-only adapters live in `backend/local/` (`config.mjs`, `dynamo-store.mjs`, `seed.mjs`, `init-db.mjs`, `reset-db.mjs`, `dev-server.mjs`) and refuse to load when `NODE_ENV=production` or `AWS_LAMBDA_FUNCTION_NAME` is set. `backend/src/index.mjs` and `backend/template.yaml` remain separate for AWS deployment.

> **Documented additions to `backend/src/api.mjs`:**
> 1. `wishlist()` validates and preserves optional `image` URLs (`http:`/`https:`, max 500 chars) alongside `url`.
> 2. `view()` includes the caller's own `assignmentVersion` inside `myParticipant` (never exposed on `participants[]` for other users) so affected participants see when their assignment changed after a dropout recovery.

## Requirements and installation

- Node.js 22 or later (for local tests)
- AWS account with permissions to create IAM roles, Lambda, API Gateway HTTP APIs, Cognito user pools and DynamoDB tables
- AWS CLI and AWS SAM CLI installed
- AWS credentials configured locally (prefer an AWS SSO/profile; never commit credentials)

The SAM deployment creates AWS resources and may incur charges. Review the account and region before deploying.

Run in PowerShell:
```powershell
cd E:\hackathon\backend
node --test test/backend.test.mjs
aws sts get-caller-identity
sam validate --lint
sam build
sam deploy --guided
```

Suggested stack name: `secret-santa-sorted`. Choose a region accessible to your team. Set FrontendOrigin to the exact origin of your Vite dev server, e.g. `http://127.0.0.1:5173` or `http://localhost:5173`. When deploying Amplify Hosting, update this parameter to your deployed HTTPS origin. Confirm the deployment prompts yourself after reviewing the changes.

Copy the CloudFormation outputs into frontend environment variables (not secret credentials):
```dotenv
VITE_API_URL=https://YOUR_API_ID.execute-api.YOUR_REGION.amazonaws.com
VITE_COGNITO_USER_POOL_ID=YOUR_POOL_ID
VITE_COGNITO_CLIENT_ID=YOUR_APP_CLIENT_ID
```

## API contract

All routes use a Cognito **access token**, not an ID token, in the `Authorization: Bearer TOKEN` header. JSON input and output. API Gateway validates the JWT; the backend checks token type, membership and organiser permissions. The bearer token is never logged. Dates are YYYY-MM-DD; deadline comparisons use UTC.

| Method | Route | Input / purpose |
|---|---|---|
| POST | /events | name, description, budget, currency, date, deadline, participate, participantName, city |
| GET | /events | exchanges visible to authenticated user |
| GET | /events/:id | event summary, participant statuses, role, drawn flag, version, myParticipant; no assignment map |
| POST | /events/:id/join | name, city; id is the invitation code |
| GET | /events/:id/wishlist | only the signed-in participant's items, city, delivery |
| PUT | /events/:id/wishlist | items: [{name,price,url,priority}], city, delivery |
| PUT | /events/:id/restrictions | pairs: [[giverId,receiverId]]; two-way exclusions, organiser only |
| POST | /events/:id/draw | no body, organiser only; returns aggregate count |
| GET | /events/:id/my-assignment | own assignment only; recipient name, wishlist, address, assignmentVersion |
| PATCH | /events/:id/gift-status | status: Not started / Shopping / Purchased / Sent; assignmentVersion |
| POST | /events/:id/recovery-preview | participantId; returns affected count, participants, version only |
| POST | /events/:id/dropout | participantId, version from preview; removes participant and applies recovery atomically |

Nonparticipants cannot read event details. Anyone with a valid invitation UUID and an account can join before the deadline. Organisers can remove a participant; participants can leave themselves. A nonparticipating organiser cannot reveal an assignment. A participating organiser has the same reveal access as an ordinary participant. Wishlist priority values correspond to the current frontend: Most wanted, Nice to have, Surprise me.

HTTP responses: 400 validation error, 401 missing/invalid authentication, 403 insufficient privilege, 404 not found or membership required, 409 stale version/state, 413 storage limit, 422 impossible matching, 500 unexpected backend failure. No partial assignment is saved when recovery is impossible.

## Frontend integration steps (not yet implemented)

Install AWS Amplify's frontend library from the frontend root: `npm install aws-amplify`. Configure Cognito from SAM outputs. Replace the mock login with real signUp/confirmSignUp/signIn/signOut and fetchAuthSession. Use the signed-in Cognito user's sub as their identity, not the hard-coded "me" in App.tsx.

Important: the old Exchange type exposes the complete `assignments` record. Replace that field with `drawn: boolean` and fetch `my-assignment` only on the reveal page. Never fetch all assignment data in the browser. Replace the frontend context's initialExchanges and local mutation helpers with HTTP requests. Replace the local draw and recovery functions with the endpoints above, including the preview version on confirmation. Update participant types to show wishlistReady instead of other participants' wishes. Keep the private wishlist and address in the dedicated endpoints. Change statuses to OPEN/DRAWN/COMPLETED/CANCELLED (only OPEN and DRAWN are currently transitioned by this MVP). Update auth, signup verification and protected routes; show errors from the backend.

Example API adapter (after configuring Amplify):
```ts
import { fetchAuthSession } from 'aws-amplify/auth';

export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const { tokens } = await fetchAuthSession();
  const token = tokens?.accessToken?.toString();
  if (!token) throw new Error('Please sign in.');
  const response = await fetch(import.meta.env.VITE_API_URL + path, {
    method,
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.message ?? 'Request failed');
  return result as T;
}
```

The per-giver assignmentVersion increases only when their assignment changes. Compare versions on refresh/poll to display an updated-assignment alert; do not expose other givers' assignments or send the organiser individual recipient changes. The reveal page should fetch fresh data on focus and clear stale recipient data when the user signs out.

## Design and limitations

- Hungarian algorithm, O(n³): forbidden edges are excluded; initial receiver order is randomized (not a uniform sampler of all possible valid draws). Dropout minimizes the number of changed remaining assignments.
- Purchased and Sent assignments are locked; a departing participant who has purchased/sent a gift requires manual coordination. If no feasible recovery exists, return 422/409 and retain the original draw rather than partially changing it.
- DynamoDB stores one aggregate per exchange; bounded to 30 participants, 15 wishlist items each, and a conservative serialized size limit. A version-conditional write prevents last-write-wins races. Event listing uses a paginated scan; a production design should use a membership index, pagination, rate limiting, and operational alerts.
- The organiser never gets an assignment map from the backend. A previously revealed assignment/address cannot be revoked from human memory.
- The backend MVP does not send email/push notifications, support payment or shipping integrations, or automatically resolve committed purchased gifts. The frontend is still mock-based until connected. No AWS resources have been deployed or tested live; integration and SAM validation must be run in your account.
- Cognito login, invite and recovery should be tested against a real test stack before launch.

## Git

From the frontend repository root:
```powershell
git add backend
git diff --cached --stat
git commit -m "Add AWS backend and constraint-aware recovery"
git push origin main
```

Do not commit `.aws-sam/`, dependency folders, credentials or local deployment config containing confidential values.
