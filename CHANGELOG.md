# @startupkit-app/jobs

## Unreleased

- When a candidate switches tabs, the browser example stops the camera and
  microphone and keeps the recording for local review. It enables **Share video**
  only after the preview confirms the selected file contains a video track.

## 0.10.0

### Minor Changes

- Support optional video questions after CV submission. Requires the matching
  Kit server release. Existing jobs without video questions need no changes.
- `apply` now reflects the key used. A publishable key receives
  `ApplicationAcknowledgment` with only `status: "accepted"`. For an application
  id or optional questions, call `apply` on your server with a secret key.
  That result remains `ApplicationResult`. If your client accepts either
  key type, check `result.status === "submitted"` before reading `id` or `insights`.
- Add a `video` case to switches and maps over `InsightQuestionType`. Show the
  question's `prompt` and optional `prompt_video_url`. Use `max_duration_seconds`
  and `max_bytes` for recording limits. Candidates can always skip.
- After the candidate reviews a take, call
  `kit.uploadInsightVideo({ token, id, file })` and pass its `signed_id` to
  `kit.answerInsight({ token, id, value: signed_id })`. A saved video appears
  as `true`. Server-backed sites can issue a direct upload ticket with
  `kit.createInsightVideoUpload({ token, id, blob })` instead.
