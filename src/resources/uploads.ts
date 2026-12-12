import type { Http } from "../client";
import type { InsightVideoInput, InsightVideoUploadInput, UploadMeta, UploadTicket } from "../types";
import { KitNetworkError } from "../errors";
import { md5Base64 } from "../internal/md5";

export function createUpload(http: Http, meta: UploadMeta): Promise<UploadTicket> {
  return http.request<UploadTicket>("POST", "/api/public/v1/direct_uploads", {
    body: { blob: meta },
  });
}

export function createInsightVideoUpload(
  http: Http,
  { token, id, blob }: InsightVideoUploadInput
): Promise<UploadTicket> {
  // MediaRecorder can include codec parameters. Kit signs the base MIME type.
  const content_type = blob.content_type.split(";", 1)[0]!.trim().toLowerCase();
  return http.request<UploadTicket>(
    "POST",
    `/api/public/v1/insight_answers/${encodeURIComponent(id)}/video_upload`,
    { body: { token, blob: { ...blob, content_type } } }
  );
}

export async function uploadInsightVideo(
  http: Http,
  { token, id, file }: InsightVideoInput
): Promise<{ signed_id: string }> {
  const filename = file.type.startsWith("video/mp4") ? "answer.mp4" : "answer.webm";
  const blob = await uploadMeta(file, filename, file.type);
  const ticket = await createInsightVideoUpload(http, { token, id, blob });
  return putFile(ticket, file);
}

export async function uploadFile(
  http: Http,
  file: Blob | File,
  meta: { filename?: string; content_type?: string } = {}
): Promise<{ signed_id: string }> {
  const inferredName =
    typeof File !== "undefined" && file instanceof File ? file.name : undefined;
  const filename = meta.filename ?? inferredName ?? "upload";
  const content_type =
    meta.content_type ?? (file.type || "application/octet-stream");

  const blob = await uploadMeta(file, filename, content_type);
  const ticket = await createUpload(http, blob);
  return putFile(ticket, file);
}

async function uploadMeta(file: Blob, filename: string, content_type: string): Promise<UploadMeta> {
  const checksum = md5Base64(new Uint8Array(await file.arrayBuffer()));
  return { filename, byte_size: file.size, checksum, content_type };
}

async function putFile(ticket: UploadTicket, file: Blob): Promise<{ signed_id: string }> {
  let response: Response;
  try {
    response = await fetch(ticket.direct_upload.url, {
      method: "PUT",
      headers: ticket.direct_upload.headers,
      body: file,
    });
  } catch (cause) {
    throw new KitNetworkError("Direct upload PUT failed", { cause });
  }

  if (!response.ok) {
    throw new KitNetworkError(
      `Direct upload PUT failed with status ${response.status}`
    );
  }

  return { signed_id: ticket.signed_id };
}
