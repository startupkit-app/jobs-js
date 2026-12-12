// Display optional videos one at a time after the application has succeeded.
export function offerVideoAnswers(kit, { token, questions }, receipt) {
  const queue = questions.filter(q => q.type === "video" && !q.answer);
  const total = queue.length;
  let shared = 0;
  showNext();

  function showNext() {
    const question = queue.shift();
    if (!question) {
      if (shared) {
        const summary = document.createElement("span");
        summary.textContent = shared === 1 ? "Video shared with the hiring team." : `${shared} videos shared with the hiring team.`;
        receipt.append(" ", summary);
      }
      receipt.focus();
      return;
    }

    const card = document.querySelector("#video-question").content.firstElementChild.cloneNode(true);
    const title = card.querySelector("h2");
    const intro = card.querySelector(".intro");
    const live = card.querySelector(".live");
    const take = card.querySelector(".take");
    const status = card.querySelector('[role="status"]');
    const countdown = card.querySelector('[role="timer"]');
    const input = card.querySelector("input");
    const record = card.querySelector(".record");
    const start = card.querySelector(".start");
    const stop = card.querySelector(".stop");
    const cancel = card.querySelector(".cancel");
    const send = card.querySelector(".send");
    const choose = card.querySelector(".choose");
    const retake = card.querySelector(".retake");
    const skip = card.querySelector(".skip");
    const formats = input.accept.split(",");
    const mimeType = formats.find(type => window.MediaRecorder?.isTypeSupported?.(type));
    const canRecord = mimeType && navigator.mediaDevices?.getUserMedia;
    const seconds = question.max_duration_seconds;
    const size = question.max_bytes / 1024 / 1024;
    let request, recorder, timer, file, preview;

    card.querySelector("small").textContent = total === 1
      ? "Optional video question"
      : `Optional video question · ${total - queue.length} of ${total}`;
    title.textContent = question.prompt;
    card.querySelector(".limits").textContent = `${seconds} sec · MP4 or WebM · ${size} MiB max`;
    if (!canRecord) choose.classList.add("primary");
    show("idle");
    receipt.after(card);
    title.focus();
    if (question.prompt_video_url) {
      intro.src = question.prompt_video_url;
      intro.onerror = () => { intro.hidden = true; };
      // Try with sound, then muted. Native controls are always available.
      if (!document.hidden && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        intro.play().catch(error => {
          if (error.name !== "NotAllowedError" || document.hidden || intro.hidden || !card.isConnected) return;
          intro.muted = true;
          intro.play().catch(() => {});
        });
      }
    }

    function show(step, message = "") {
      for (const element of card.querySelectorAll("[data-step]")) {
        element.hidden = !element.dataset.step.split(" ").includes(step);
      }
      intro.hidden = step !== "idle" || !question.prompt_video_url || !!intro.error;
      if (!canRecord) {
        record.hidden = true;
        if (step === "idle" && !message) message = "You can choose a video from this device.";
      }
      skip.disabled = step === "sending";
      send.disabled = step !== "review" || !hasVideo();
      send.textContent = step === "sending" ? "Sharing…" : "Share video";
      status.textContent = message;
    }

    function stopRecording() {
      request = null;
      clearInterval(timer);
      // Release both devices now. The final data and stop events arrive later.
      if (recorder?.state === "recording") recorder.stop();
      live.srcObject?.getTracks().forEach(track => track.stop());
      live.srcObject = null;
    }

    function releaseCamera() {
      if (recorder) recorder.onstop = recorder.onerror = recorder.ondataavailable = null;
      stopRecording();
      recorder = null;
    }

    function discard() {
      take.pause();
      take.removeAttribute("src");
      if (preview) URL.revokeObjectURL(preview);
      preview = file = null;
      input.value = "";
    }

    function close() {
      window.removeEventListener("pagehide", close);
      document.removeEventListener("visibilitychange", pause);
      intro.pause();
      card.remove();
      releaseCamera();
      discard();
    }

    function pause() {
      if (!document.hidden) return;
      intro.pause();
      take.pause();
      if (recorder?.state === "recording") stopRecording();
      else if (request) back();
    }

    function back(message) {
      releaseCamera();
      show(file ? "review" : "idle", message);
      (file ? retake : canRecord ? record : choose).focus();
    }

    window.addEventListener("pagehide", close);
    document.addEventListener("visibilitychange", pause);
    skip.onclick = () => { close(); showNext(); };
    cancel.onclick = () => back();
    card.querySelector(".discard").onclick = () => { discard(); back(); };
    card.onkeydown = event => {
      if (event.key === "Escape" && !cancel.hidden) back();
    };

    // Keep an earlier take until the replacement is ready, even if the
    // applicant cancels the file chooser or declines camera access.
    function review(video) {
      if (!video.size || video.size > question.max_bytes || !formats.includes(video.type)) {
        return back(`Choose an MP4 or WebM up to ${size} MiB.`);
      }
      discard();
      file = video;
      preview = URL.createObjectURL(file);
      take.src = preview;
      retake.textContent = file instanceof File ? "Replace" : "Retake";
      show("review");
      take.focus();
    }

    function hasVideo() {
      return take.currentSrc === preview && !take.error && take.readyState >= take.HAVE_METADATA &&
        take.videoWidth > 0 && take.videoHeight > 0;
    }

    take.onloadedmetadata = take.onerror = () => {
      // A replacement may still be waiting for its own metadata.
      if (take.currentSrc !== preview || take.hidden || skip.disabled) return;
      send.disabled = !hasVideo();
      status.textContent = send.disabled ? "Choose an MP4 or WebM with playable video." : "";
    };

    function chooseFile() {
      intro.pause();
      take.pause();
      input.value = "";
      input.click();
    }

    choose.onclick = chooseFile;
    input.onchange = () => { if (input.files.length) review(input.files[0]); };
    retake.onclick = () => file instanceof File ? chooseFile() : openCamera();
    record.onclick = openCamera;

    async function openCamera() {
      intro.pause();
      take.pause();
      show("opening", "Waiting for camera and microphone access…");
      cancel.focus();
      const attempt = request = {};
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: { facingMode: "user" } });
        // The applicant may have canceled or skipped while the permission prompt was open.
        if (attempt !== request) return stream.getTracks().forEach(track => track.stop());
        live.srcObject = stream;
        live.hidden = false;
        await live.play();
        if (attempt !== request) return;
        recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 1_200_000 });
        const chunks = [];
        recorder.ondataavailable = event => chunks.push(event.data);
        recorder.onerror = () => back("Recording stopped. Try again, choose a file or skip.");
        recorder.onstop = () => {
          releaseCamera();
          review(new Blob(chunks, { type: mimeType }));
        };
        show("ready", "Check your camera before you start recording.");
        start.focus();
      } catch {
        if (attempt === request) back("Allow camera and microphone access, choose a file or skip.");
      }
    }

    start.onclick = () => {
      try {
        recorder.start();
      } catch {
        return back("Couldn’t start recording. Try again, choose a file or skip.");
      }
      show("recording");
      stop.focus();
      const deadline = Date.now() + seconds * 1000;
      const tick = () => {
        const left = Math.ceil((deadline - Date.now()) / 1000);
        if (left <= 0) return stop.click();
        countdown.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")} left`;
      };
      tick();
      timer = setInterval(tick, 250);
    };
    stop.onclick = stopRecording;

    send.onclick = async () => {
      if (send.disabled || !hasVideo()) return;
      take.pause();
      show("sending", "Sharing your video with the hiring team…");
      try {
        const id = question.id;
        const { signed_id } = await kit.uploadInsightVideo({ token, id, file });
        await kit.answerInsight({ token, id, value: signed_id });
      } catch {
        show("review", "Your application is in. Please retry the video or skip it.");
        send.focus();
        return;
      }
      shared++;
      close();
      showNext();
    };
  }
}
