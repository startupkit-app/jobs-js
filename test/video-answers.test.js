import { afterEach, expect, it, vi } from "vitest";
import { offerVideoAnswers } from "../examples/video-answers.js";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function openQuestion() {
  vi.useFakeTimers();
  const tracks = [{ stop: vi.fn() }, { stop: vi.fn() }];
  const mediaDevices = { getUserMedia: async () => ({ getTracks: () => tracks }) };
  class Recorder {
    static isTypeSupported() { return true; }
    state = "inactive";
    start() { this.state = "recording"; }
    stop() {
      this.state = "inactive";
      // MediaRecorder delivers the final bytes after stop() has returned.
      queueMicrotask(() => {
        this.ondataavailable?.({ data: new Blob(["final frame"]) });
        this.onstop?.();
      });
    }
  }
  vi.stubGlobal("navigator", { mediaDevices });
  vi.stubGlobal("MediaRecorder", Recorder);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { MediaRecorder: Recorder }));

  const controls = { input: { accept: "video/webm,video/mp4" } };
  const card = {
    querySelector: key => controls[key] ??= { focus() {}, pause() {}, play() {}, removeAttribute() {} },
    querySelectorAll: () => [],
    remove() {},
  };
  vi.stubGlobal("document", Object.assign(new EventTarget(), {
    querySelector: () => ({ content: { firstElementChild: { cloneNode: () => card } } }),
    createElement: () => ({}),
  }));
  const kit = {
    uploadInsightVideo: vi.fn(async () => ({ signed_id: "signed-video" })),
    answerInsight: vi.fn(),
  };
  const question = { type: "video", id: "q", max_duration_seconds: 90, max_bytes: 26214400 };
  offerVideoAnswers(kit, { token: "token", questions: [question] }, { after() {}, append() {}, focus() {} });
  return { kit, controls, tracks };
}

function metadata(take, src, width, height) {
  Object.assign(take, { currentSrc: src, HAVE_METADATA: 1, readyState: 1, videoWidth: width, videoHeight: height });
  take.onloadedmetadata();
}

it.each(["recording", "waiting for final data"])("keeps a local take when hidden while %s", async state => {
  const { kit, controls, tracks } = openQuestion();
  await controls[".record"].onclick();
  controls[".start"].onclick();
  if (state === "waiting for final data") controls[".stop"].onclick();
  document.hidden = true;
  document.dispatchEvent(new Event("visibilitychange"));
  for (const track of tracks) expect(track.stop).toHaveBeenCalledOnce();

  await Promise.resolve();
  document.hidden = false;
  document.dispatchEvent(new Event("visibilitychange"));
  const take = controls[".take"];
  expect(take.src).toEqual(expect.stringMatching(/^blob:/));
  expect(controls[".send"].disabled).toBe(true);
  metadata(take, take.src, 640, 480);
  expect(controls[".send"].disabled).toBe(false);
  expect(kit.uploadInsightVideo).not.toHaveBeenCalled();

  await controls[".send"].onclick();
  const { file } = kit.uploadInsightVideo.mock.calls[0][0];
  expect(await file.text()).toBe("final frame");
  expect(kit.answerInsight).toHaveBeenCalledWith({ id: "q", token: "token", value: "signed-video" });
});

it("enables sharing only for the current file with video dimensions", () => {
  const { controls } = openQuestion();
  const take = controls[".take"];
  const choose = name => {
    controls.input.files = [new File(["clip"], name, { type: "video/webm" })];
    controls.input.onchange();
  };
  choose("old.webm");
  const old = take.src;
  metadata(take, old, 640, 480);
  expect(controls[".send"].disabled).toBe(false);
  choose("audio.webm");
  expect(controls[".send"].disabled).toBe(true);
  metadata(take, old, 640, 480);
  expect(controls[".send"].disabled).toBe(true);
  metadata(take, take.src, 0, 0);
  expect(controls[".send"].disabled).toBe(true);
  choose("replacement.webm");
  metadata(take, take.src, 360, 640);
  expect(controls[".send"].disabled).toBe(false);
  controls[".discard"].onclick();
});
