/**
 * Wire types for Kit's public hiring API (`/api/public/v1`).
 *
 * The wire format is snake_case and is preserved as-is — the SDK does not
 * rename keys.
 */

/** Pagination envelope returned by list endpoints. */
export interface Pagination {
  current_page: number;
  total_pages: number;
  total_count: number;
  per_page: number;
}

/** Salary range attached to a job, when the posting publishes one. */
export interface Salary {
  min: number | null;
  max: number | null;
  currency: string;
  period: string;
}

/** Languages the API can label a job's place in. Unknown values fall back to `en`. */
export type Locale = "en" | "de" | "fr" | "es" | "pl";

/** A published job posting as returned by the list endpoint. */
export interface Job {
  /** Public token identifying the job (use it with `getJob` / `apply`). */
  id: string;
  title: string;
  department: string | null;
  /**
   * Location exactly as the recruiter typed it — free text that may already say
   * "Remote". Filter on it; render `location_display` instead.
   */
  location: string | null;
  employment_type: string | null;
  /**
   * Whether the role can be done remotely. `location_display` already says so;
   * do not append your own "Remote" label.
   */
  remote: boolean;
  /**
   * The finished place label, each part said once: `"Poznań, Poland · Remote
   * (Poland, EU)"`, `"Berlin"`, `"Remote"`, or `null` when the job has neither a
   * location nor remote. Render this; never join `location` and `remote`
   * yourself. English unless the request passed `locale`. Absent on Kit servers
   * older than the 0.6.0 release.
   */
  location_display?: string | null;
  /** City of the role's office, when known. */
  city?: string | null;
  /** Region (state, province) of the role's office, when known. */
  region?: string | null;
  /** ISO 3166-1 alpha-2 code of the role's office country (`"PL"`), when known. */
  country_code?: string | null;
  /**
   * Where remote candidates can be based: ISO 3166-1 alpha-2 codes plus `"EU"`
   * (any EU member state). Empty when the role is not remote or names no
   * restriction.
   */
  remote_regions?: string[];
  /** ISO 8601 timestamp, or null. */
  published_at: string | null;
  /** Canonical hosted job page URL, or null. */
  url: string | null;
  /** Hosted application form URL, or null when the job has no public page. */
  apply_url: string | null;
  salary?: Salary;
}

export type FormFieldType =
  | "text"
  | "textarea"
  | "file"
  | "url"
  | "select"
  | "multi_select"
  | "checkbox"
  | "email"
  | "phone";

/** One option of a `select` or `multi_select` field on a versioned form. */
export interface FormFieldChoice {
  /** Stable option ID: submit this, not the label. */
  id: string;
  label: string;
}

/** A built-in application form field. */
export interface FormField {
  name: string;
  type: FormFieldType;
  label: string;
  required: boolean;
  placeholder?: string;
  /** Option labels. When `choices` is present, answer with its IDs instead. */
  options?: string[];
  choices?: FormFieldChoice[];
  help_text?: string;
  /** Language the field's text is written in. */
  content_locale?: string;
  max_length?: number;
}

export type QuestionType = "text" | "scenario" | "multiple_choice";

/** A screening question configured on the job posting. */
export interface Question {
  key: string;
  type: QuestionType;
  prompt: string;
  required: boolean;
  max_length: number;
  options?: string[];
}

/** One-time compensation offered for completing a hiring stage. */
export interface StageCompensation {
  /** Amount in whole currency units (for example, `250.5` means 250.50). */
  amount: number;
  /** Currency code configured by the employer, such as `USD` or `EUR`. */
  currency: string;
}

/** A stage in the hiring pipeline (read-only metadata). */
export interface Stage {
  name: string;
  type: string;
  /** Present only when the employer offers compensation for this stage. */
  compensation?: StageCompensation;
}

/** Resume upload constraints for the posting. */
export interface ResumeRequirements {
  /**
   * Whether the posting's first hiring stage mandates a CV. When `true`, an
   * application submitted without `resume_signed_id` is rejected with a 422
   * `validation_failed` — upload the file first and pass the signed id to
   * `apply`. Always present on the wire (never null).
   */
  required: boolean;
  content_types: string[];
  max_byte_size: number;
}

/** Cloudflare Turnstile configuration for browser-side submissions. */
export interface TurnstileConfig {
  required: boolean;
  sitekey: string | null;
}

