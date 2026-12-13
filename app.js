import { FaceLandmarker, FilesetResolver } from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";

const $ = (id) => document.getElementById(id);

const stage = $("stage");
const video = $("cam");
const canvas = $("overlay");
const ctx = canvas.getContext("2d");

const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
let oscs = [];
let hornTimer = null;
let loopAudio = null;
let ringing = false;

let clips = JSON.parse(localStorage.getItem("sg_clips") || "[]");
let recorder = null;
let chunks = [];
let recording = false;

let tracker = null;
let live = false;
let showGuide = true;
let baseY = null;
let noseY = null;

let slouches = 0;
let snaps = 0;
let badFrames = 0;
let frames = 0;
let badSince = null;
let alerting = false;
let muted = false;
let away = false;

let seconds = 0;
let upright = 0;
let streak = 0;
let bestStreak = 0;
const logs = [["time", "score", "drop", "tilt", "ear"]];

const soundFiles = {
  vine: "sounds/vine-boom.mp3",
  emotional: "sounds/emotional-damage.mp3",
  bruh: "sounds/bruh.mp3"
};

$("themeBtn").onclick = () => {
  const dark = document.documentElement.dataset.theme === "dark";
  document.documentElement.dataset.theme = dark ? "light" : "dark";
  $("themeBtn").textContent = dark ? "Dark Mode" : "Light Mode";
};

document.querySelectorAll(".tab").forEach((tab) => {
  tab.onclick = () => {
    document.querySelectorAll(".tab, .pane").forEach((el) => el.classList.remove("active"));
    tab.classList.add("active");
    $(`tab-${tab.dataset.tab}`).classList.add("active");
    if (tab.dataset.tab === "receipt") drawReceipt();
  };
});

function blastHorn() {
  if (audioCtx.state === "suspended") audioCtx.resume();
  const t = audioCtx.currentTime;

  const voices = [
    [349.23, -8, 0.35],
    [349.23, 9, 0.35],
    [440.0, -6, 0.32],
    [440.0, 7, 0.32],
    [174.61, 0, 0.4]
  ];

  const filter = audioCtx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(1950, t);
  filter.Q.value = 3.2;

  const gain = audioCtx.createGain();
  gain.gain.setValueAtTime(0.001, t);
  gain.gain.linearRampToValueAtTime(0.95, t + 0.04);
  gain.gain.setValueAtTime(0.95, t + 0.28);
  gain.gain.exponentialRampToValueAtTime(0.01, t + 0.36);
  gain.gain.setValueAtTime(0.01, t + 0.44);
  gain.gain.linearRampToValueAtTime(1.0, t + 0.49);
  gain.gain.setValueAtTime(0.95, t + 1.35);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 1.65);

  filter.connect(gain);
  gain.connect(audioCtx.destination);

  voices.forEach(([freq, detune, vol]) => {
    const osc = audioCtx.createOscillator();
    const vGain = audioCtx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.linearRampToValueAtTime(freq * 0.96, t + 1.65);
    osc.detune.value = detune;
    vGain.gain.value = vol;

    osc.connect(vGain);
    vGain.connect(filter);
    osc.start(t);
    osc.stop(t + 1.7);
    oscs.push(osc);
  });
}

function startHornLoop() {
  blastHorn();
  hornTimer = setInterval(() => {
    if (ringing && !muted) blastHorn();
  }, 1800);
}

function startAlarm() {
  if (ringing || muted) return;
  ringing = true;
  stage.classList.add("ringing");

  const mode = $("soundMode").value;
  let src = soundFiles[mode] || null;

  if (mode === "custom" && clips.length) {
    src = clips[Math.floor(Math.random() * clips.length)].data;
  }

  if (src) {
    loopAudio = new Audio(src);
    loopAudio.loop = true;
    loopAudio.play().catch(startHornLoop);
  } else {
    startHornLoop();
  }
}

function stopAlarm() {
  if (!ringing) return;
  ringing = false;
  stage.classList.remove("ringing");

  clearInterval(hornTimer);
  hornTimer = null;

  oscs.forEach((o) => {
    try { o.stop(); } catch {}
  });
  oscs = [];

  if (loopAudio) {
    loopAudio.pause();
    loopAudio.currentTime = 0;
    loopAudio = null;
  }
}

