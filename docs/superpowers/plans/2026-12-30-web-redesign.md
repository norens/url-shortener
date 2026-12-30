# Web redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the web interface with the approved sparse single-column design.

**Architecture:** Colour tokens in `globals.css`, a page shell and three form primitives, then one page at a time on top of the existing hooks and API client. All work lands on one branch, so production never shows two designs.

**Tech Stack:** Next.js 16 App Router on OpenNext, React 19, Tailwind 4, SWR, next-themes, vitest with Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-30-web-redesign-design.md`

**Requires:** `2026-12-30-link-features.md` deployed (`short_url`, `top_referers`, `alias` in `PATCH`, the `code+` redirect).

## Global Constraints

- Tokens, sizes and copy exactly as in the spec's "Visual system" and "Screens". `link` blue only on short links and the focus ring.
- No gradients, shadows, cards, decorative icons, or raw hex and `gray-*` classes in components.
- No new dependencies. Middleware stays in `middleware.ts`: OpenNext needs Edge middleware.
- Read the bundled Next.js 16 docs before using an API that may have changed.
- No code comments. One-line English commit messages, signed, without co-author lines. Branch and PR.
- Merge and deploy only on the owner's explicit yes.

## Review Focus

1. The clipboard is refused after an awaited request (Safari): the link is still created and the status says "Created", not "Copied" (Task 4).
2. Enter pressed twice while creating makes one link (Tasks 3 and 4).
3. Pasting while the cursor is in another field or the edit form is not hijacked (Task 4).
4. After a rename the browser moves to the new address instead of showing "not found" (Task 5).
5. A stored destination that is not `http(s)` is shown as text, never as a link (Task 6).

## File map

All under `apps/web/src`.

| File | Responsibility |
|---|---|
| `app/globals.css`, `app/layout.tsx` | tokens, font, metadata |
| `components/Page.tsx` | header, 640 px column |
| `components/ui.tsx` | `Button`, `TextField`, `StatusLine` |
| `lib/links.ts` | pure helpers for links |
| `components/LinkRow.tsx`, `components/EditLinkForm.tsx` | list row, in-place edit |
| `components/analytics/ClicksChart.tsx`, `Breakdown.tsx` | bars, percentages |
| `app/p/[code]/page.tsx` | public preview |

Deleted when their last user goes: `components/landing/*`, `Sidebar`, `Header`, `MobileNav`, `CreateLinkDialog`, `QUrlLogo`, `theme-toggle`, `analytics/{DeviceBreakdown,CountryList,PeriodSelector,RecentScans}`.

---

### Task 1: Tokens, shell and primitives

**Files:** Modify `app/globals.css`, `app/layout.tsx`. Create `components/Page.tsx`, `components/ui.tsx`. Test `__tests__/ui.test.tsx`.

**Interfaces:** Produces:

```ts
Page(props: { action?: { href: string; label: string }; children: ReactNode })
Button(props: ComponentProps<"button"> & { variant?: "primary" | "outline" | "plain" })
TextField(props: ComponentProps<"input"> & { label: string; hideLabel?: boolean; hint?: string })
StatusLine(props: { children?: ReactNode; tone?: "mute" | "danger" })
```

Tailwind colours `bg`, `ink`, `mute`, `line`, `edge`, `link`, `danger`.

- [ ] **Step 1: Failing tests:** `TextField` ties its label and hint to the input (`getByLabelText`, `aria-describedby`); `Button` defaults to `type="button"`; `StatusLine` has role `status` and exists when empty; `Page` renders "Qurl" linking to `/` and the action link.
- [ ] **Step 2: Run** `pnpm --filter web test`. Expected: FAIL.
- [ ] **Step 3: Implement.** Tokens are CSS variables on `:root` and `.dark`, mapped in `@theme inline`. Load `Schibsted_Grotesk` through `next/font/google`, weights 400 and 500. Global `:focus-visible` is a 2 px `link` outline with a 2 px offset.
- [ ] **Step 4: Run tests, typecheck, lint.** Expected: pass.
- [ ] **Step 5: Commit** `Add design tokens, page shell and form primitives`.

### Task 2: Link helpers

**Files:** Create `lib/links.ts`. Modify `hooks/useCopyToClipboard.ts`, `lib/api.ts`. Test `__tests__/links.test.ts`.

**Interfaces:** Produces:

```ts
parseLongUrl(text: string): string | null      // normalised URL to send, or null for a search
withoutScheme(url: string): string             // for display: no scheme, no "www.", no trailing "/"
linkState(link: { is_active: boolean; expires_at: string | null }, now?: Date): "active" | "expired" | "off"
httpHref(url: string): string | undefined      // the URL when http(s), else undefined
copy(text: string): Promise<boolean>           // from useCopyToClipboard; false when refused
errorMessage(body: unknown, status: number): string  // exported from lib/api.ts
```

- [ ] **Step 1: Failing tests:**

```ts
it.each([
  ["https://example.com", "https://example.com"],
  ["  http://a.co/x  ", "http://a.co/x"],
  ["notion.so/notes", "https://notion.so/notes"],
  ["github.com", null], ["my cv", null], ["cv", null], ["", null],
  ["https://", null], ["ftp://a.co/x", null], ["javascript:alert(1)", null],
  ["and/or", null], ["see example.com/x now", null],
])("parses %j", (text, url) => expect(parseLongUrl(text)).toBe(url));
```

`linkState`: off wins over expired. `httpHref("javascript:alert(1)")` is `undefined`. `copy` resolves `false` when `writeText` rejects, and `copied` stays `null`. `errorMessage` returns a string `error` as is, the first `error.issues[].message` when `error` is a validation object, and otherwise `Something went wrong (<status>)`; `apiFetch` uses it.

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement**, returning the user's own trimmed text (plus `https://` when missing), not a re-serialised URL.
- [ ] **Step 4: Run.** Expected: pass.
- [ ] **Step 5: Commit** `Add link parsing and display helpers`.

### Task 3: Landing

**Files:** Rewrite `app/page.tsx`. Create `components/ShortenForm.tsx`. Delete `components/landing/*`. Rewrite `__tests__/landing.test.tsx`.

**Interfaces:** Consumes Tasks 1 and 2.

- [ ] **Step 1: Failing tests:** heading "Make a long link short"; no "Pro" or "Business" text; submitting posts `{url}` to `/api/shorten/anonymous` and shows the returned `short_url` with "Copy"; bare `github.com` is sent as `https://github.com` here, since this field never searches; an API error's message, including a 400 validation error, is shown through `errorMessage` and the typed text is kept; two quick submits send one request.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** The page is a server component; only the form is a client component. The form adds `https://` when the scheme is missing and does not use `parseLongUrl`; its input is `type="text"` with `inputMode="url"`, so the browser does not reject a bare domain.
- [ ] **Step 4: Run.** Expected: pass.
- [ ] **Step 5: Commit** `Rebuild the landing page around one field`.

### Task 4: Links list and quick create

**Files:** Rewrite `app/(dashboard)/layout.tsx`, `app/(dashboard)/links/page.tsx`. Create `components/LinkRow.tsx`. Delete `CreateLinkDialog`, `Sidebar`, `Header`, `MobileNav`. Test `__tests__/links-page.test.tsx`.

**Interfaces:** Consumes Tasks 1 and 2; `LinkWithClicks.short_url`. Produces `LinkRow(props: { link: LinkWithClicks; copied: boolean; onCopy: () => void })`.

- [ ] **Step 1: Failing tests** with `@/lib/api` mocked:
  - typing `cv` requests `search=cv` after 300 ms, shows no "Shorten" button, and Enter creates nothing;
  - typing `https://example.com/x` shows "Shorten", keeps the full list, and Enter posts `{long_url}` to `/api/shorten`;
  - after creating: field empty, "Copied q.nazarf.dev/abc1234", new row first; with a refused clipboard, "Created q.nazarf.dev/abc1234";
  - a second Enter while the request runs sends nothing;
  - a `paste` event on `document.body` fills the field and focuses it; one inside another input does not;
  - "Turned off" and "Expired" replace the count; "1 click" is singular;
  - 21 links show "Show more", which requests `per_page=40`;
  - the empty account, empty search and failed load texts from the spec, with a working "Try again".
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Keep the previous list on screen while a new search loads (SWR `keepPreviousData`).
- [ ] **Step 4: Run.** Expected: pass.
- [ ] **Step 5: Commit** `Rebuild the links list with one field for creating and searching`.

### Task 5: Link page

**Files:** Rewrite `app/(dashboard)/links/[code]/page.tsx`, `components/EditLinkForm.tsx`, `components/analytics/ClicksChart.tsx`. Create `components/analytics/Breakdown.tsx`. Delete the four other analytics components. Test `__tests__/link-page.test.tsx`.

**Interfaces:** Consumes `top_referers`, `PATCH` with `alias`. Produces:

```ts
EditLinkForm(props: { link: LinkWithClicks; onSaved: (code: string) => void; onCancel: () => void })
ClicksChart(props: { data: { date: string; clicks: number }[]; hourly: boolean })
Breakdown(props: { analytics: AnalyticsResponse })
```

- [ ] **Step 1: Failing tests:** saving sends only changed fields; a changed name calls `router.replace("/links/<new>")`; a 409 and a 400 (name `api`) show their message and keep the form open; the name field has the "old short link stops working" hint and `maxLength` 50; "Turn off" and "Turn on" call the existing endpoints; Sources shows "Opened directly" for `null` and 40% for 2 of 5; country codes appear as English names; at most five entries; zero clicks shows "No clicks in this period."; the chart has a text alternative listing every value; a missing link shows "Link not found"; a failed load of the link or its analytics shows an error with a working "Try again".
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Bars are plain elements, at most 12 px wide, in `edge`. Percentages use `period_clicks`. The three tabs are buttons with `aria-pressed`. Dates and hours are shown in UTC, matching the server's buckets.
- [ ] **Step 4: Run.** Expected: pass.
- [ ] **Step 5: Commit** `Rebuild the link page with in-place editing and one breakdown`.

### Task 6: Preview page

**Files:** Create `app/p/[code]/page.tsx`. Test `__tests__/preview.test.tsx`.

**Interfaces:** Consumes the public `GET /api/resolve/:code` (200 `{short_code, long_url}`, 404, 410) and `httpHref`.

- [ ] **Step 1: Failing tests:** 200 shows the full destination and "Continue" pointing to the short link; a `javascript:` destination is plain text with no "Continue"; 404 shows "This link does not exist."; 410 shows "This link is turned off." or "This link has expired.", chosen by the body's `error` (`Link has been deactivated`, `Link has expired`); a network failure shows "Could not check this link. Try again."
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** as a server component with `cache: "no-store"` and `robots: { index: false }` metadata. Leave `app/robots.ts` alone: a disallowed page would hide its own noindex. The link host comes from a new `NEXT_PUBLIC_SHORT_URL` (`https://q.nazarf.dev`), added to `wrangler.jsonc` and the documented env files.
- [ ] **Step 4: Run.** Expected: pass.
- [ ] **Step 5: Commit** `Add a public preview page for links`.

### Task 7: Remaining screens and clean-up

**Files:** Rewrite `components/auth/AuthForm.tsx`, `app/(auth)/{layout,login/page,signup/page}.tsx`, `app/(dashboard)/settings/page.tsx`, `app/error.tsx`, `app/not-found.tsx`, `app/opengraph-image.tsx`. Replace `public/favicon.svg`, `public/logo.svg`, `app/favicon.ico`. Delete `QUrlLogo`, `theme-toggle`, unused `public/{file,globe,window}.svg`. Modify `package.json`, `pnpm-lock.yaml`, `README.md`, `docs/ARCHITECTURE.md`. Test `__tests__/settings.test.tsx`.

**Interfaces:** Consumes Task 1.

- [ ] **Step 1: Failing tests:** Settings shows "3 of 20 links used", and the theme select calls `setTheme` with `system`, `light` or `dark`; a failed load of `/api/me` offers "Try again"; `AuthForm` shows an error with role `alert`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Keep the auth logic in `useAuth` as it is, with Google sign-in. Its icon keeps the brand colours, the one exception to the raw hex rule. Remove `recharts`, `lucide-react`, the three `@radix-ui` packages, and `clsx` or `tailwind-merge` if nothing imports them.
- [ ] **Step 4: Check nothing is left:** `git grep -nE 'gradient|gray-[0-9]|violet|indigo|lucide|recharts|radix' -- apps/web/src` prints nothing.
- [ ] **Step 5: Run** `pnpm run typecheck && pnpm run lint && pnpm run test && pnpm run build`. Expected: pass.
- [ ] **Step 6: Commit** `Restyle auth, settings and error screens and drop unused packages`.

### Task 8: Look at it

- [ ] **Step 1:** Run the web app against a local API and compare each screen with the mockup at 320, 768, 1024 and 1440 px, light and dark. No horizontal scroll.
- [ ] **Step 2:** Go through create, search, rename, turn off, sign in and theme with the keyboard only.
- [ ] **Step 3:** Run axe on every screen. Expected: no serious or critical issues.
- [ ] **Step 4:** Fix what fails, add screenshots to the PR and open it.

## Release, on the owner's yes

1. Build with `.env.production`, check the bundle has the production API address and no `localhost`.
2. Merge, deploy `qurl-web`, check `/`, `/login`, `/p/<code>`, and the dashboard while signed in.
3. Roll back by returning traffic to the previous `qurl-web` version.