/** Everything needed to render the application form for a job. */
export interface ApplicationForm {
  fields: FormField[];
  questions: Question[];
  consent_disclosure_html: string;
  resume: ResumeRequirements;
  turnstile: TurnstileConfig;
  /**
   * Present on a versioned form: send it as `response_format` together with
   * `schema_token`, and answer choice fields with `choices[].id`.
   */
  contract_version?: "option_ids_v1";
  /** Token for `ApplicationInput.schema_token`. It expires, and changes when the form does. */
  schema_token?: string;
  schema_revision?: number;
}

/** Full job detail as returned by `getJob`. */
export interface JobDetail extends Job {
  description_html: string;
  accepting_applications: boolean;
  stages: Stage[];
  application_form: ApplicationForm;
}

/** Filters accepted by `listJobs` / `allJobs`. */
export interface ListJobsParams {
  department?: string;
  location?: string;
  employment_type?: string;
  remote?: boolean;
  page?: number;
  per_page?: number;
  /** Language of `location_display`. Defaults to `en`. */
  locale?: Locale;
}

/** One page of results with cursor-style helpers. */
export interface Page<T> {
  data: T[];
  pagination: Pagination;
  hasNextPage: boolean;
  /** Fetches the next page, or returns `null` when on the last page. */
  nextPage(): Promise<Page<T>> | null;
}

/** Blob metadata for `createUpload` and `createInsightVideoUpload`. */
export interface UploadMeta {
  filename: string;
  byte_size: number;
  /** Base64-encoded MD5 digest of the file's bytes. */
  checksum: string;
  content_type: string;
}

/** A signed id plus direct-upload instructions. */
export interface UploadTicket {
  signed_id: string;
  filename: string;
  content_type: string;
  byte_size: number;
  direct_upload: {
    url: string;
    headers: Record<string, string>;
  };
}

/**
 * Optional context from the career site that received the application. Unknown
 * keys and invalid or overlong values are rejected with 422 `invalid_client_context`.
 */
export interface ApplicationClientContext {
  /** Applicant's IPv4 or IPv6 address from a trusted ingress. Honored for secret keys only. */
  ip?: string | null;
  /** Up to 512 characters. */
  user_agent?: string;
  /** Up to 128 characters. */
  accept_language?: string;
  /** Absolute HTTP(S) URL, up to 2,048 characters. Kit keeps the scheme, host and path. */
  referrer?: string;
  /** Absolute HTTP(S) URL, up to 2,048 characters. Kit keeps the scheme, host and path. */
  landing_url?: string;
  /** ISO 8601 timestamp with `Z` or a UTC offset, such as `new Date().toISOString()`. */
  form_started_at?: string;
  /** ISO 8601 timestamp with `Z` or a UTC offset. */
  submitted_at?: string;
  /** IANA time zone, such as `Europe/Warsaw`. */
  timezone?: string;
  geo?: {
    /** ISO 3166-1 alpha-2 country code. */
    country?: string;
    /** IANA time zone. */
    timezone?: string;
  };
  /** Results from the portal's own checks, independent of Kit's verification. */
  portal_checks?: {
    turnstile?: "passed" | "failed" | "unavailable" | "skipped";
    honeypot?: "clean" | "triggered" | "unavailable" | "skipped";
  };
}

/** Campaign tags accepted by the application endpoint. */
export type ApplicationUtm = Partial<
  Record<"utm_source" | "utm_medium" | "utm_campaign" | "utm_term" | "utm_content", string>
>;

/** Application payload for `apply`. */
export interface ApplicationInput {
  email: string;
  first_name?: string;
  last_name?: string;
  phone?: string;
  /**
   * Answers keyed by `FormField.name` or `Question.key`. On a versioned form a
   * `select` answer is one `choices[].id` and a `multi_select` answer an array of them.
   */
  responses?: Record<string, string | string[]>;
  /** Signed id from `uploadFile` / `createUpload` for the resume. */
  resume_signed_id?: string;
  /** Extra file fields, keyed by `FormField.name` → signed id. */
  files?: Record<string, string>;
  client?: ApplicationClientContext;
  utm?: ApplicationUtm;
  /** `application_form.schema_token` from the job, required with `option_ids_v1`. */
  schema_token?: string;
  /**
   * Required when `application_form.contract_version` is set; send that value.
   * `legacy_labels_v1` answers a `select` with its label and cannot answer a `multi_select`.
   */
  response_format?: "option_ids_v1" | "legacy_labels_v1";
}