function renderClips() {
  localStorage.setItem("sg_clips", JSON.stringify(clips));
  const list = $("clipList");
  list.innerHTML = "";

  clips.forEach((clip, i) => {
    const row = document.createElement("div");
    row.className = "clip-row";
    row.innerHTML = `
      <span class="clip-name">${clip.name}</span>
      <div class="clip-btns">
        <button class="chip-btn" data-play="${i}">Play</button>
        <button class="chip-btn" data-del="${i}">×</button>
      </div>
    `;
    list.appendChild(row);
  });

  list.querySelectorAll("[data-play]").forEach((btn) => {
    btn.onclick = () => new Audio(clips[btn.dataset.play].data).play();
  });

  list.querySelectorAll("[data-del]").forEach((btn) => {
    btn.onclick = () => {
      clips.splice(btn.dataset.del, 1);
      renderClips();
    };
  });
}

$("fileIn").onchange = (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onloadend = () => {
    clips.unshift({ name: file.name, data: reader.result });
    $("soundMode").value = "custom";
    renderClips();
  };
  reader.readAsDataURL(file);
  e.target.value = "";
};

$("recBtn").onclick = async () => {
  const btn = $("recBtn");
  if (!recording) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recorder = new MediaRecorder(stream);
      chunks = [];
      recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      recorder.onstop = () => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const title = prompt("Name this voice roast:", `Voice roast #${clips.length + 1}`);
          if (title) {
            clips.unshift({ name: title.trim(), data: reader.result });
            $("soundMode").value = "custom";
            renderClips();
          }
        };
        reader.readAsDataURL(new Blob(chunks, { type: "audio/webm" }));
        stream.getTracks().forEach((t) => t.stop());
      };
      recorder.start();
      recording = true;
      btn.textContent = "Stop recording…";
      btn.classList.add("recording");
    } catch {
      alert("Microphone access denied.");
    }
  } else {
    recorder.stop();
    recording = false;
    btn.textContent = "Record my own voice";
    btn.classList.remove("recording");
  }
};

renderClips();

$("slouchRange").oninput = (e) => {
  const v = parseFloat(e.target.value);
  $("slouchLbl").textContent = v <= 0.04 ? "Strict" : v >= 0.075 ? "Relaxed" : "Medium";
};

$("tiltRange").oninput = (e) => {
  $("tiltLbl").textContent = `${e.target.value}°`;
};

$("guideBtn").onclick = () => {
  showGuide = !showGuide;
  $("guideBtn").textContent = showGuide ? "Guide Line" : "Clean View";
};

$("muteBtn").onclick = () => {
  muted = !muted;
  $("muteBtn").textContent = muted ? "Sound: Off" : "Sound: On";
  if (muted) stopAlarm();
  else if (alerting) startAlarm();
};

$("testBtn").onclick = () => {
  startAlarm();
  setTimeout(() => {
    if (!alerting) stopAlarm();
  }, 2200);
};

async function boot() {
  const vision = await FilesetResolver.forVisionTasks(
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
  );
  tracker = await FaceLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath: "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
      delegate: "GPU"
    },
    runningMode: "VIDEO",
    numFaces: 1
  });
  $("status").textContent = "Ready";
  $("dot").classList.add("live");
  $("startBtn").disabled = false;
}

boot();

$("startBtn").onclick = async () => {
  const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 } });
  video.srcObject = stream;
  video.onloadeddata = () => {
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    live = true;
    $("onboard").style.display = "none";
    $("calBtn").disabled = false;
    $("snapBtn").disabled = false;
    $("status").textContent = "Sit straight & click Set Good Posture";
    $("postureState").textContent = "Uncalibrated";
    loop();
  };
};

$("calBtn").onclick = () => {
  if (noseY === null) return;
  stopAlarm();
  alerting = false;
  badSince = null;
  $("calBtn").disabled = true;

  let left = 3;
  const box = $("callout");
  box.classList.remove("danger");
  box.style.display = "block";
  $("calloutBig").textContent = left;
  $("calloutMsg").textContent = "Sit straight and look at your screen…";

  const cd = setInterval(() => {
    left--;
    if (left > 0) {
      $("calloutBig").textContent = left;
    } else {
      clearInterval(cd);
      baseY = noseY;
      box.style.display = "none";
      $("calBtn").disabled = false;
      $("calBtn").textContent = "Recalibrate";
      $("status").textContent = "Monitoring posture";
    }
  }, 1000);
};

