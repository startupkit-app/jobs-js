import { KitApiError, KitNetworkError } from "./errors";
import { isBrowser } from "./internal/env";
import { listJobs, allJobs, getJob } from "./resources/jobs";
import { createInsightVideoUpload, createUpload, uploadFile, uploadInsightVideo } from "./resources/uploads";
import { answerInsight, apply } from "./resources/applications";
import { getTalentPool, joinTalentPool } from "./resources/talent-pool";
import { getJobAlerts, createJobAlertSubscription } from "./resources/job-alerts";
import type {
  ApplicationAcknowledgment,
  ApplicationInput,
  ApplicationResult,
  ClientOptions,
  ErrorEnvelope,
  GetJobOptions,
  InsightAnswerInput,
  InsightAnswerResult,
  InsightVideoInput,
  InsightVideoUploadInput,
  Job,
  JobAlertForm,
  JobAlertSubscriptionInput,
  JobAlertSubscriptionResult,
  JobDetail,
  ListJobsParams,
  Page,
  RequestOptions,
  TalentPoolForm,
  TalentPoolInput,
  TalentPoolResult,
  UploadMeta,
  UploadTicket,
} from "./types";

export const DEFAULT_BASE_URL = "https://app.startupkit.app";

// A blank env var (copied from an empty `.env.example` line) means "not set".
export function resolveBaseUrl(baseUrl: string | undefined): string {
  return baseUrl?.trim() || DEFAULT_BASE_URL;
}

/** Internal HTTP transport shared by the resource modules. */
export interface Http {
  request<T>(
    method: "GET" | "POST" | "PATCH",
    path: string,
    options?: {
      query?: Record<string, string | number | boolean | undefined>;
      body?: unknown;
      request?: RequestOptions;
    }
  ): Promise<T>;
}

/** The client returned by `createClient`. */
export interface KitJobsClient<Submission = ApplicationResult | ApplicationAcknowledgment> {
  /** Lists published jobs, one page at a time. */
  listJobs(params?: ListJobsParams, options?: RequestOptions): Promise<Page<Job>>;
  /** Iterates every published job across all pages. */
  allJobs(params?: ListJobsParams, options?: RequestOptions): AsyncIterable<Job>;
  /** Fetches full job detail (description, stages, application form). */
  getJob(publicToken: string, options?: GetJobOptions): Promise<JobDetail>;
  /** Low-level: registers a blob and returns direct-upload instructions. */
  createUpload(meta: UploadMeta): Promise<UploadTicket>;
  /**
   * High-level resume/file upload: computes the base64 MD5 checksum,
   * registers the blob, PUTs the bytes to storage, and returns the
   * `signed_id` to pass in `apply`.
   */
  uploadFile(
    file: Blob | File,
    meta?: { filename?: string; content_type?: string }
  ): Promise<{ signed_id: string }>;
  /** Submits an application. Only secret keys return an id and optional questions. */
  apply(
    publicToken: string,
    input: ApplicationInput,
    opts?: { turnstileToken?: string }
  ): Promise<Submission>;
  /**
   * Saves the candidate's answer to one optional question from
   * `ApplicationResult.insights`. Throws `KitInsightError` when it is rejected.
   */
  answerInsight(input: InsightAnswerInput): Promise<InsightAnswerResult>;
  /** Get a direct upload ticket for one post-application video question. */
  createInsightVideoUpload(input: InsightVideoUploadInput): Promise<UploadTicket>;
  /** Upload a candidate's chosen take. Send the returned signed_id to `answerInsight` as `value`. */
  uploadInsightVideo(input: InsightVideoInput): Promise<{ signed_id: string }>;
  /** Fetches availability, privacy notice and spam-protection requirements for job alerts. */
  getJobAlerts(options?: RequestOptions): Promise<JobAlertForm>;
  /**
   * Requests job alerts for this employer. The person must confirm by email;
   * this never creates a candidate or talent-pool entry. Submit only after
   * the person explicitly asks to receive new-job emails.
   */
  createJobAlertSubscription(
    input: JobAlertSubscriptionInput,
    opts?: { turnstileToken?: string }
  ): Promise<JobAlertSubscriptionResult>;
  /** Fetches the talent-pool intake schema (consent terms, fields, resume rules). */
  getTalentPool(options?: RequestOptions): Promise<TalentPoolForm>;
  /**
   * Adds someone to the talent pool. The entry is created unverified and Kit
   * emails a double-opt-in link; `input.consent` must reflect an affirmative
   * action by the person, never a hardcoded `true`.
   */
  joinTalentPool(
    input: TalentPoolInput,
    opts?: { turnstileToken?: string }
  ): Promise<TalentPoolResult>;
}

