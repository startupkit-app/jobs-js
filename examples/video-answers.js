// Display optional videos one at a time after the application has succeeded.
export function offerVideoAnswers(kit, { token, questions }, receipt) {
  const queue = questions.filter(q => q.type === "video" && !q.answer);
  const confirmation = receipt.textContent;
  showNext();

  function showNext() {
    const question = queue.shift();
    if (!question) return;

    const card = document.querySelector("#video-question").content.firstElementChild.cloneNode(true);
    const title = card.querySelector("h2");
    const intro = card.querySelector(".intro");
    const take = card.querySelector(".take");
    const status = card.querySelector('[role="status"]');
    const input = card.querySelector("input");
    const record = card.querySelector(".record");
    const stop = card.querySelector(".stop");
    const send = card.querySelector(".send");
    const choose = card.querySelector(".choose");
    const retake = card.querySelector(".retake");
    const skip = card.querySelector(".skip");
    const formats = input.accept.split(",");
    const mimeType = formats.find(type => window.MediaRecorder?.isTypeSupported(type));
    const canRecord = mimeType && navigator.mediaDevices?.getUserMedia;
    const seconds = question.max_duration_seconds;
    const size = question.max_bytes / 1024 / 1024;
    let recorder, timer, file, preview;

    title.textContent = question.prompt;
    card.querySelector(".limits").textContent = `${seconds} sec · MP4 or WebM · ${size} MiB max`;
    receipt.after(card);
    title.focus();
    if (!canRecord) choose.classList.add("primary");
    show("idle");
    if (question.prompt_video_url) {
      intro.src = question.prompt_video_url;
      intro.onerror = () => { intro.hidden = true; };
      // Try with sound, then muted. Native controls are always available.
      if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
        intro.play().catch(error => {
          if (error.name !== "NotAllowedError" || intro.hidden || !card.isConnected) return;
          intro.muted = true;
          intro.play().catch(() => {});
        });
      }
    }

    function show(step, message = "") {
      status.textContent = message;
      status.hidden = !message;
      intro.hidden = step !== "idle" || !question.prompt_video_url || !!intro.error;
      take.hidden = step !== "review" && step !== "recording";
      record.hidden = step !== "idle" || !canRecord;
      choose.hidden = step !== "idle";
      stop.hidden = step !== "recording";
      retake.hidden = send.hidden = step !== "review";
    }

    function releaseCamera() {
      clearInterval(timer);
      take.srcObject?.getTracks().forEach(track => track.stop());
      take.srcObject = null;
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
      if (recorder?.state === "recording") recorder.stop();
    }

    window.addEventListener("pagehide", close);
    document.addEventListener("visibilitychange", pause);
    skip.onclick = () => { close(); showNext(); };
    retake.onclick = () => {
      discard();
      show("idle");
      (canRecord ? record : choose).focus();
    };

    // Both paths keep the take on this device until Share video is pressed.
    function review(video) {
      if (!video.size || video.size > question.max_bytes || !formats.includes(video.type)) {
        input.value = "";
        return show("idle", `Choose an MP4 or WebM up to ${size} MiB.`);
      }
      file = video;
      preview = URL.createObjectURL(file);
      take.src = preview;
      take.controls = true;
      take.muted = false;
      retake.textContent = file instanceof File ? "Replace" : "Retake";
      show("review", "Review your video before sharing.");
      take.focus();
    }

    choose.onclick = () => { intro.pause(); input.click(); };
    input.onchange = () => { if (input.files.length) review(input.files[0]); };
    stop.onclick = () => { if (recorder.state === "recording") recorder.stop(); };

    record.onclick = async () => {
      intro.pause();
      show("opening", "Waiting for camera and microphone access…");
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: { facingMode: "user" } });
        // The applicant may have skipped while the permission prompt was open.
        if (!card.isConnected || document.hidden) {
          stream.getTracks().forEach(track => track.stop());
          return show("idle");
        }
        take.srcObject = stream;
        take.muted = true;
        take.controls = false;
        take.hidden = false;
        await take.play();
        if (!card.isConnected || document.hidden) {
          releaseCamera();
          return show("idle");
        }
        recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 1_200_000 });
        const chunks = [];
        recorder.ondataavailable = event => chunks.push(event.data);
        recorder.onerror = () => {
          recorder.onstop = null;
          releaseCamera();
          show("idle", "Recording stopped. Try again, choose a file or skip.");
        };
        recorder.onstop = () => {
          releaseCamera();
          if (card.isConnected) review(new Blob(chunks, { type: mimeType }));
        };
        recorder.start();
        show("recording", "Recording…");
        stop.focus();
        const deadline = Date.now() + seconds * 1000;
        const tick = () => {
          const left = Math.ceil((deadline - Date.now()) / 1000);
          if (left <= 0) return stop.click();
          stop.querySelector("span").textContent = `· ${left}s`;
        };
        tick();
        timer = setInterval(tick, 250);
      } catch {
        releaseCamera();
        show("idle", "Allow camera and microphone access, choose a file or skip this question.");
      }
    };

    send.onclick = async () => {
      send.disabled = retake.disabled = skip.disabled = true;
      show("review", "Sending video…");
      try {
        const id = question.id;
        const { signed_id } = await kit.uploadInsightVideo({ token, id, file });
        await kit.answerInsight({ token, id, value: signed_id });
        receipt.textContent = "Video sent · " + confirmation;
        close();
        showNext();
      } catch {
        show("review", "Your application is in. Please retry the video or skip it.");
        send.disabled = retake.disabled = skip.disabled = false;
      }
    };
  }
}