function takeSnap(tag = "Slouching") {
  if (!live) return;
  const c = document.createElement("canvas");
  c.width = 480;
  c.height = 300;
  const g = c.getContext("2d");

  g.save();
  g.scale(-1, 1);
  g.drawImage(video, -480, 0, 480, 300);
  g.restore();

  const url = c.toDataURL("image/jpeg", 0.85);
  const grid = $("snapGrid");
  if (snaps === 0) grid.innerHTML = "";

  snaps++;
  $("snapsTab").textContent = `Snaps (${snaps})`;

  const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const card = document.createElement("div");
  card.className = "snap-card";
  card.innerHTML = `
    <img src="${url}" alt="Snapshot" />
    <div class="snap-foot">
      <span>${tag} · ${time}</span>
      <a href="${url}" download="spineguard-${Date.now()}.jpg">Download</a>
    </div>
  `;
  grid.prepend(card);
}

$("snapBtn").onclick = () => takeSnap("Manual snap");

$("clearSnaps").onclick = () => {
  snaps = 0;
  $("snapsTab").textContent = "Snaps (0)";
  $("snapGrid").innerHTML = `<p class="empty">No snapshots yet.</p>`;
};

$("csvBtn").onclick = () => {
  const csv = "data:text/csv;charset=utf-8," + logs.map((r) => r.join(",")).join("\n");
  const a = document.createElement("a");
  a.href = encodeURI(csv);
  a.download = `spineguard-${Date.now()}.csv`;
  a.click();
};

function drawReceipt() {
  const c = $("receiptCanvas");
  const g = c.getContext("2d");
  const score = parseInt($("scoreVal").textContent);

  g.fillStyle = "#111113";
  g.fillRect(0, 0, c.width, c.height);

  g.strokeStyle = "#27272a";
  g.lineWidth = 2;
  g.strokeRect(14, 14, c.width - 28, c.height - 28);

  g.fillStyle = "#fafafa";
  g.font = "700 20px -apple-system, sans-serif";
  g.fillText("SPINEGUARD RECEIPT", 32, 54);

  g.fillStyle = "#71717a";
  g.font = "12px monospace";
  g.fillText(new Date().toLocaleDateString(), 32, 74);

  g.beginPath();
  g.setLineDash([4, 4]);
  g.moveTo(32, 92);
  g.lineTo(c.width - 32, 92);
  g.stroke();
  g.setLineDash([]);

  g.fillStyle = score >= 85 ? "#22c55e" : score >= 60 ? "#eab308" : "#ef4444";
  g.font = "700 54px -apple-system, sans-serif";
  g.fillText(`${score}%`, 32, 160);

  g.fillStyle = "#a1a1aa";
  g.font = "13px -apple-system, sans-serif";
  g.fillText("UPRIGHT POSTURE INTEGRITY", 32, 182);

  const items = [
    ["SESSION TIME", $("timer").textContent],
    ["UPRIGHT TIME", `${upright}s`],
    ["BEST STREAK", `${bestStreak}s`],
    ["TOTAL SLOUCHES", `${slouches}`]
  ];

  let y = 230;
  items.forEach(([k, v]) => {
    g.fillStyle = "#71717a";
    g.font = "12px monospace";
    g.fillText(k, 32, y);
    g.fillStyle = "#fafafa";
    g.font = "700 14px monospace";
    g.fillText(v, 220, y);
    y += 32;
  });

  g.beginPath();
  g.setLineDash([4, 4]);
  g.moveTo(32, 362);
  g.lineTo(c.width - 32, 362);
  g.stroke();
  g.setLineDash([]);

  const verdict = score >= 85 ? "VERDICT: TITANIUM SPINE" : score >= 60 ? "VERDICT: MILD SHRIMP" : "VERDICT: CERTIFIED SHRIMP";
  g.fillStyle = "#fafafa";
  g.font = "700 14px monospace";
  g.fillText(verdict, 32, 396);
}

$("refreshReceipt").onclick = drawReceipt;

