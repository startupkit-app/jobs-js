# @startupkit-app/jobs

Typed, zero-dependency JavaScript/TypeScript client for [Kit's](https://startupkit.app) public hiring API. List your published jobs and accept applications from your own careers site — Node, browsers, edge runtimes, any framework.

- **Zero runtime dependencies** — native `fetch` only
- **ESM + CJS**, fully typed, tree-shakeable
- **snake_case wire format preserved** — what the API returns is what you get
- Node `>= 20.19.0`

## Install

```sh
npm install @startupkit-app/jobs
```

## Keys

Create API keys in Kit under **Hiring → Settings → API**. There are two kinds:

| Key | Prefix | Where | CORS |
| --- | --- | --- | --- |
| Publishable | `pk_…` | Browsers | Only from Origins you allowlist |
| Secret | `sk_…` | Servers only | No CORS — never ship to a browser |

Pass exactly one to `createClient`. The SDK throws if you pass both, and throws if it detects a `secretKey` being used in a browser.

## Quickstart (server-side, `sk_…`)

```ts
import { createClient } from "@startupkit-app/jobs";

const kit = createClient({ secretKey: process.env.KIT_SECRET_KEY });

// One page at a time
const page = await kit.listJobs({ department: "Engineering", remote: true });
for (const job of page.data) {
  console.log(job.title, job.location_display, job.url);
}
if (page.hasNextPage) {
  const next = await page.nextPage()!;
}

// Or iterate everything
for await (const job of kit.allJobs()) {
  console.log(job.id, job.title);
}

// Full detail: description, stages, and the application form definition
const job = await kit.getJob(page.data[0].id);
console.log(job.description_html, job.accepting_applications);
```

## Where the job is

Render `job.location_display` and nothing else: it is the finished place label
with each part said once (`"Poznań, Poland · Remote (Poland, EU)"`, `"Berlin"`,
`"Remote"`, or `null` when the job has neither). `job.location` is free text
exactly as the recruiter typed it and often already says "Remote", so joining it
with `job.remote` prints "Remote (Poland) · Remote". Keep `location` and `remote`
for filtering, and `city` / `region` / `country_code` / `remote_regions` for
structured data such as Google for Jobs markup.

```ts
const page = await kit.listJobs({ locale: "pl" }); // en (default), de, fr, es, pl
const job = await kit.getJob(page.data[0].id, { locale: "pl" });
console.log(job.location_display); // "Poznań, Poland · Zdalnie (Polska, UE)"
```

`locale` only translates the remote part of `location_display`; the typed
location stays as typed. Older Kit servers omit `location_display` entirely, so
fall back to `job.location` if you must support one.

## Quickstart (browser, `pk_…` + Turnstile)

Publishable keys are safe to embed in frontend code. If the job's
`application_form.turnstile.required` is `true`, render the
[Cloudflare Turnstile](https://developers.cloudflare.com/turnstile/) widget
with `application_form.turnstile.sitekey` and pass the resulting token
through to `apply`:

```ts
import { createClient } from "@startupkit-app/jobs";

const kit = createClient({ publishableKey: "pk_live_…" });

const job = await kit.getJob("tok_abc123");
// Render job.application_form.fields and job.application_form.questions,
// show job.application_form.consent_disclosure_html near the submit button.

const result = await kit.apply(
  job.id,
  {
    email: "jane@example.com",
    first_name: "Jane",
    last_name: "Doe",
    responses: { motivation: "…" }, // keyed by Question.key
  },
  { turnstileToken } // from the Turnstile widget callback
);

console.log(result.status); // "accepted"
```

Publishable keys receive HTTP 202 and only `{ status: "accepted" }` for both
new and repeat applications. Show the same acknowledgement in both cases.
To show [optional questions](#optional-questions-after-apply) immediately,
submit from your server with a secret key.

## Submission context and campaign attribution

`client` carries optional details about the visit for the hiring team. Send
only values your site has and covers in its privacy notice, and omit the rest.
If your careers site submits through a server, set `client.ip` only when your
hosting platform or trusted reverse proxy supplies the applicant's address.
With a secret key Kit records it on the consent receipt; without it the receipt
has no IP. A publishable key always uses the IP Kit observes and ignores
`client.ip`. Forward a real Turnstile token through `turnstileToken` when your
form collects one. `client.portal_checks` reports your own portal's checks; Kit
still verifies `turnstileToken` itself.

```ts
import { createClient } from "@startupkit-app/jobs";

const serverKit = createClient({ secretKey: process.env.STARTUPKIT_SECRET_KEY });

await serverKit.apply("tok_abc123", {
  email: "candidate@example.com",
  client: {
    ip: "203.0.113.7", // example only; use the IP from your trusted ingress
    timezone: "Europe/Warsaw",
    landing_url: "https://careers.example.com/jobs/tok_abc123",
  },
  utm: { utm_source: "example-board", utm_medium: "job_feed" },
});
```

Unknown keys and invalid or overlong values in `client` are rejected with a
422 `invalid_client_context`; `error.fields` names the path, such as
`application.client.ip`. `utm` takes the five `utm_*` parameters your job page
was opened with. See the
[Public Jobs API](https://startupkit.app/docs/public-jobs-api) for every
context field's limits.

## Versioned application forms

When `application_form.contract_version` is set, choice fields carry `choices`
with a stable `id` and a `label`. Render the labels and submit the IDs: one ID
for a `select`, an array of IDs for a `multi_select`. Send the form's
`contract_version` as `response_format` and its `schema_token` with the
application.

```ts
const job = await kit.getJob("tok_abc123", { cache: "no-store" });
const { contract_version, schema_token, fields } = job.application_form;
const pattern = fields.find((field) => field.name === "work_pattern")!;

await kit.apply(job.id, {
  email: "jane@example.com",
  response_format: contract_version, // undefined on an unversioned form
  schema_token,
  responses: { [pattern.name]: [pattern.choices![0]!.id] },
});
```

`schema_token` expires and changes when the employer edits the form, so read
it from a fresh `getJob`, not a long-cached one. A stale token, or a versioned
form submitted without `response_format`, is rejected with a 422
`validation_failed`: fetch the job again and let the applicant review the
changed questions before retrying.

## Resume upload flow

`uploadFile` does the whole direct-upload dance for you: it computes the
base64 MD5 checksum, registers the blob, `PUT`s the bytes straight to
storage, and hands back the `signed_id` to attach to the application.

```ts
const file = fileInput.files[0]; // or a Blob in Node

// The job's constraints — validate client-side before uploading:
const { required, content_types, max_byte_size } = job.application_form.resume;

const { signed_id } = await kit.uploadFile(file);

await kit.apply(job.id, {
  email: "jane@example.com",
  resume_signed_id: signed_id,
});
```

### Is a resume required?

`application_form.resume.required` tells you whether the posting's hiring
stage mandates a CV. It is always present and always a boolean. Use it to
mark the field and to block submission before you ever call the API — an
application sent without `resume_signed_id` while `required` is `true` is
rejected with a 422 `validation_failed`.

```ts
const { required } = job.application_form.resume;

fileInput.required = required;
label.textContent = required ? "Resume *" : "Resume";

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const file = fileInput.files[0];

  if (required && !file) {
    showError("A resume is required for this role.");
    return; // don't spend a round-trip on a submission that will 422
  }

  const resume_signed_id = file ? (await kit.uploadFile(file)).signed_id : undefined;
  await kit.apply(job.id, { email, resume_signed_id });
});
```

The resume is **not** listed in `application_form.fields` — it is described
solely by `application_form.resume` and submitted via the dedicated
`resume_signed_id` input, not as one of the form fields.

Need lower-level control? `createUpload(meta)` registers the blob and
returns the `direct_upload.url` + `direct_upload.headers` so you can run
the `PUT` yourself.

## Optional questions after apply

An employer can ask a few optional questions once someone has applied ("Which
city are you based in?"). When a candidate submits a CV and the questions
are still open, a **server-side** `apply` with a secret key can return
`insights`. It includes a `token`, its `expires_at` deadline, and the
`questions` in the employer's order. Show them after the "application sent"
message and save each answer with `answerInsight`. The application is complete
without them.

```ts
// app/jobs/[id]/actions.ts — Next.js Server Actions, secret key on the server
"use server";
import { createClient, KitInsightError } from "@startupkit-app/jobs";
import type { ApplicationInput, InsightAnswerValue } from "@startupkit-app/jobs";

const kit = createClient({ secretKey: process.env.STARTUPKIT_SECRET_KEY });

export async function applyAction(jobId: string, input: ApplicationInput) {
  const result = await kit.apply(jobId, input);
  return { ok: true, insights: result.insights ?? null };
}

export async function answerAction(token: string, id: string, value: InsightAnswerValue) {
  try {
    const { answer, remaining } = await kit.answerInsight({ token, id, value });
    return { ok: true, answer, remaining }; // remaining === 0: all answered
  } catch (error) {
    if (error instanceof KitInsightError) {
      // code: "not_a_choice", "insights_closed", …; show message next to the question
      return { ok: false, code: error.code, message: error.message, id: error.id };
    }
    throw error;
  }
}
```

**The token is a bearer capability.** Anyone holding it can answer for the
candidate until `expires_at`. Keep it on your server or in memory (component or
action state); never put it in a URL, and do not log it.

Render each question by `type` and send `value` as:

| `type` | Input | `value` |
| --- | --- | --- |
| `text`, `textarea` | text field, up to `max_length` characters | string |
| `number` | number field | number, or a string (a decimal comma is fine) |
| `boolean` | yes / no | boolean |
| `select` | one of `choices` | string |
| `date` | date picker | `"YYYY-MM-DD"` |
| `url` | URL field | string; a bare host is saved as `https://…` |
| `tags` | checkboxes for any `choices` plus free entry; up to `max_tags`, each up to `max_length` characters | string[] |
| `rating` | 1 to `max` | number |
| `video` | camera recording or existing file with preview | `signed_id` from [a video upload](#video-answers) |

- Every question is optional. A skipped question needs no request; an empty
  value is rejected as `blank`, not saved as a skip.
- `question.id` (`mfd_…`) is opaque: pass it back as is.
- The call is `PATCH /api/public/v1/insight_answers/:id`, with the question id
  URL-encoded in the path and the token in the JSON body, so the token stays
  out of URLs and access logs.
- `question.answer` holds the saved answer, absent until the candidate answers.
  Answering again changes it, until `expires_at`.
- Both `pk_…` and `sk_…` keys work, and there is no Turnstile on this call: the
  token is the capability. Browser code can call `answerInsight` directly with
  the `pk_…` key; the key's allowed origins apply (403 `origin_not_allowed`). A
  token only works with a key from the same Kit account.
- A 409 `already_applied` never carries `insights`.

A rejected answer (422) throws `KitInsightError`, a `KitApiError` whose `code` is
usually an `InsightErrorCode` and whose `id` names the question:

- `blank`, `too_long`, `not_a_number`, `out_of_range`, `not_a_date`,
  `not_a_choice`, `not_boolean`, `invalid_url`, `too_many_tags`, `invalid`: fix
  the value and retry; `error.message` is human-readable.
- `not_askable`: the employer no longer asks this question. Drop it.
- `insights_closed`: the token is invalid or expired, or the application has
  closed. Stop showing the questions.
- Any other code (one added after this version, or `unknown_error` for a
  non-JSON body): treat it like `invalid` and show `error.message`.

Answers are rate limited; a 429 is a plain `KitApiError`.

### Video answers

With SDK 0.10.0 and the matching Kit release, a job can ask for a short video
after a candidate submits a CV. Add a `video` case wherever you render
`insights.questions`. The application is already complete. Keep the confirmation
visible and offer **Skip** without requesting camera access or uploading anything.

Show `question.prompt` as text. If `prompt_video_url` is present, play the
recruiter's message in a `<video controls playsinline>` element. Try `play()`
with sound when the question opens. Keep the controls available if the browser
blocks playback. Pause the message before recording.

Ask for camera and microphone access when the candidate chooses **Record video**.
Show a preview and wait for **Start recording**. Stop at `max_duration_seconds`
(currently 90), release both tracks and let the candidate review or retake
locally. Let them choose an existing MP4 or WebM without opening the camera.
Keep the previous take if they cancel a replacement. Check the video against
`max_bytes` (currently 25 MiB). Only **Share video** should trigger the two
calls below.

```ts
// Browser with a publishable key, using the question and token from your server.
async function sendVideo(token: string, id: string, file: Blob) {
  const { signed_id } = await kit.uploadInsightVideo({ token, id, file });
  const { answer, remaining } = await kit.answerInsight({ token, id, value: signed_id });
  return { saved: answer.value === true, remaining };
}
```

`uploadInsightVideo` accepts a WebM or MP4 `Blob` or `File`. It removes codec
parameters from the MIME type, calculates the checksum, and sends the bytes
directly to storage. The subsequent `answerInsight` call attaches the recording
to the application. Kit returns only `true` for a saved video. Leave the
confirmation in place if either step fails so the candidate can retry or skip.

**Using a server key?** Keep the key and insight token on your server. Have the
browser compute the file's metadata and send it to your server, then call
`kit.createInsightVideoUpload({ token, id, blob })` there. The SDK posts to
`/api/public/v1/insight_answers/:id/video_upload`. The `blob` has the same
fields as `createUpload` including `filename`, `byte_size`, base64 MD5
`checksum` and `content_type` (`video/webm` or `video/mp4`).
Return the ticket to the browser. PUT the recording
to `direct_upload.url` with `direct_upload.headers` and no Kit credentials.
After a successful PUT, call `answerInsight` on your server with the ticket's
`signed_id` as `value`. Treat both the URL and signed id as private.

See the [browser recorder](examples/video-answers.js) for playback, recording,
review and upload, or the [Next.js job board](https://github.com/startupkit-app/nextjs-job-board)
for a server-backed careers site.

## Talent pool

People who like the company but see no role that fits can be kept on file
instead of lost. `getTalentPool` returns the intake schema — which fields to
render, the consent terms, resume constraints, Turnstile config — and
`joinTalentPool` submits the entry.

```ts
const pool = await kit.getTalentPool();

if (!pool.accepting_signups) return; // hide the form entirely

// Render pool.fields, and pool.consent.disclosure_html next to a checkbox.
// pool.consent.retention_months says how long the entry is kept;
// pool.consent.privacy_policy_url may be null.

const resume = checkbox.checked && file ? await kit.uploadFile(file) : undefined;

const entry = await kit.joinTalentPool(
  {
    email: "jane@example.com",
    linkedin_url: "https://linkedin.com/in/jane",
    resume_signed_id: resume?.signed_id,
    consent: consentCheckbox.checked, // never hardcode true — see below
  },
  { turnstileToken } // when pool.turnstile.required
);

console.log(entry.id, entry.status); // "tpe_…", "pending_verification"
```

The entry is created **unverified**: Kit emails a double-opt-in link and the
person is only in the pool once they click it. The response echoes back no
personal data.

### Consent is a fact, not a default

`consent` records what the person actually did. Send the real state of a
ticked checkbox they saw the disclosure next to — never a literal `true`, and
never a checkbox that starts checked. A talent-pool entry is a consent record
you may later have to justify; a hardcoded `true` makes it worthless.

Send `consent: false` and the API rejects the entry with a 422
`consent_required` rather than storing it.

### `consent_ip_address` (secret keys only)

If your own server posts the form on the visitor's behalf, the IP Kit observes
is your egress IP, not theirs. Pass `consent_ip_address` to assert the end
user's IP as the consenting party instead:

```ts
// Server-side, sk_… key. Take the IP from your framework's request object.
await kit.joinTalentPool({
  email,
  consent: form.consent === "on",
  consent_ip_address: requestIp,
});
```

It is **caller-asserted** — Kit cannot verify it — so it is honoured only for
secret (`sk_…`) keys. With a publishable key it is ignored and the observed
request IP is recorded. A malformed value is rejected with a 422
`invalid_consent_ip`.

Signups are rate limited to 5 per hour per IP (429). Other talent-pool codes:
`already_in_talent_pool` (409), `bot_protection_required` (403).

## Job analytics (browser tracker)

Kit's **Hiring → Analytics** dashboard — views, unique visitors, traffic
sources, UTM campaigns, countries, devices, landing pages, and the view → apply
funnel — is fed by page events. Kit's hosted career portal sends them itself; a
site built on this SDK has to, or the dashboard stays empty. `createTracker`
does it: five typed events, batched and posted straight from the visitor's
browser, recorded by Kit as the same events the hosted portal writes.

```ts
// lib/kit-tracker.ts
import { createTracker } from "@startupkit-app/jobs";

// One per site. Safe at module scope: on the server it is a no-op.
export const tracker = createTracker({
  publishableKey: process.env.NEXT_PUBLIC_STARTUPKIT_PUBLISHABLE_KEY,
  onError: (error) => console.warn("Kit analytics:", error),
});
```

The key is a **publishable** `pk_…` key (Kit → Hiring → Career Portal → Public
API Keys). A site that only talks to Kit from the server usually has just a
secret `sk_…` key, so create or copy a `pk_…` key into a new variable;
`NEXT_PUBLIC_STARTUPKIT_PUBLISHABLE_KEY` is the name the official Next.js
template uses. `NEXT_PUBLIC_*` variables are inlined at build time: after
adding it, redeploy.

Then, with `job.id` being the public token from `listJobs` / `getJob`:

| Call | Where |
| --- | --- |
| `tracker.jobBoardViewed()` | jobs list page rendered |
| `tracker.jobViewed(job.id)` | job detail page rendered |
| `tracker.applicationStarted(job.id)` | first real interaction with the apply form (deduped per job) |
| `tracker.applicationSubmitted(job.id)` | after `apply` resolved |
| `tracker.talentPoolJoined()` | after `joinTalentPool` resolved |

Next.js / React (client components):

```tsx
"use client";
import { useEffect, useRef } from "react";
import { tracker } from "@/lib/kit-tracker";

// Jobs list page
useEffect(() => tracker.jobBoardViewed(), []);

// Job detail page
useEffect(() => tracker.jobViewed(job.id), [job.id]);

// Apply form
const autofocused = useRef<HTMLInputElement>(null);

<form
  onFocus={(e) => {
    if (e.target !== autofocused.current) tracker.applicationStarted(job.id);
  }}
  onInput={() => tracker.applicationStarted(job.id)}
  action={formAction}
>
  <input ref={autofocused} name="name" autoFocus />
  …
</form>
```

`onFocus` alone is not enough when a field autofocuses: the browser focuses it
on every page load, so every visit would count as a start. Skip focus on that
field and let `onInput` catch someone typing into it. No autofocused field?
Drop the ref; the two handlers stay the same.

Submit and join events fire only on success. With a Server Action, fire them
from a client effect on the action's result:

```tsx
const [state, formAction] = useActionState(applyAction, null);

useEffect(() => {
  if (state?.ok) tracker.applicationSubmitted(job.id);
}, [state, job.id]);
```

With a client-side call, fire right after it resolves:

```ts
await kit.apply(job.id, input, { turnstileToken });
tracker.applicationSubmitted(job.id);
```

Plain HTML:

```html
<script type="module">
  import { createTracker } from "https://esm.sh/@startupkit-app/jobs@0.5";

  const jobId = new URLSearchParams(location.search).get("job");
  const tracker = createTracker({ publishableKey: "pk_live_…" });
  const form = document.querySelector("form");

  tracker.jobViewed(jobId);
  form.addEventListener("focusin", (event) => {
    if (!event.target.autofocus) tracker.applicationStarted(jobId);
  });
  form.addEventListener("input", () => tracker.applicationStarted(jobId));
</script>
```

Things to know:

- **Publishable keys only.** Visitor identity (masked IP + user agent) and geo
  are read from the browser's request, so relaying events through your server
  would count every visitor as your server. Passing an `sk_…` key throws; that
  is the only thing `createTracker` throws on.
- **Allowed origins.** If the key has an origin allowlist (Hiring → Career
  Portal → Public API Keys), your site's origin must be on it; otherwise every
  batch is a 403 `origin_not_allowed`. Attribution (landing page, referring
  domain, UTM) is anchored on the request Origin, so events for a different host
  are ignored.
- **Tracking never breaks the page.** Outside a browser or with
  `enabled: false` (wire it to your consent manager) the tracker is a silent
  no-op. Without a key it is a no-op that logs one `console.warn`. A blank
  `baseUrl` falls back to the default; an unparseable one goes to `onError` and
  the tracker becomes a no-op. Network errors, non-2xx responses, and per-event
  rejections such as `unknown_job` for a mistyped token go to `onError`.

Events are batched for `flushInterval` ms (default 1000) or until 20 are
queued, and flushed with `fetch(…, { keepalive: true })` when the tab is hidden
or the page unloads. `flush()` sends what is queued now and resolves once every
in-flight batch settled. Each event carries `url` (`location.href`), `referrer`
and an ISO `time`, all captured when you call it.

## Error handling

Non-2xx API responses throw `KitApiError`; failures that never reach the
API (network, DNS, the direct-upload `PUT`) throw `KitNetworkError`.

```ts
import { KitApiError, KitNetworkError } from "@startupkit-app/jobs";

try {
  await kit.apply(job.id, { email });
} catch (error) {
  if (error instanceof KitApiError) {
    switch (error.code) {
      case "already_applied": // 409 with a secret key
        break;
      case "validation_failed": // 422 — see error.fields
        console.log(error.fields); // { email: ["is invalid"], … }
        break;
      case "turnstile_failed": // 422 — refresh the widget and retry
        break;
      default:
        console.error(error.status, error.code, error.message);
    }
  } else if (error instanceof KitNetworkError) {
    // retry / offline UI
  }
}
```

Error codes: `invalid_key` (401), `origin_not_allowed` (403), `not_found` (404),
`already_applied` (409 with a secret key), `validation_failed` / `turnstile_failed` /
`invalid_client_context` / `invalid_content_type` / `file_too_large` (422),
`parameter_missing` (400).
`answerInsight` rejections throw `KitInsightError` (a `KitApiError` subclass);
see [Optional questions after apply](#optional-questions-after-apply).

## API

```ts
createClient({ publishableKey?, secretKey?, baseUrl? }): KitJobsClient

client.listJobs(params?, options?): Promise<Page<Job>>
client.allJobs(params?, options?): AsyncIterable<Job>
client.getJob(publicToken, options?): Promise<JobDetail>
client.createUpload(meta): Promise<UploadTicket>
client.uploadFile(file, meta?): Promise<{ signed_id: string }>
client.apply(publicToken, input, opts?): Promise<ApplicationResult> // secret key
client.apply(publicToken, input, opts?): Promise<ApplicationAcknowledgment> // publishable key
client.answerInsight({ token, id, value }): Promise<InsightAnswerResult>
client.createInsightVideoUpload({ token, id, blob }): Promise<UploadTicket>
client.uploadInsightVideo({ token, id, file }): Promise<{ signed_id: string }>
client.getTalentPool(): Promise<TalentPoolForm>
client.joinTalentPool(input, opts?): Promise<TalentPoolResult>

createTracker({ publishableKey, baseUrl?, enabled?, flushInterval?, onError? }): KitTracker

tracker.jobBoardViewed(): void
tracker.jobViewed(job): void
tracker.applicationStarted(job): void
tracker.applicationSubmitted(job): void
tracker.talentPoolJoined(): void
tracker.track(event): void
tracker.flush(): Promise<void>
```

`JobDetail.stages` includes an optional `compensation` object when the employer
offers a one-time payment for completing that stage:

```ts
for (const stage of job.stages) {
  if (stage.compensation) {
    console.log(
      `${stage.name}: ${stage.compensation.amount} ${stage.compensation.currency}`,
    );
  }
}
```

Stage compensation is separate from the role's recurring `salary` and is omitted
for unpaid stages.

All request/response types (`Job`, `JobDetail`, `ApplicationInput`,
`ApplicationResult`, `ApplicationAcknowledgment`, `ApplicationInsights`, `InsightQuestion`,
`InsightAnswerResult`, `InsightErrorCode`, `InsightVideoInput`,
`InsightVideoUploadInput`, `UploadMeta`, `UploadTicket`, `Page`, `FormField`, `Question`,
`StageCompensation`, `Locale`, `GetJobOptions`, `KitTracker`, `TrackerOptions`,
`TrackEvent`, …) are exported.

## Examples

- [`examples/node-list-jobs.ts`](examples/node-list-jobs.ts) — server-side listing
- [`examples/browser-apply.html`](examples/browser-apply.html) — Turnstile, resume upload and a generic receipt when served as a standalone page
- [`examples/browser-track.html`](examples/browser-track.html) — job page feeding Kit's analytics (view → started → submitted)

### Try the video question locally

Use a test job with an optional video question and a simple application form.
This submits a real application to the configured account. Allow
`http://127.0.0.1:4173` on your publishable key. Set `KIT_PUBLISHABLE_KEY` and
`KIT_SECRET_KEY` in your shell for the same Kit account. From a checkout run

```sh
npm ci
npm run build
node examples/serve-apply.mjs YOUR_JOB_TOKEN
```

Open the printed URL, attach a test CV and apply. The
[local Node server](examples/serve-apply.mjs) submits the application and
returns the questions. The browser keeps the answer token in memory and uses
the publishable key for uploads. Try a retake, choose a file, or skip. The
demo handles video questions only. For a full question deck with server-side
token handling, see the [Next.js template](https://github.com/startupkit-app/nextjs-job-board).

## New-job email alerts

Requires the matching Kit server release. Discover availability before rendering a signup:

```ts
const form = await kit.getJobAlerts();
if (form.accepting_subscriptions) {
  // Call only after the person chooses “Get job alerts”.
  const result = await kit.createJobAlertSubscription(
    { email: "jane@example.com", locale: "en" },
    { turnstileToken: "token-from-widget" } // when form.turnstile.required
  );
  // result.status === "pending_confirmation"
}
```

`GET /api/public/v1/job_alert_subscriptions` returns `accepting_subscriptions`,
`privacy_policy_url`, `turnstile` and `talent_pool_url`. A 404 means alerts are unavailable;
keep the job board usable. Render the privacy link and Turnstile when required.

`POST` to that path sends `{ job_alert_subscription: { email, locale? }, turnstile_token? }`.
A `202` returns `{ status: "pending_confirmation" }` for both new and existing subscribers;
never infer whether an email is already subscribed. Say **Check your inbox**. Alerts start
only after email confirmation, cover new public roles from this employer, and include an
unsubscribe link. They do not inherit the board's current filters.

Offer the talent pool as a separate, optional next step after submitting. Use
`getTalentPool()` and `joinTalentPool()` for its own intake and consent; an alerts signup
never creates a candidate profile or grants talent-pool consent. Keep email addresses in
request bodies, never URLs, analytics or logs. Validation, Turnstile and rate-limit failures
use the existing `KitApiError` handling.

## Releasing (maintainers)

Releases publish to npm via **GitHub Actions + npm Trusted Publishing (OIDC)** —
no `NPM_TOKEN` secret, provenance attached automatically.

1. Bump the version (`npm version patch|minor|major`) and merge to `main`.
2. The `Release` workflow publishes the new version via OIDC.

The workflow is idempotent — it only publishes when `package.json`'s version
isn't already on the registry, and is gated behind the repo variable
`NPM_PUBLISH_ENABLED`. The initial `0.1.0` was published locally (npm requires a
package to exist before a Trusted Publisher can be configured); every release
after is CI-only.

## License

MIT