export async function toApiError(response: Response): Promise<KitApiError> {
  let code = "unknown_error";
  let message = `Request failed with status ${response.status}`;
  let fields: Record<string, string[]> | undefined;
  let id: string | undefined;

  try {
    const payload = (await response.json()) as Partial<ErrorEnvelope> | null;
    const error = payload?.error;
    if (error && typeof error === "object") {
      if (typeof error.code === "string") code = error.code;
      if (typeof error.message === "string") message = error.message;
      if (error.fields && typeof error.fields === "object") fields = error.fields;
      if (typeof error.id === "string") id = error.id;
    }
  } catch {
    // Non-JSON error body (proxy error page, etc.) — keep the fallback.
  }

  return new KitApiError({ status: response.status, code, message, fields, id });
}

function createHttp(baseUrl: string, apiKey: string | undefined): Http {
  return {
    async request(method, path, options = {}) {
      if (!apiKey) {
        throw new Error(
          "@startupkit-app/jobs: no API key configured. Pass a publishableKey (pk_…) for browser code or a secretKey (sk_…) on the server."
        );
      }

      const url = new URL(path, baseUrl);
      if (options.query) {
        for (const [key, value] of Object.entries(options.query)) {
          if (value !== undefined) url.searchParams.set(key, String(value));
        }
      }

      const headers: Record<string, string> = {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json",
      };

      // `next` is a Next.js fetch extension; harmless on other runtimes.
      const init: RequestInit & { next?: RequestOptions["next"] } = { method, headers };
      if (options.body !== undefined) {
        headers["Content-Type"] = "application/json";
        init.body = JSON.stringify(options.body);
      }
      if (options.request) {
        if (options.request.cache !== undefined) init.cache = options.request.cache;
        if (options.request.signal !== undefined) init.signal = options.request.signal;
        if (options.request.next !== undefined) init.next = options.request.next;
      }

      let response: Response;
      try {
        response = await fetch(url.toString(), init);
      } catch (cause) {
        throw new KitNetworkError(`Request to ${url} failed`, { cause });
      }

      if (!response.ok) throw await toApiError(response);

      try {
        return (await response.json()) as never;
      } catch (cause) {
        throw new KitNetworkError(
          `Could not parse JSON response from ${url}`,
          { cause }
        );
      }
    },
  };
}

/**
 * Creates a Kit public jobs API client.
 *
 * Pass exactly one of `publishableKey` (`pk_…`, browser-safe) or
 * `secretKey` (`sk_…`, server-only). Using a secret key in a browser
 * throws immediately.
 */
export function createClient(
  options: ClientOptions & { secretKey: string | undefined; publishableKey?: never }
): KitJobsClient<ApplicationResult>;
export function createClient(
  options: ClientOptions & { publishableKey: string | undefined; secretKey?: never }
): KitJobsClient<ApplicationAcknowledgment>;
export function createClient(options?: ClientOptions): KitJobsClient;
export function createClient(options: ClientOptions = {}): KitJobsClient {
  const { publishableKey, secretKey, baseUrl } = options;

  // Always-wrong config/security errors are eager. A *missing* key is an
  // environmental condition (e.g. an env var not yet set at build time), so it
  // defers to the first request — letting the client be constructed at module
  // scope in serverless/SSG without crashing the build.
  if (publishableKey && secretKey) {
    throw new Error(
      "@startupkit-app/jobs: pass either publishableKey or secretKey, not both."
    );
  }

  if (secretKey && isBrowser()) {
    throw new Error(
      "@startupkit-app/jobs: secretKey (sk_…) must never be used in a browser — it would be exposed to every visitor. Use a publishableKey (pk_…) in browser code and keep the secret key on your server."
    );
  }

  const apiKey = secretKey ?? publishableKey;
  const http = createHttp(resolveBaseUrl(baseUrl), apiKey);

  return {
    listJobs: (params, options) => listJobs(http, params, options),
    allJobs: (params, options) => allJobs(http, params, options),
    getJob: (publicToken, options) => getJob(http, publicToken, options),
    createUpload: (meta) => createUpload(http, meta),
    uploadFile: (file, meta) => uploadFile(http, file, meta),
    apply: (publicToken, input, opts) => apply(http, publicToken, input, opts),
    answerInsight: (input) => answerInsight(http, input),
    createInsightVideoUpload: (input) => createInsightVideoUpload(http, input),
    uploadInsightVideo: (input) => uploadInsightVideo(http, input),
    getJobAlerts: (options) => getJobAlerts(http, options),
    createJobAlertSubscription: (input, opts) => createJobAlertSubscription(http, input, opts),
    getTalentPool: (options) => getTalentPool(http, options),
    joinTalentPool: (input, opts) => joinTalentPool(http, input, opts),
  };
}