$("dlReceipt").onclick = () => {
  drawReceipt();
  const a = document.createElement("a");
  a.href = $("receiptCanvas").toDataURL("image/png");
  a.download = `spineguard-receipt-${Date.now()}.png`;
  a.click();
};

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function drawGuide(nose) {
  if (!showGuide) return;
  const { width: w, height: h } = canvas;

  if (baseY !== null) {
    const limitY = (baseY + parseFloat($("slouchRange").value)) * h;
    ctx.strokeStyle = alerting ? "rgba(239, 68, 68, 0.9)" : "rgba(255, 255, 255, 0.35)";
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(w * 0.25, limitY);
    ctx.lineTo(w * 0.75, limitY);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.fillStyle = alerting ? "#ef4444" : "#22c55e";
  ctx.beginPath();
  ctx.arc(nose.x * w, nose.y * h, 5, 0, Math.PI * 2);
  ctx.fill();
}

function loop() {
  if (!live) return;
  const now = performance.now();
  const res = tracker.detectForVideo(video, now);
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (!res.faceLandmarks?.length) {
    away = true;
    badSince = null;
    alerting = false;
    stopAlarm();

    if (baseY !== null) {
      $("dot").className = "dot away";
      $("postureState").textContent = "Away from desk";
      $("postureState").style.color = "var(--muted)";
      if (!["3", "2", "1"].includes($("calloutBig").textContent)) {
        $("callout").style.display = "none";
      }
    }
    requestAnimationFrame(loop);
    return;
  }

  away = false;
  const lm = res.faceLandmarks[0];
  const nose = lm[1];
  noseY = nose.y;

  const earL = dist(lm[159], lm[145]) / dist(lm[33], lm[133]);
  const earR = dist(lm[386], lm[374]) / dist(lm[362], lm[263]);
  const ear = (earL + earR) / 2;
  $("earVal").textContent = ear.toFixed(2);

  const dy = (lm[263].y - lm[33].y) * canvas.height;
  const dx = (lm[263].x - lm[33].x) * canvas.width;
  const tilt = Math.abs(Math.atan2(dy, dx) * (180 / Math.PI));
  $("tiltVal").textContent = `${tilt.toFixed(1)}°`;

  drawGuide(nose);

  if (baseY !== null) {
    frames++;
    const thresh = parseFloat($("slouchRange").value);
    const tiltMax = parseFloat($("tiltRange").value);
    const drop = noseY - baseY;

    const pct = Math.max(0, Math.min(100, Math.round((drop / thresh) * 100)));
    const fill = $("meterFill");
    fill.style.width = `${pct}%`;
    $("meterPct").textContent = `${pct}%`;
    fill.style.backgroundColor = pct >= 100 ? "var(--bad)" : pct > 70 ? "#eab308" : "var(--ok)";

    const slouching = drop > thresh;
    const tilted = tilt > tiltMax;
    const sleepy = ear < 0.19;

    if (slouching || tilted || sleepy) {
      badFrames++;
      if (!badSince) badSince = now;

      // 1.5s grace period so reaching for water or standing up doesn't false-trigger
      if (now - badSince >= 1500) {
        $("dot").className = "dot bad";

        const box = $("callout");
        box.classList.add("danger");
        box.style.display = "block";
        $("calloutBig").textContent = sleepy ? "Wake up" : "Sit straight";
        $("calloutMsg").textContent = sleepy
          ? "Alarm stops when you open your eyes"
          : tilted
          ? `Head tilted ${tilt.toFixed(0)}° — level your neck`
          : "Alarm will keep ringing until you sit upright";

        const state = sleepy ? "Drowsy" : tilted ? "Tilted" : "Slouching";
        $("postureState").textContent = state;
        $("postureState").style.color = "var(--bad)";

        startAlarm();

        if (!alerting) {
          alerting = true;
          slouches++;
          $("slouchVal").textContent = slouches;
          takeSnap(state);
        }
      }
    } else {
      badSince = null;
      alerting = false;
      stopAlarm();
      $("dot").className = "dot live";

      if (!["3", "2", "1"].includes($("calloutBig").textContent)) {
        $("callout").style.display = "none";
      }
      $("postureState").textContent = "Good";
      $("postureState").style.color = "var(--ok)";
    }

    const score = Math.max(0, Math.round(((frames - badFrames) / frames) * 100));
    $("scoreVal").textContent = `${score}%`;
  }

  requestAnimationFrame(loop);
}

setInterval(() => {
  if (live && !away) {
    seconds++;
    const m = String(Math.floor(seconds / 60)).padStart(2, "0");
    const s = String(seconds % 60).padStart(2, "0");
    $("timer").textContent = `${m}:${s}`;
  }
  if (baseY !== null && !away) {
    if (!alerting) {
      upright++;
      streak++;
      if (streak > bestStreak) bestStreak = streak;
    } else {
      streak = 0;
    }
    $("uprightTime").textContent = `${upright}s`;
    $("streakVal").textContent = `${bestStreak}s`;
    logs.push([
      new Date().toISOString(),
      $("scoreVal").textContent.replace("%", ""),
      (noseY - baseY).toFixed(4),
      $("tiltVal").textContent.replace("°", ""),
      $("earVal").textContent
    ]);
  }
}, 1000);