/** Publishable keys receive the same acknowledgement for new and repeat submissions. */
export interface ApplicationAcknowledgment {
  status: "accepted";
}

/** Result of a successful application submitted with a secret key. */
export interface ApplicationResult {
  /** Application id (`app_…`). */
  id: string;
  status: "submitted";
  /** Public token of the job that was applied to. */
  job: string;
  /** ISO 8601 timestamp. */
  submitted_at: string;
  /**
   * Optional questions the candidate can answer after applying. Present only
   * when the employer asked some and they are still open.
   */
  insights?: ApplicationInsights;
}

export type InsightQuestionType =
  | "text"
  | "textarea"
  | "number"
  | "boolean"
  | "select"
  | "date"
  | "url"
  | "tags"
  | "rating"
  | "video";

/**
 * An insight answer: a string (`text`, `textarea`, `select`, `url`, and `date`
 * as `YYYY-MM-DD`), a number (`number`, `rating`), a boolean, or a list of tags.
 * For video, send the upload's signed id and receive `true` once saved.
 */
export type InsightAnswerValue = string | number | boolean | string[];

/** One optional question the employer asks after apply. */
export interface InsightQuestion {
  /** Opaque question id (`mfd_…`). Pass it to `answerInsight` as `id`. */
  id: string;
  type: InsightQuestionType;
  /** Question text, shown as the recruiter wrote it. */
  prompt: string;
  /** Example input for the field. */
  placeholder?: string;
  /** Options a `select` answer must be one of; suggested tags for `tags`, which also accept new ones. */
  choices?: string[];
  /** Top of a `rating` scale; the scale starts at 1. */
  max?: number;
  /** Character limit for `text`, `textarea`, `url`, and each tag. */
  max_length?: number;
  /** Most tags a `tags` answer may have. */
  max_tags?: number;
  /** Optional recruiter video for a `video` question. Always show the text prompt too. */
  prompt_video_url?: string;
  /** Stop recording after this many seconds for a `video` question. */
  max_duration_seconds?: number;
  /** Maximum size of a `video` answer in bytes. */
  max_bytes?: number;
  /** Absent until answered. A saved video is represented only by `true`. */
  answer?: InsightAnswerValue;
}

/** Returned by `apply` when the employer asks optional questions. */
export interface ApplicationInsights {
  /**
   * Anyone with this token can upload a video and answer for the candidate
   * until `expires_at`. Keep it server-side or in memory, never in a URL.
   */
  token: string;
  /** ISO 8601 timestamp after which answers are refused. */
  expires_at: string;
  /** In the employer's order. */
  questions: InsightQuestion[];
}

interface InsightTarget {
  /** `ApplicationInsights.token` from the `apply` result. */
  token: string;
  /** `InsightQuestion.id`. */
  id: string;
}

/** Payload for `answerInsight`. */
export interface InsightAnswerInput extends InsightTarget {
  value: InsightAnswerValue;
}

/** Metadata for issuing a direct upload ticket for one video question. */
export interface InsightVideoUploadInput extends InsightTarget {
  blob: UploadMeta;
}

/** An approved recording to upload before calling `answerInsight`. */
export interface InsightVideoInput extends InsightTarget {
  /** MP4 or WebM, including a MediaRecorder blob with a codecs parameter. */
  file: Blob;
}

/** Result of a saved answer. */
export interface InsightAnswerResult {
  /** The answer as stored, which may be normalized (trimmed, a bare host given `https://`). */
  answer: {
    id: string;
    value: InsightAnswerValue;
    /** ISO 8601 timestamp. */
    answered_at: string;
  };
  /** Questions still unanswered. */
  remaining: number;
}

/** Known codes on `KitInsightError#code`. Newer servers may send others. */
export type InsightErrorCode =
  | "blank"
  | "too_long"
  | "not_a_number"
  | "out_of_range"
  | "not_a_date"
  | "not_a_choice"
  | "not_boolean"
  | "invalid_url"
  | "too_many_tags"
  | "invalid"
  | "not_askable"
  | "insights_closed";

