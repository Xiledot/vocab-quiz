// Playback uses small, pre-rendered MP3s. The model only runs in GitHub Actions.
let testSound = null;
let voiceContext;
let audioIndex;
let indexTime = 0;
const audioCache = new Map();
const voiceIds = new Map();

function loadAudioIndex(refresh = false) {
  if (!audioIndex || refresh || Date.now() - indexTime > 15 * 60 * 1000) {
    indexTime = Date.now();
    const request = fetch("./audio/index.json", { cache: "no-cache" }).then(response => {
      if (!response.ok) throw Error("Audio index unavailable");
      return response.json();
    });
    audioIndex = request;
    request.catch(() => { if (audioIndex === request) audioIndex = null; });
  }
  return audioIndex;
}

function idForSpeech(term) {
  if (!voiceIds.has(term)) voiceIds.set(term, pronunciationId(term));
  return voiceIds.get(term);
}

async function clipUrl(word) {
  const term = spokenForm(word);
  if (!term) return null;
  const [id, index] = await Promise.all([idForSpeech(term), loadAudioIndex()]);
  return index[id] ? `./audio/${id.slice(0, 2)}/${id}.mp3?v=${index[id]}` : null;
}

function getAudioBytes(url) {
  if (!audioCache.has(url)) {
    const request = fetch(url).then(response => {
      if (!response.ok) throw Error("Unavailable clip");
      return response.arrayBuffer();
    });
    audioCache.set(url, request);
    request.catch(() => audioCache.delete(url));
    if (audioCache.size > 80) audioCache.delete(audioCache.keys().next().value);
  }
  return audioCache.get(url);
}

// Stay a few questions ahead, even for a very large test. Never load the entire catalog.
function preloadPrompts(state, start) {
  for (const item of state.test.words.slice(start, start + 4)) {
    clipUrl(item.word).then(url => {
      if (url && state === testSound) return getAudioBytes(url);
    }).catch(() => {}); // Retry on demand if a prefetch fails.
  }
}

function wakeAudio() {
  const AudioEngine = window.AudioContext || window.webkitAudioContext;
  if (!voiceContext || voiceContext.state === "closed") voiceContext = new AudioEngine();
  return voiceContext.state === "running" ? Promise.resolve() : voiceContext.resume();
}

function startTestSound(screenId, test, preference = "auto") {
  if (!window.spokenForm || !(window.AudioContext || window.webkitAudioContext) || !window.crypto?.subtle) return;
  const mobile = navigator.maxTouchPoints > 0 || /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  const session = navigator.audioSession;
  const previousType = session?.type;
  let mode = mobile ? "off" : "on";
  if (mobile && session) {
    try {
      session.type = "ambient";
      if (session.type === "ambient") mode = "auto";
    } catch { /* Keep the safe mobile default. */ }
  }
  if (preference === "on" || preference === "off") {
    mode = preference;
    if (session) {
      try { session.type = mode === "on" ? "playback" : previousType; } catch {}
    }
  }
  const controls = document.createElement("div");
  controls.className = "test-sound";
  controls.setAttribute("role", "group");
  controls.setAttribute("aria-label", "미국식 발음");
  controls.innerHTML = `<span></span>
    <button type="button" data-mode="on" aria-label="발음 켜기">ON</button>
    <button type="button" data-mode="off" aria-label="발음 끄기">OFF</button>`;
  const bar = document.querySelector(`#${screenId} .topbar`);
  bar.insertBefore(controls, bar.lastElementChild);
  const state = testSound = { controls, mode, previousType, test, word: "", source: null, playId: 0 };
  updateTestSoundControls();
  controls.onpointerdown = event => event.preventDefault();
  controls.onclick = event => {
    const next = event.target.dataset.mode;
    if (!next || state !== testSound || next === state.mode) return;
    stopTestSpeech();
    state.mode = next;
    if (session) {
      try { session.type = next === "on" ? "playback" : previousType; } catch {}
    }
    updateTestSoundControls();
    if (next === "on") {
      enableAudio(state);
      speakTestWord();
    }
  };
  if (mode !== "off") enableAudio(state);
  preloadPrompts(state, 0);
}

function enableAudio(state) {
  // iOS needs resume() in the same user gesture as Start / ON.
  try { wakeAudio().catch(() => audioBlocked(state)); }
  catch { audioBlocked(state); }
}

function audioBlocked(state) {
  if (state !== testSound || state.mode === "off") return;
  stopTestSpeech();
  state.mode = "off";
  updateTestSoundControls();
  showToast("발음 ON을 눌러 소리를 켜 주세요.");
}

function updateTestSoundControls() {
  const { controls, mode } = testSound;
  controls.querySelector("span").textContent = mode === "auto" ? "발음 자동" : "발음";
  controls.querySelectorAll("button").forEach(button => {
    button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
  });
}

function stopTestSpeech() {
  if (!testSound) return;
  ++testSound.playId;
  if (testSound.source) {
    testSound.source.stop();
    testSound.source = null;
  }
}

function clearTestWord({ finishStarted = false } = {}) {
  if (!testSound) return;
  // Let an already playing phrase finish after the 2 s reveal. Do not start a
  // delayed clip once the word is hidden. Next word, OFF and exit still cancel.
  if (finishStarted) ++testSound.playId;
  else stopTestSpeech();
  testSound.word = "";
}

function endTestSound() {
  if (!testSound) return;
  clearTestWord();
  testSound.controls.remove();
  if (testSound.previousType) {
    try { navigator.audioSession.type = testSound.previousType; } catch {}
  }
  testSound = null;
}

function presentTestWord(word) {
  if (!testSound) return;
  clearTestWord();
  testSound.word = word;
  speakTestWord();
  preloadPrompts(testSound, testSound.test.current + 1);
}

async function speakTestWord() {
  const state = testSound;
  if (!state.word || state.mode === "off" || document.hidden) return;
  const id = ++state.playId;
  const obsolete = () => state !== testSound || id !== state.playId || document.hidden;
  try {
    const url = await clipUrl(state.word);
    if (!url) throw Error("Not generated");
    const bytes = await getAudioBytes(url);
    if (obsolete()) return;
    // decodeAudioData transfers its argument. Preserve the cached bytes for retests.
    const buffer = await voiceContext.decodeAudioData(bytes.slice(0));
    if (obsolete()) return;
    if (voiceContext.state !== "running") return audioBlocked(state);
    const source = voiceContext.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = 1;
    source.connect(voiceContext.destination);
    source.onended = () => { if (state.source === source) state.source = null; };
    state.source = source;
    source.start();
  } catch {
    if (obsolete() || state.warned) return;
    state.warned = true;
    showToast("발음이 준비되지 않은 단어는 소리 없이 진행해요.");
  }
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) stopTestSpeech();
});
