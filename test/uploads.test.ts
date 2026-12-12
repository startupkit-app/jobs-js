import { afterEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { createClient, KitNetworkError } from "../src/index";
import { jsonResponse, stubFetch } from "./helpers";

const client = () => createClient({ publishableKey: "pk_test" });

const ticket = {
  signed_id: "signed-abc",
  filename: "resume.pdf",
  content_type: "application/pdf",
  byte_size: 11,
  direct_upload: {
    url: "https://storage.example.com/bucket/key?signature=xyz",
    headers: {
      "Content-Type": "application/pdf",
      "Content-MD5": "ignored-by-test",
    },
  },
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("optional video answers", () => {
  it("uses the question's upload ticket to send the approved take and saves its signed id", async () => {
    const token = "insight-token";
    const question = {
      id: "mfd_introduction",
      type: "video",
      prompt: "What would you like to work on?",
      prompt_video_url: "https://careers.example.com/intro.mp4",
      max_duration_seconds: 90,
      max_bytes: 26214400,
    };
    const file = new Blob(["approved take"], { type: "video/webm;codecs=vp8,opus" });
    const checksum = createHash("md5").update("approved take").digest("base64");
    const headers = { "Content-Type": "video/webm", "Content-MD5": checksum };
    const { calls } = stubFetch((call, index) => {
      if (index === 0) return jsonResponse({
        id: "app_1", status: "submitted", job: "job_1", submitted_at: "2026-12-01T10:00:00Z",
        insights: { token, expires_at: "2026-12-15T10:00:00Z", questions: [question] },
      }, 201);
      if (call.method === "POST") return jsonResponse({
        signed_id: "signed-video",
        direct_upload: { url: ticket.direct_upload.url, headers },
      }, 201);
      if (call.method === "PUT") return new Response(null, { status: 204 });
      return jsonResponse({
        answer: { id: question.id, value: true, answered_at: "2026-12-01T10:02:00Z" },
        remaining: 0,
      });
    });

    const server = createClient({ secretKey: "sk_test" });
    const { insights } = await server.apply("job_1", { email: "jay@example.org", resume_signed_id: "cv" });
    expect(calls[0]!.headers.Authorization).toBe("Bearer sk_test");
    const card = insights!.questions[0]!;
    expect(card.type).toBe("video");
    expect(card.prompt_video_url).toBe(question.prompt_video_url);
    expect(card.max_duration_seconds).toBe(90);
    expect(card.max_bytes).toBe(26214400);
    expect(calls).toHaveLength(1);

    const kit = client();
    const target = { token: insights!.token, id: card.id };
    const { signed_id } = await kit.uploadInsightVideo({ ...target, file });
    expect(calls[1]!.url.pathname).toBe("/api/public/v1/insight_answers/mfd_introduction/video_upload");
    expect(calls[1]!.url.search).toBe("");
    expect(calls[1]!.headers.Authorization).toBe("Bearer pk_test");
    expect(calls[1]!.body).toEqual({
      token,
      blob: { filename: "answer.webm", byte_size: file.size, checksum, content_type: "video/webm" },
    });
    expect(calls[2]!.method).toBe("PUT");
    expect(calls[2]!.url.href).toBe(ticket.direct_upload.url);
    expect(calls[2]!.headers).toEqual(headers);
    expect(calls[2]!.rawBody).toBe(file);
    expect(calls).toHaveLength(3);

    const { answer, remaining } = await kit.answerInsight({ ...target, value: signed_id });
    expect(calls[3]!.method).toBe("PATCH");
    expect(calls[3]!.body).toEqual({ token, answer: { value: "signed-video" } });
    expect(answer.value).toBe(true);
    expect(remaining).toBe(0);
  });

  it("lets a server issue a question-specific MP4 ticket without proxying the bytes", async () => {
    const token = "insight-token";
    const checksum = createHash("md5").update("hello world").digest("base64");
    const blob = { filename: "intro.mp4", byte_size: 11, checksum, content_type: "video/mp4" };
    const upload = {
      ...blob,
      signed_id: "signed-mp4",
      direct_upload: { url: ticket.direct_upload.url, headers: { "Content-Type": "video/mp4" } },
    };
    const { calls } = stubFetch(() => jsonResponse(upload, 201));
    const kit = createClient({ secretKey: "sk_test" });
    const result = await kit.createInsightVideoUpload({
      token,
      id: "mfd_a/b?c",
      blob: { ...blob, content_type: "video/mp4;codecs=avc1,mp4a" },
    });

    expect(calls).toHaveLength(1);
    expect(calls[0]!.method).toBe("POST");
    expect(calls[0]!.url.pathname).toBe("/api/public/v1/insight_answers/mfd_a%2Fb%3Fc/video_upload");
    expect(calls[0]!.url.search).toBe("");
    expect(calls[0]!.headers.Authorization).toBe("Bearer sk_test");
    expect(calls[0]!.body).toEqual({ token, blob });
    expect(result).toEqual(upload);
  });
});

describe("createUpload", () => {
  it("POSTs blob metadata wrapped in { blob } and returns the ticket", async () => {
    const { calls } = stubFetch(() => jsonResponse(ticket, 201));

    const meta = {
      filename: "resume.pdf",
      byte_size: 11,
      checksum: "abc==",
      content_type: "application/pdf",
    };
    const result = await client().createUpload(meta);

    expect(calls[0]!.method).toBe("POST");
    expect(calls[0]!.url.pathname).toBe("/api/public/v1/direct_uploads");
    expect(calls[0]!.headers["Content-Type"]).toBe("application/json");
    expect(calls[0]!.body).toEqual({ blob: meta });
    expect(result.signed_id).toBe("signed-abc");
    expect(result.direct_upload.url).toContain("storage.example.com");
  });
});

describe("uploadFile", () => {
  const fileBytes = new TextEncoder().encode("hello world");
  const expectedChecksum = createHash("md5").update(fileBytes).digest("base64");

  it("computes the base64 MD5 checksum, registers the blob, then PUTs the bytes", async () => {
    const { calls } = stubFetch((call) =>
      call.method === "POST"
        ? jsonResponse(ticket, 201)
        : new Response(null, { status: 200 })
    );

    const blob = new Blob([fileBytes], { type: "application/pdf" });
    const result = await client().uploadFile(blob, { filename: "resume.pdf" });

    expect(result).toEqual({ signed_id: "signed-abc" });
    expect(calls).toHaveLength(2);

    const register = calls[0]!;
    expect(register.body).toEqual({
      blob: {
        filename: "resume.pdf",
        byte_size: 11,
        checksum: expectedChecksum,
        content_type: "application/pdf",
      },
    });

    const put = calls[1]!;
    expect(put.method).toBe("PUT");
    expect(put.url.toString()).toBe(ticket.direct_upload.url);
    expect(put.headers).toEqual(ticket.direct_upload.headers);
    expect(put.rawBody).toBe(blob);
  });

  // `File` is only a global on Node 20+. On Node 18 it's absent and the SDK
  // intentionally degrades (no filename inference), so this capability test
  // only runs where `File` exists.
  it.skipIf(typeof File === "undefined")("infers filename and content type from a File", async () => {
    const { calls } = stubFetch((call) =>
      call.method === "POST"
        ? jsonResponse(ticket, 201)
        : new Response(null, { status: 200 })
    );

    const file = new File([fileBytes], "cv.pdf", { type: "application/pdf" });
    await client().uploadFile(file);

    expect(calls[0]!.body).toEqual({
      blob: {
        filename: "cv.pdf",
        byte_size: 11,
        checksum: expectedChecksum,
        content_type: "application/pdf",
      },
    });
  });

  it("falls back to application/octet-stream for typeless blobs", async () => {
    const { calls } = stubFetch((call) =>
      call.method === "POST"
        ? jsonResponse(ticket, 201)
        : new Response(null, { status: 200 })
    );

    await client().uploadFile(new Blob([fileBytes]));

    const blobMeta = (calls[0]!.body as { blob: { filename: string; content_type: string } }).blob;
    expect(blobMeta.filename).toBe("upload");
    expect(blobMeta.content_type).toBe("application/octet-stream");
  });

  it("throws KitNetworkError when the storage PUT fails", async () => {
    stubFetch((call) =>
      call.method === "POST"
        ? jsonResponse(ticket, 201)
        : new Response("denied", { status: 403 })
    );

    const error = await client()
      .uploadFile(new Blob([fileBytes], { type: "application/pdf" }))
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(KitNetworkError);
    expect((error as Error).message).toMatch(/403/);
  });
});