/** Consent terms a talent-pool signup must show and record. */
export interface TalentPoolConsent {
  /** Whether `TalentPoolInput.consent` must be `true` for an entry to be accepted. */
  required: boolean;
  /** Retention disclosure to render verbatim next to the consent checkbox. */
  disclosure_html: string;
  /** How long an entry is kept on file, in months. */
  retention_months: number;
  /** The account's privacy policy, or `null` when it publishes none. */
  privacy_policy_url: string | null;
}

/** One field of the talent-pool intake form. */
export interface TalentPoolField {
  /** Wire key to send inside `TalentPoolInput` (`email`, `linkedin_url`, …). */
  name: string;
  /** Whether a blank value is rejected with a 422 `validation_failed`. */
  required: boolean;
}

/**
 * Resume constraints for talent-pool signups. Identical to a job posting's:
 * `required` says whether a CV must accompany the entry, and the file is
 * uploaded through the same direct-upload flow.
 */
export type TalentPoolResume = ResumeRequirements;

/** Everything needed to render the talent-pool signup form. */
export interface TalentPoolForm {
  /** Whether the account is currently taking new entries. */
  accepting_signups: boolean;
  /** Consent terms — display `consent.disclosure_html` beside the checkbox. */
  consent: TalentPoolConsent;
  /** The fields to render, in display order. */
  fields: TalentPoolField[];
  /** Resume constraints — validate client-side before uploading. */
  resume: TalentPoolResume;
  /** Turnstile configuration for browser-side signups. */
  turnstile: TurnstileConfig;
}

/** Talent-pool signup payload for `joinTalentPool`. */
export interface TalentPoolInput {
  /** The candidate's email address. Kit sends a double-opt-in link here. */
  email: string;
  /** LinkedIn profile URL. */
  linkedin_url?: string;
  /** Signed id from `uploadFile` / `createUpload` for the resume. */
  resume_signed_id?: string;
  /**
   * Whether the person affirmatively consented (a ticked checkbox). Never
   * hardcode `true` — the value is recorded as a fact about what they did.
   */
  consent: boolean;
  /**
   * IP of the person who consented, for servers that proxy a browser form.
   * Honoured only for secret (`sk_…`) keys; with a publishable key the
   * observed request IP is recorded instead and this is ignored.
   */
  consent_ip_address?: string;
}

/** Result of a successful talent-pool signup. Echoes back no PII. */
export interface TalentPoolResult {
  /** Talent-pool entry id (`tpe_…`). */
  id: string;
  /** Entries start unverified — Kit emails a double-opt-in link. */
  status: "pending_verification";
  /** ISO 8601 timestamp. */
  submitted_at: string;
}

/** JSON error envelope returned by the API on non-2xx responses. */
export interface ErrorEnvelope {
  error: {
    code: string;
    message: string;
    fields?: Record<string, string[]>;
    id?: string | null;
  };
}

/**
 * Per-request fetch options forwarded to the underlying `fetch` on read methods
 * (`listJobs`, `getJob`). `next` integrates with the Next.js data cache (ISR +
 * tag revalidation) and is ignored by runtimes that don't read it.
 */
export interface RequestOptions {
  cache?: RequestCache;
  next?: { revalidate?: number | false; tags?: string[] };
  signal?: AbortSignal;
}

/** Options for `getJob`: the fetch options plus the label language. */
export interface GetJobOptions extends RequestOptions {
  /** Language of `location_display`. Defaults to `en`. */
  locale?: Locale;
}

/** Options for `createClient`. Pass exactly one of the two keys. */
export interface ClientOptions {
  /** Publishable key (`pk_…`) — safe for browsers; CORS-restricted by Origin. */
  publishableKey?: string;
  /** Secret key (`sk_…`) — server-side only. Never ship it to a browser. */
  secretKey?: string;
  /** API origin. Defaults to `https://app.startupkit.app`; blank counts as unset. */
  baseUrl?: string;
}

/** Public job-alert signup configuration. A 404 means this employer has no public alerts. */
export interface JobAlertForm {
  accepting_subscriptions: boolean;
  privacy_policy_url: string | null;
  turnstile: TurnstileConfig;
  /** Optional talent-pool invitation destination; never an automatic signup. */
  talent_pool_url: string;
}

/** Email and optional notification language. Job alerts cover all new public roles. */
export interface JobAlertSubscriptionInput {
  email: string;
  locale?: string;
}

/** Same response for a new, pending or already-confirmed email address. */
export interface JobAlertSubscriptionResult {
  status: "pending_confirmation";
}