- Export `InsightVideoInput` and `InsightVideoUploadInput`. See the
  [integration guide](README.md#video-answers) and
  [local demo](README.md#try-the-video-question-locally) for camera preview,
  recording, file selection, retakes and explicit sharing.

## 0.9.0

### Minor Changes

- Add optional submission context, campaign tags and versioned application forms to `apply`.

  - `ApplicationInput.client` (`ApplicationClientContext`) carries optional visit
    details: `ip`, `user_agent`, `accept_language`, `referrer`, `landing_url`,
    `form_started_at`, `submitted_at`, `timezone`, `geo` and `portal_checks`.
    `client.ip` is honored for secret keys only. Unknown keys and invalid or
    overlong values are rejected with a 422 `invalid_client_context`.
  - `ApplicationInput.utm` (`ApplicationUtm`) types the five `utm_*` campaign tags.
  - Versioned forms: `ApplicationForm` gains `contract_version`, `schema_token` and
    `schema_revision`; `FormField` gains `choices` (`FormFieldChoice`: `id`,
    `label`), `help_text` and `content_locale`; `FormFieldType` gains
    `multi_select`. `ApplicationInput` gains `schema_token` and `response_format`,
    and a `responses` value can be a `string[]` for a `multi_select`.

  When upgrading: a `switch` over `FormFieldType` needs a `multi_select` case, and
  code that reads `ApplicationInput["responses"]` values must handle arrays. A
  `Record<string, string>` still assigns to `responses`.

  **`client` requires the matching Kit server release**; older servers ignore it.

## 0.8.0

### Minor Changes

- Add `getJobAlerts()` and `createJobAlertSubscription()` with typed job-alert configuration, email/locale input and generic pending-confirmation result. Job alerts require double opt-in and remain separate from talent-pool consent. Requires the matching Kit server release.

## 0.7.0

### Minor Changes

- Add optional questions after apply: `apply` returns `insights` when the
  employer asks some, and the new `answerInsight` saves each answer.

  Kit lets an employer mark a few candidate details ("Which city are you based
  in?") as optional questions asked once someone has applied. Kit's hosted
  portal shows them on its receipt page; a site built on this SDK now can too:

  ```ts
  const result = await kit.apply(job.id, input);

  if (result.insights) {
    const { token, expires_at, questions } = result.insights;
    // Render questions after the "application sent" message, then per answer:
    const { answer, remaining } = await kit.answerInsight({ token, id: questions[0]!.id, value: "Kraków" });
  }
  ```

  - `ApplicationResult.insights?: ApplicationInsights`:
    `{ token, expires_at, questions: InsightQuestion[] }`. Present only when the
    employer asked questions and they are still open; never on a 409
    `already_applied`.
  - `InsightQuestion`: an opaque `id` (`mfd_…`), `type` (`text`, `textarea`, `number`, `boolean`,
    `select`, `date`, `url`, `tags`, `rating`), `prompt`, and per type
    `placeholder`, `choices`, `max`, `max_length`, `max_tags`. `answer` holds the
    saved answer once there is one.
  - `answerInsight({ token, id, value })` sends
    `PATCH /api/public/v1/insight_answers/:id` (the question id, URL-encoded)
    with `{ token, answer: { value } }` as the JSON body, and returns
    `{ answer: { id, value, answered_at }, remaining }`. `value` is a string,
    number, boolean or string array, depending on the type. Both `pk_…` and
    `sk_…` keys work; there is no Turnstile, because the token is the capability.
  - A rejected answer (422) throws `KitInsightError`, a `KitApiError` subclass
    whose `code` is one of the known `InsightErrorCode`s (`blank`, `too_long`,
    `not_a_number`, `out_of_range`, `not_a_date`, `not_a_choice`, `not_boolean`,
    `invalid_url`, `too_many_tags`, `invalid`, `not_askable`, `insights_closed`)
    or, typed as `string`, a code this version does not list yet (`unknown_error`
    for a non-JSON body). Its `id` names the question. `KitApiError` also gains an
    optional `id`.

  **The token is a bearer capability**: anyone holding it can answer for the
  candidate until `expires_at`. Keep it on your server or in memory; never put it
  in a URL.

  New exports: `KitInsightError`, `ApplicationInsights`, `InsightQuestion`,
  `InsightQuestionType`, `InsightAnswerInput`, `InsightAnswerResult`,
  `InsightAnswerValue`, `InsightErrorCode`. No existing signature changed.

  **Requires the matching Kit server release**: older servers never return
  `insights`, and `answerInsight` 404s against them.

  ### Upgrade guide

  1. `npm i @startupkit-app/jobs@^0.7.0` (on 0.x a caret does not cross minors,
     so an existing `^0.6.0` range will not pick this up by itself).
  2. Where `apply` resolves, keep `result.insights` in memory (component state,
     Server Action state). Never put `insights.token` in a URL, query string or
     log line.
  3. After the success message, render `insights.questions` in order, one input
     per `type` (see the README table). Each question is optional: offer Skip,
     and do not send a request for a skipped question.
  4. Save each answer with `kit.answerInsight({ token, id, value })`. On
     `KitInsightError`, show `error.message` next to the question named by
     `error.id`; on `not_askable` drop that question; on `insights_closed` hide
     the questions. Treat any code you do not recognise like `invalid`.
  5. Verify: on a job whose employer asks questions, apply, answer one, and check
     it appears on the application in Kit with the "Candidate" source.

  Not breaking: `insights` is optional and `answerInsight` is new.

  ### Prompt for your AI coding agent

  ````text
  Upgrade this job site to @startupkit-app/jobs ^0.7.0 and show Kit's optional questions after apply.

  1. Run `npm i @startupkit-app/jobs@^0.7.0` (or this repo's package-manager equivalent) and confirm the lockfile resolves 0.7.0 or later.
  2. Background: `kit.apply(...)` now resolves with an optional `insights: { token, expires_at, questions }`. It is present only when the employer asks questions and they are still open, and never on a 409 already_applied. `insights.token` is a bearer capability: anyone holding it can answer for the candidate until `expires_at`.
  3. Where the apply call resolves (a Server Action if the site applies server-side with an sk_ key; a client handler if it applies from the browser with a pk_ key), return or keep `result.insights` in memory only: component state or action state. Never put the token in a URL, query string, cookie, localStorage or a log line.
  4. On the success screen, below the existing confirmation, render `insights.questions` in order under a heading such as "A few quick questions" and a line saying they are optional. One input per `question.type`: text/textarea (respect `max_length`), number, boolean (yes/no), select (one of `choices`), date (send "YYYY-MM-DD"), url, tags (an array of strings, at most `max_tags`; offer `choices` as checkboxes when present, plus free entry), rating (1 to `max`). Show `question.prompt` as written and `question.placeholder` when present. Prefill from `question.answer` when present.
  5. Each question has Skip. Skipping sends nothing. Saving calls `kit.answerInsight({ token, id: question.id, value })` from the same place the site calls Kit (server action with the sk_ key, or the browser with the pk_ key). On success use the returned `remaining` to show a done state when it reaches 0.
  6. Catch `KitInsightError` (import it from @startupkit-app/jobs): show `error.message` next to the question whose `id` is `error.id` and keep the typed value; on `error.code === "not_askable"` drop that question; on `"insights_closed"` hide the questions and keep the success message; treat any other `KitInsightError` code like a validation error and show `error.message`. Let any other error surface the way the site already handles API errors.
  7. Do not change the apply form or any other API call.
  8. Verify against a Kit server on the matching release with a job whose employer asks questions: apply, answer one question, skip another, and confirm the answer shows on the application in Kit. Then apply on a job with no questions and confirm the success screen is unchanged.
  ````

## 0.6.0

### Minor Changes

- Add `location_display` — the finished place label — plus structured location
  fields, a `locale` parameter, and the long-missing `apply_url` on every job.

  Job boards built on this SDK printed "Remote (Poland) · Remote": the API gave
  only `location` (free text typed by the recruiter, which often already says
  "Remote") and `remote` (a boolean), and every consumer joined the two. The
  server now does that once, correctly, and the SDK types say so:

  ```ts
  const page = await kit.listJobs({ locale: "pl" }); // en (default), de, fr, es, pl
  for (const job of page.data) {
    console.log(job.location_display); // "Poznań, Poland · Zdalnie (Polska, UE)"
  }

  const job = await kit.getJob(token, { locale: "en" });
  job.location_display; // "Berlin · Remote (Germany, EU)", or null
  job.city;             // "Berlin"
  job.region;           // null
  job.country_code;     // "DE"
  job.remote_regions;   // ["DE", "EU"]
  ```

  New fields on `Job` (and therefore `JobDetail`), all optional so older servers
  stay compatible:

  - `location_display: string | null` — each part said once:
    `"Poznań, Poland · Remote (Poland, EU)"`, `"Berlin"`, `"Remote"`, or `null`
    when the job has neither a location nor remote. **Render this; never join
    `location` and `remote` yourself.** `location` stays free text exactly as
    typed and `remote` stays a boolean — both for filtering.
  - `city`, `region`, `country_code` (ISO 3166-1 alpha-2) — the role's office,
    when known.
  - `remote_regions: string[]` — where remote candidates can be based: ISO
    3166-1 alpha-2 codes plus `"EU"` (any EU member state). Empty when the role
    is not remote or names no restriction.

  `apply_url: string | null` is now declared on `Job`. The API has always
  emitted it (the hosted application form URL, `null` when the job has no public
  page); the type never did. It is non-optional because it is always on the
  wire, which can surface a type error in code that builds a `Job` object
  literal (test fixtures, mocks) — add the key.

  `locale` (`"en" | "de" | "fr" | "es" | "pl"`) is accepted by `listJobs`,
  `allJobs` (as a param next to the filters) and `getJob` (in its options
  object next to `cache` / `next` / `signal`). It translates the remote part of
  `location_display` and nothing else; the typed location stays as typed. An
  unknown value falls back to English.

  New exported types: `Locale`, `GetJobOptions`. No existing function signature
  changed: `getJob(token, { cache, next, signal })` still works, the options
  object simply accepts `locale` too.

  **Requires the matching Kit server release** — older servers omit the new
  fields (`location_display` is `undefined`, not `null`) and ignore `locale`.

  ### Upgrade guide

  1. `npm i @startupkit-app/jobs@^0.6.0` (on 0.x a caret does not cross minors,
     so an existing `^0.5.0` range will not pick this up by itself).
  2. Find every place that renders where a job is. Typical shapes to look for:
     `job.location` printed next to a "Remote" badge, `job.remote && "Remote"`,
     `[job.location, job.remote && "Remote"].filter(Boolean).join(" · ")`,
     `${job.location} · Remote`. Replace each with `job.location_display`:

     ```tsx
     // Before — prints "Remote (Poland) · Remote"
     <span>{job.location}</span>
     {job.remote && <span className="pill">Remote</span>}

     // After
     <span>{job.location_display}</span>
     ```

     ```ts
     // Before
     const where = [job.location, job.remote && "Remote"].filter(Boolean).join(" · ");

     // After
     const where = job.location_display;
     ```

     `location_display` is `null` when the job has neither a location nor remote;
     render nothing (or your usual placeholder) in that case. Must keep working
     against a Kit server that has not shipped this yet? Fall back once:
     `job.location_display ?? job.location`. Do not fall back to a hand-built
     join.
  3. Optional — localized labels: pass `locale` matching the page language,
     `kit.listJobs({ locale })` and `kit.getJob(token, { locale })`. Skip this on
     an English-only site; English is the default.
  4. Optional — structured data (Google for Jobs `JobPosting`): build
     `jobLocation.address` from `city` → `addressLocality`, `region` →
     `addressRegion`, `country_code` → `addressCountry` when present, and emit
     `applicantLocationRequirements` from `remote_regions` next to
     `jobLocationType: "TELECOMMUTE"`. Expand `"EU"` to the member states
     yourself; the API sends the literal `"EU"`.
  5. Optional — if your site links to Kit's hosted application form, it can now
     read `job.apply_url` instead of appending `/apply` to `job.url`.
  6. Leave the location filter and any "Remote only" toggle alone: they still
     work on `location` and `remote`, which did not change.
  7. If you build `Job` objects in tests or mocks, add `apply_url` (a string or
     `null`); the new location fields are optional and can be omitted.
  8. Verify: run the site against a Kit server on the matching release and open
     a job that is both in a city and remote. The page shows the place once,
     e.g. "Poznań, Poland · Remote (Poland, EU)", with no separate "Remote"
     badge or suffix. `npm run typecheck` (or your `tsc` equivalent) passes.

  Not breaking at runtime: nothing the SDK sends or parses changed shape for
  existing calls. Type-level only: `apply_url` became a required key on `Job`.

  ### Prompt for your AI coding agent

  ````text
  Upgrade this job site to @startupkit-app/jobs ^0.6.0 and render job locations with the new `location_display` field instead of joining `location` and `remote` by hand.

  1. Run `npm i @startupkit-app/jobs@^0.6.0` (or this repo's package-manager equivalent) and confirm the lockfile resolves 0.6.0 or later.
  2. Background: every job from listJobs/allJobs/getJob now has `location_display: string | null` — a finished place label with each part said once, e.g. "Poznań, Poland · Remote (Poland, EU)", "Berlin", "Remote", or null when the job has neither a location nor remote. `location` is still the recruiter's free text (which often already contains "Remote") and `remote` is still a boolean; they are for filtering, not display. Joining them prints "Remote (Poland) · Remote".
  3. Find every place that renders where a job is: list cards, the job detail header, the apply page header, meta descriptions, email or share text. Look for `job.location` rendered next to a Remote badge/pill/suffix, `job.remote && "Remote"`, `[job.location, job.remote && "Remote"].filter(Boolean).join(...)`, or template strings like `${job.location} · Remote`. Replace each with `job.location_display` and delete the separate Remote badge/suffix next to it. Treat null as "no place to show" (render nothing or the existing placeholder). If the site must keep working against a Kit server that has not shipped the field yet, use `job.location_display ?? job.location` as the only fallback — never a rebuilt join. If several places do this, one small helper is fine; do not add any text-matching logic that tries to dedupe "Remote" yourself.
  4. If the site is localized, pass the page language as `locale` ("en" | "de" | "fr" | "es" | "pl"): `kit.listJobs({ ...filters, locale })`, `kit.allJobs({ ...filters, locale })`, `kit.getJob(token, { ...existingFetchOptions, locale })`. Skip this on an English-only site.
  5. If the site emits schema.org JobPosting JSON-LD: when `job.city` / `job.region` / `job.country_code` are present, build `jobLocation.address` from them (addressLocality / addressRegion / addressCountry); when `job.remote_regions` is non-empty, emit `applicantLocationRequirements` as `{ "@type": "Country", "name": ... }` entries alongside `jobLocationType: "TELECOMMUTE"`, expanding the literal "EU" to the 27 member states and de-duplicating. Keep the existing output for jobs that lack these fields.
  6. If the site links to Kit's hosted application form, prefer `job.apply_url` (now typed; may be null) over building the URL from `job.url`.
  7. Do not change the location filter, the location facets, or any "Remote only" checkbox: they use `location` and `remote`, which are unchanged.
  8. If tests or mocks build Job objects, add `apply_url` (string or null) to them; the new location fields are optional.
  9. Run the repo's lint, typecheck and build. Then verify in the browser against a Kit server on the matching release: open a job that is both in a city and remote and confirm the place appears exactly once (e.g. "Poznań, Poland · Remote (Poland, EU)") with no extra Remote badge; open a job with no location and confirm nothing broken renders where the place would be.
  ````

## 0.5.1

### Patch Changes

- Fix `createTracker` crashing on a blank `baseUrl`, and correct the 0.5.0
  guidance for `application.started`, which over-counts on forms with an
  autofocused field.

  **What broke**

  - `createTracker({ publishableKey, baseUrl: "" })` threw `TypeError: Invalid URL`.
    Only a missing `baseUrl` fell back to the default, so an empty env var (e.g.
    copied from a blank `.env.example` line) crashed every client component that
    imports the tracker module. A blank or whitespace `baseUrl` now means "use the
    default"; an unparseable one goes to `onError` and the tracker becomes a no-op.
    Passing an `sk_…` key still throws, on purpose.
  - `createClient` had the same fallback gap: a blank `baseUrl` threw
    `TypeError: Invalid URL` on the first request. It now uses the default too.
  - The 0.5.0 guide said `onFocus` on the apply form is enough for
    `applicationStarted`. It is not when a field autofocuses: the browser focuses it
    on every page load, so every visit to a job page counted as a started
    application and the view → start funnel reads close to 100%.

  **Who is affected:** anyone who passes `baseUrl` from an env var that can be
  empty, and anyone who followed the 0.5.0 guide on an apply form with an
  `autoFocus` / `autofocus` field. No API changed.

  ### Upgrade guide

  1. `npm i @startupkit-app/jobs@^0.5.1`. An existing `^0.5.0` range picks it up on
     reinstall.
  2. Replace the apply form's `onFocus`-only wiring with `onFocus` + `onInput`, and
     skip focus on the autofocused field (typing into it still counts):

     ```tsx
     const autofocused = useRef<HTMLInputElement>(null);

     <form
       onFocus={(e) => {
         if (e.target !== autofocused.current) tracker.applicationStarted(job.id);
       }}
       onInput={() => tracker.applicationStarted(job.id)}
       action={formAction}
     >
       <input ref={autofocused} name="name" autoFocus />
     ```

     Plain DOM: `focusin` with `if (!event.target.autofocus)`, plus `input`.
  3. Verify: load a job page with DevTools → Network open and do not touch the
     form. After a second, the `POST /api/public/v1/events` body has `job.viewed`
     and no `application.started`. Type into the autofocused field; the next batch
     has `application.started`, once.

  ### Prompt for your AI coding agent

  This supersedes the 0.5.0 prompt; use it whether or not the tracker is already
  wired.

  ````text
  Upgrade this job site to @startupkit-app/jobs ^0.5.1 and make sure Kit's browser analytics tracker is wired correctly. If the tracker is already wired from the 0.5.0 instructions, fix it to match these.

  1. Run `npm i @startupkit-app/jobs@^0.5.1` (or this repo's package-manager equivalent) and confirm the lockfile resolves 0.5.1 or later.
  2. Key: the tracker needs a PUBLISHABLE key (pk_…) exposed to the browser. Sites derived from the Kit Next.js template usually only have a server secret key (sk_…, e.g. STARTUPKIT_SECRET_KEY); that one must never reach browser code, and createTracker throws on it. If no pk_ key is configured, add a new env var `NEXT_PUBLIC_STARTUPKIT_PUBLISHABLE_KEY` (rename any existing browser pk_ variable to this name for consistency), add it empty to .env.example, and tell me to create or copy the pk_ key in Kit → Hiring → Career Portal → Public API Keys and set it in every environment. If that key has an origin allowlist, the site's origin must be on it, or every batch is a 403. `NEXT_PUBLIC_*` values are inlined at build time, so tell me the site must be redeployed after the key is set.
  3. Create or keep ONE tracker module (e.g. lib/kit-tracker.ts) exporting `tracker = createTracker({ publishableKey: process.env.NEXT_PUBLIC_STARTUPKIT_PUBLISHABLE_KEY, onError: (error) => console.warn("Kit analytics:", error) })`. Do not wrap it in guards or try/catch: on the server it is a silent no-op, a blank baseUrl falls back to the default, and without a key it is a no-op that logs one console.warn.
  4. Call the methods only in client code (Next.js: "use client" components), with `job.id` (the public token from listJobs/getJob):
     - `tracker.jobBoardViewed()` once when the jobs list page mounts (useEffect with []).
     - `tracker.jobViewed(job.id)` once when a job detail page mounts (useEffect keyed on job.id).
     - `tracker.applicationStarted(job.id)` from BOTH the apply form's `onFocus` and its `onInput`. In `onFocus`, ignore the event when `e.target` is the autofocused field (put a ref on the field with autoFocus/autofocus and compare) — the browser focuses that field on every page load, which would count every visit as a start; typing into it still counts through onInput. If no field autofocuses, keep both handlers without the ref check. The tracker dedupes per job, so repeated calls are fine. Replace any onFocus-only wiring from 0.5.0.
     - `tracker.applicationSubmitted(job.id)` only after the application succeeded, and `tracker.talentPoolJoined()` only after the talent-pool signup succeeded, never on failure. If the form submits through a Next.js Server Action, the server cannot call the tracker: return a success flag from the action and fire the event in a client `useEffect` on the action result (e.g. from useActionState). If the site calls kit.apply / kit.joinTalentPool from the browser, fire right after the promise resolves.
  5. If the site has a cookie/consent manager, pass `enabled` from its analytics consent state instead of gating the calls yourself.
  6. Do not change any other API calls.
  7. Verify with the dev server and a pk_ key set: open a job page and, without touching the form, confirm DevTools → Network shows `POST /api/public/v1/events` → 202 whose body has `job.viewed` and no `application.started`; then type into the form and confirm a later batch carries `application.started` once. 401/403 means the key or its allowed origins are wrong in Kit; 404 means the Kit server lacks the endpoint. The page keeps working in every case.
  ````

## 0.5.0

### Minor Changes

- Add `createTracker` — a browser tracker that feeds Kit's job analytics from a
  headless job site.

  Kit's **Hiring → Analytics** dashboard (views, unique visitors, traffic sources,
  UTM campaigns, countries, devices, landing pages, view → apply funnel) was fed
  only by Kit's hosted career portal, so sites built on this SDK showed an empty
  dashboard. The tracker posts five typed events straight from the visitor's
  browser and Kit records them as the same events the hosted portal writes, so
  every existing chart fills in unchanged.

  ```ts
  import { createTracker } from "@startupkit-app/jobs";

  const tracker = createTracker({ publishableKey: process.env.NEXT_PUBLIC_KIT_PUBLISHABLE_KEY });

  tracker.jobBoardViewed();                // jobs list page
  tracker.jobViewed(job.id);               // job detail page
  tracker.applicationStarted(job.id);      // first interaction with the apply form (deduped per job)
  tracker.applicationSubmitted(job.id);    // after `apply` resolved
  tracker.talentPoolJoined();              // after `joinTalentPool` resolved
  ```

  Events are batched (1 s window, or immediately at 20) and flushed with
  `fetch(…, { keepalive: true })` when the tab is hidden or the page unloads.
  Nothing throws: outside a browser, without a key, or with `enabled: false` the
  tracker is a no-op, and network errors, non-2xx responses and per-event
  rejections (e.g. `unknown_job` for a mistyped token) go to `onError`.
  Publishable (`pk_…`) keys only: visitor identity and geo are read from the
  browser request, so a server relay would count every visitor as your server. A
  secret key throws at construction.

  New exports: `createTracker`, `KitTracker`, `TrackerOptions`, `TrackEvent`,
  `TrackEventName`. No existing API changed.

  **Requires the matching Kit server release** — the endpoint 404s without it
  (the tracker reports that via `onError` and never breaks the page).

  ### Upgrade guide

  1. `npm i @startupkit-app/jobs@^0.5.0` (on 0.x a caret does not cross minors,
     so an existing `^0.4.0` range will not pick this up by itself).
  2. In Kit, open **Hiring → Career Portal → Public API Keys**. Reuse the publishable
     key your site already calls the API with, or create one. If the key has an
     origin allowlist, it must include your site's origin (e.g.
     `https://careers.example.com`) — the tracker sends from the browser, so a
     missing origin is a 403 `origin_not_allowed`.
  3. Expose the `pk_…` key to the browser bundle, e.g.
     `NEXT_PUBLIC_KIT_PUBLISHABLE_KEY=pk_live_…`.
  4. Create one tracker module and import it everywhere:

     ```ts
     // lib/kit-tracker.ts
     import { createTracker } from "@startupkit-app/jobs";

     export const tracker = createTracker({
       publishableKey: process.env.NEXT_PUBLIC_KIT_PUBLISHABLE_KEY,
       onError: (error) => console.warn("Kit analytics:", error),
     });
     ```

     It is safe at module scope: on the server (SSR, edge, build) it is a no-op.
  5. Call the five methods where the things happen:

     ```tsx
     // Jobs list page
     useEffect(() => tracker.jobBoardViewed(), []);

     // Job detail page — job.id is the public token from listJobs / getJob
     useEffect(() => tracker.jobViewed(job.id), [job.id]);

     // Apply form — first focus on any field; repeat calls are deduped
     <form onFocus={() => tracker.applicationStarted(job.id)} onSubmit={onSubmit}>

     // After a successful apply
     const result = await kit.apply(job.id, input, { turnstileToken });
     tracker.applicationSubmitted(job.id);

     // After a successful talent-pool signup
     await kit.joinTalentPool(input, { turnstileToken });
     tracker.talentPoolJoined();
     ```

     Using a consent manager? Pass `enabled: consent.analytics` and recreate the
     tracker when it changes.
  6. Verify: open a job page on your site. DevTools → Network shows
     `POST /api/public/v1/events` → `202` within a second; Kit → **Hiring →
     Analytics** shows the view within a minute. A `401`, `403` or `404` lands in
     `onError` with the code.

  Not breaking: no existing function, type or error changed; the tracker is
  additive and tree-shakes away if unused.

  ### Prompt for your AI coding agent

  ````text
  Upgrade this job site to @startupkit-app/jobs ^0.5.0 and wire up Kit's browser analytics tracker.

  1. Run `npm i @startupkit-app/jobs@^0.5.0` (or the equivalent for this repo's package manager) and confirm package.json now has a range that includes 0.5.0.
  2. Find how this site already reads its Kit publishable key (pk_…) for the browser (an env var such as NEXT_PUBLIC_KIT_PUBLISHABLE_KEY, or a config file). Reuse it. Never use a secret key (sk_…) in browser code — createTracker throws on one.
  3. Create ONE tracker module (e.g. lib/kit-tracker.ts) that exports `tracker = createTracker({ publishableKey, onError: (error) => console.warn("Kit analytics:", error) })`. It is safe at module scope: without a key, or on the server, it is a no-op, so it must not be wrapped in guards or try/catch.
  4. Call the five methods at exactly these places, using `job.id` (the public token returned by listJobs/getJob) for the job argument:
     - `tracker.jobBoardViewed()` once when the jobs list page renders in the browser (e.g. useEffect with []).
     - `tracker.jobViewed(job.id)` once when a job detail page renders in the browser (e.g. useEffect keyed on job.id).
     - `tracker.applicationStarted(job.id)` on the first interaction with the apply form (onFocus on the form element is enough; the tracker dedupes per job).
     - `tracker.applicationSubmitted(job.id)` immediately after `kit.apply(...)` resolves successfully, never on failure.
     - `tracker.talentPoolJoined()` immediately after `kit.joinTalentPool(...)` resolves successfully, never on failure.
  5. If the site has a cookie/consent manager, pass `enabled` from its analytics consent state instead of gating the calls yourself.
  6. Do not change any existing API calls; nothing else in the SDK changed.
  7. Verify: run the site, open a job page, and confirm in DevTools → Network a `POST /api/public/v1/events` returning 202. If it returns 401/403, the key or its allowed origins are wrong in Kit (Hiring → Career Portal → Public API Keys); if 404, the Kit server is not on a release that has the endpoint yet — the page still works either way.
  ````

## 0.4.0

### Minor Changes

- Expose optional one-time hiring-stage compensation on `JobDetail.stages`.

  Paid stages now include `compensation: { amount, currency }`; unpaid stages
  omit the property. The amount is a JSON number in whole currency units and the
  currency is the employer's configured currency code. This is separate from the role's recurring
  `salary`:

  ```ts
  for (const stage of job.stages) {
    if (stage.compensation) {
      renderStagePayment(stage.compensation.amount, stage.compensation.currency);
    }
  }
  ```

  New exported type: `StageCompensation`. Requires the matching Kit server
  release; older servers remain compatible because `compensation` is optional.

## 0.3.0

### Minor Changes

- Add `getTalentPool` and `joinTalentPool` — keep good candidates on file when no
  posting fits them today.

  `getTalentPool()` returns the intake schema to render: `accepting_signups`,
  `fields`, `resume` constraints, `turnstile`, and `consent`.
  `joinTalentPool(input)` submits the entry and returns
  `{ id, status: "pending_verification", submitted_at }` — the entry is unverified
  until the person clicks Kit's double-opt-in email, and the response echoes back
  no personal data.

  Three things to get right:
  - **Consent is a fact, not a flag.** Render `consent.disclosure_html` as the
    label of a real checkbox that starts unchecked, and send its actual state. A
    hardcoded `true` produces a consent record you cannot defend; an omitted or
    `false` value is rejected with a 422 `consent_required` rather than stored.
  - **Server-side callers should pass `consent_ip_address`** — the first hop of
    `x-forwarded-for`. Without it every consent receipt names your server's egress
    IP instead of the person's. It is caller-asserted, so it is honoured only for
    secret (`sk_…`) keys and ignored for publishable ones; malformed values are
    rejected with a 422 `invalid_consent_ip`.
  - **CVs reuse the existing upload flow.** `createUpload` / `uploadFile`
    unchanged, then pass the returned `signed_id` as `resume_signed_id`.

  New error codes: `already_in_talent_pool` (409), `bot_protection_required`
  (403), and 429 above 5 signups per hour per IP. New exported types:
  `TalentPoolForm`, `TalentPoolConsent`, `TalentPoolField`, `TalentPoolResume`,
  `TalentPoolInput`, `TalentPoolResult`. Requires the matching Kit server release —
  the endpoints 404 without it.

- Raise the minimum supported Node from 18.17 to 20.19.0; CI now tests 20, 22 and 24.

  Node 18 is end of life and the test toolchain (vitest 4, vite 8) no longer runs
  on it, so `>=18.17` claimed support nothing verified. Declaration only — the
  client uses `fetch` and no Node built-ins, so it may well still work on 18, but
  that is untested and unsupported. Installing on 18 now warns `EBADENGINE`, or
  fails outright under `engine-strict`.

## 0.2.0

### Minor Changes

- Expose `application_form.resume.required` on `JobDetail`.

  The API has always returned this boolean — it says whether the posting's hiring
  stage mandates a CV — but the SDK's `ResumeRequirements` type did not declare
  it. It is now typed as a non-optional `required: boolean` (the field is always
  present on the wire and never null), so you can mark the resume input as
  required and block submission client-side instead of discovering the constraint
  from a 422 `validation_failed` after the upload.

  ```ts
  const { required } = job.application_form.resume;
  if (required && !file)
    return showError("A resume is required for this role.");
  ```

  This replaces the older convention of looking for a required form field named
  `resume` in `application_form.fields`. The API no longer emits that field and
  ignores it if sent — read `application_form.resume.required` instead.

  Type-only change: no runtime behaviour was modified. It is a minor rather than
  a patch because the added non-optional property can surface a type error in
  code that constructs a `ResumeRequirements` / `ApplicationForm` object literal
  (test fixtures, mocks).

## 0.1.1

### Patch Changes

- `createClient` no longer throws when no key is configured — it constructs and
  defers the error to the first request (with an actionable message). This lets
  the client be instantiated at module scope in serverless/SSG builds where the
  key arrives via runtime env. The both-keys and secret-key-in-browser guards
  stay eager.

## 0.1.0

### Minor Changes

- Initial release: typed, zero-dependency fetch client for Kit's public hiring API.
  - `createClient` with publishable (`pk_…`) / secret (`sk_…`) key handling and browser secret-key guard
  - `listJobs` (paginated with `hasNextPage` / `nextPage()`), `allJobs` async iterator, `getJob`
  - `createUpload` + `uploadFile` (vendored MD5 checksum + direct-upload PUT)
  - `apply` with Turnstile token passthrough
  - Typed errors: `KitApiError` (parsed error envelope) and `KitNetworkError`
