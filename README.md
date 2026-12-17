# Secret Santa, Sorted.

A responsive, fictional Secret Santa frontend built with React, Vite, TypeScript, Tailwind CSS, React Router, Lucide and Framer Motion.

## Run locally

Requires Node.js 22 or later (Node 24 recommended).

```bash
npm install
npm run dev
```

Open the URL shown in the terminal. `npm run build` runs TypeScript and creates a production build; `npm run typecheck` runs TypeScript alone; `npm test` exercises draw and recovery constraints. `npm run dev -- --host 0.0.0.0` exposes the app to the local network if desired.

## Explore the demo

Visit the dashboard via **Explore the demo instead** on the login page, or go directly to `/dashboard`. The two active example exchanges show organiser and participant perspectives. The Winter Circle is ready for a draw; Friendsmas has a completed draw ready to reveal. You can also create an exchange and use **Invite people → Add a demo participant** to simulate people joining. To join an existing demo exchange, try code `WINTER26`.

- A draw assigns each active person exactly one unique recipient, prevents self-assignment and treats restrictions as mutual. If constraints cannot be satisfied, an error is shown.
- Recovery previews aggregate numbers, validates a complete replacement draw and requires confirmation. It may change more assignments than necessary. The interface does not display individual assignments to the organiser.
- Wishlists, restrictions, participant changes, gift progress, settings and notifications are simulated in memory and reset on refresh. Invitation links and account forms are demonstrations; they do not deliver invitations or authenticate anyone.
- This is **not a security boundary**: the fictional data and all mock assignments are present in client memory, and a technically capable user can inspect them. Never use real credentials, personal addresses, real participants or actual secret assignments in this demo. No passwords, addresses, or assignment data are written to localStorage.
- Fonts and photographs are loaded from Google Fonts and Unsplash and require network access. Fallback fonts and background colors are provided when unavailable.

## Routes

| Route | Purpose |
| --- | --- |
| `/` | Landing page |
| `/login`, `/signup` | Demo account forms |
| `/dashboard` | Active and past exchanges |
| `/create`, `/join` | Create or find an exchange |
| `/exchange/:id` | Organiser or participant exchange overview |
| `/exchange/:id/restrictions` | Mutual exclusions (organiser) |
| `/exchange/:id/wishlist` | Wishlist and fictional delivery notes |
| `/exchange/:id/reveal` | Private-looking recipient reveal and progress |
| `/exchange/:id/recovery` | Aggregate dropout recovery preview and confirmation |
| `/notifications`, `/settings` | Demo notifications and profile |

## Architecture and integration

- `src/model/types.ts`: typed domain models and service interfaces.
- `src/services/mock.ts`: fictional seed data and formatting helpers.
- `src/services/draw.ts`: client-side mock matching and recovery algorithm; `draw.test.ts` tests its invariants.
- `src/App.tsx`: route composition, in-memory store, shared UI and page flows.
- `src/style.css`: design system, layout and responsive styles; Tailwind is configured through the Vite plugin.

For a real release, implement `AuthService` and `ExchangeService` using Amplify/Cognito and authenticated API Gateway/Lambda endpoints backed by DynamoDB. Move all assignment generation and recovery to the server, enforce authorisation for every read and mutation, return each participant only their own recipient, and return only aggregates to organisers. Add durable transactions, concurrency control, invitation delivery, real notifications, protected wishlists and accessibility/security testing. Do not rely on client-side routing or hidden UI as access control. No AWS resources are provisioned by this project.
