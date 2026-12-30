# Qurl web redesign and link features

Status: the mockup and the five features are approved (2026-12-30). This document awaits approval.

Mockup: https://claude.ai/artifact/FTcqso5nK8ufXwB2NcitFd (private to the owner). Its values are repeated here, so the document stands on its own.

## Intent

Qurl is a serious pet project. Most visitors are developers who open the live site, the repository or the npm package. The site should do one job quickly, look considered, and hold up when they read the code.

The current site reads as a template: gradient buttons, an icon-card grid and paid plans nobody can buy. The dashboard hides the result after creating a link.

## Goals

1. A sparse interface in one narrow column, light and dark, working from 320 px.
2. Creating a link takes one paste and Enter. The short link is shown and copied.
3. The five approved features: a shorter link host, quick create, click counts without bots, longer names, and a `code+` preview.
4. Design tokens and a few shared components in place of repeated class strings.

## Non-goals

Teams, API keys, custom domains, A/B tests, tracking pixels, editable expiry, a no-login demo, QR codes (a separate piece of work on `@nazarf/qrforge`), and a new product name.

## Anti-goals

- Visual weight. The first mockup was rejected as "very overloaded": coloured bands, thick arrows, heavy type. When unsure, remove.
- Copy that describes features the product lacks.

## Approaches considered

| Approach | Trade-off | Decision |
|---|---|---|
| Restyle existing components in place | Small diff, but keeps the sidebar, dialog and duplicated desktop and mobile rows | Rejected |
| Rebuild the pages on tokens and small components, keep hooks, auth and API client | More new markup, less code overall | **Chosen** |
| Adopt a component kit | Fast, but adds dependencies and a recognisable look | Rejected |

Backend features live in `@nazarf/qurl-core` where a second product would need them, and in `apps/api` where they are specific to Qurl.

## Visual system

| Token | Light | Dark | Use |
|---|---|---|---|
| `bg` | `#ffffff` | `#1c2028` | page |
| `ink` | `#1d2433` | `#eceef2` | text, primary button |
| `mute` | `#5c6675` | `#a4acba` | secondary text |
| `line` | `#e4e7ec` | `#313743` | row dividers |
| `edge` | `#8a93a1` | `#6f7888` | field borders, chart bars |
| `link` | `#1f57d6` | `#8fb4ff` | short links and focus ring only |
| `danger` | `#b3261e` | `#ffb4ab` | error text only |

`danger` is an addition to the mockup, which shows no errors.

- Type: Schibsted Grotesk, weights 400 and 500. Sizes: 16 body, 20 subheads and logo, 28 link title, 36 landing headline.
- Layout: one column, 640 px of content with 24 px side padding.
- Radius 8 px. Controls are 44 to 48 px high. No shadows, gradients, cards or decorative icons.
- The logo is the word "Qurl". The favicon is the existing Q shape in flat `link` blue.
- The theme follows the system. The choice between System, Light and Dark is in Settings.

## Screens

### Landing `/`

Header with "Qurl" and "Sign in". Headline "Make a long link short", a field and "Shorten". Below: "Works without an account for 7 days. Sign up to keep links and count clicks." After creating, that line is replaced by the short link and "Copy". Footer: "Free and open source", GitHub, Ko-fi. The features and pricing sections go away.

### Your links `/links`

- One field, "Paste a link to shorten, or type to search". Text that is a link shows "Shorten" and Enter creates it. Any other text searches.
- A link is: anything starting with `http://` or `https://` that parses as a URL, or `domain.tld/path` without spaces. A bare domain such as `github.com` searches, so pressing Enter during a search never creates a link.
- Pasting anywhere on the page outside a field puts the text in this field. It does not submit.
- After creating: the field clears, the new link is the first row, and the status reads "Copied q.nazarf.dev/abc1234". If the browser refuses clipboard access it reads "Created q.nazarf.dev/abc1234" and the row's "Copy" works as usual.
- A row shows the code, the destination below it, the click count and "Copy". Inactive links show "Turned off" and expired ones "Expired" in place of the count, with the code in `mute`.
- Newest first. "Show more" appears when there are more than 20.
- Empty account: "Paste your first link above." Empty search: "Nothing found. Try part of the name or address."
- Link titles stay in the database and API and still match in search, but the interface no longer shows or edits them.

### One link `/links/[code]`

- Short link, destination, "Edit" and "Copy".
- "Edit" opens a form in place with Name, Destination, "Save" and "Cancel", plus "Turn off" or "Turn on". Under Name: "If you change the name, the old short link stops working."
- "412 clicks", counted for the chosen period, with a period select (24 hours, 7 days, 30 days), a bar chart with only the first and last date labelled, and one list switched between Sources, Countries and Devices as percentages. A visit without a referrer is "Opened directly". The top five entries are shown.
- No clicks yet: "No clicks in this period."

### Preview `/p/[code]`

Public and not indexed. Shows the short link, the full destination and "Continue". Opening the preview does not count as a click; "Continue" goes through the short link and does. Missing, expired and turned-off links each say so.

### Sign in, sign up, settings, error, not found

The same column, field and button. Google sign-in stays, with its own icon. Settings: email, links used, theme, "Sign out". The sidebar and mobile navigation go away; the header links to Settings, or back to all links.

## Behaviour behind the screens

- **Link host.** New links use `https://q.nazarf.dev`, a second custom domain on the existing `qurl-api` worker. Because it is the same worker, links already shared on `api.qurl.nazarf.dev` keep working at no cost. The root of the link host redirects to the site.
- **Names.** Up to 50 characters, letters, digits, `-` and `_`. `api` and `health` stay reserved. Database columns grow to `VARCHAR(64)`.
- **Renaming** changes the code and keeps the clicks. The old code becomes free. A taken name returns 409.
- **Bots.** Requests from crawlers and link-preview fetchers, `HEAD` requests and browser prefetches still redirect but are not counted. An absent user agent is still counted. Past clicks are not recalculated.
- **Sources.** Analytics gains the referrer host, lowercased and without `www.`.
- **Direct database writes.** The public Supabase roles can currently write to `urls` and `profiles` directly, so a signed-in user can raise their own link limit or store a destination the API would reject. The web app never uses this access, so it is revoked. This ships first.

## Quality bar

- Text contrast at least 4.5:1. Every control works from the keyboard with a visible focus ring. Status messages are announced.
- No horizontal scroll at 320, 768, 1024 and 1440 px.
- Loading, empty and error states exist on every screen that loads data. A failed load offers "Try again".
- The browser never renders a destination as a link unless it is `http` or `https`.

## Delivery

Two plans, each its own set of pull requests:

1. `docs/superpowers/plans/2026-12-30-link-features.md`: database, core and API. Releases core 0.2.0.
2. `docs/superpowers/plans/2026-12-30-web-redesign.md`: the web app. Needs plan 1 deployed first.

Production migrations, deploys, merges to `main` and npm releases each wait for the owner's explicit yes.

## Known limits, left as they are

- Turned-off links still count towards the 20-link limit, and there is no permanent delete.
- After a rename or edit, a cached copy of the old link can answer for up to about a minute.
