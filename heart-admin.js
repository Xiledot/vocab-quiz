// GitHub authenticates manual runs. No GitHub access tokens are stored in the app.
const heartWorkflow = "https://github.com/Xiledot/vocab-quiz/actions/workflows/heart.yml";
let adminVoiceView = 0;
let adminVoicePlayer;

function stopVoicePreview() {
  if (adminVoicePlayer) {
    adminVoicePlayer.pause();
    adminVoicePlayer = null;
  }
}

async function renderAdminAudio() {
  const view = ++adminVoiceView;
  const root = document.getElementById("admin-audio");
  root.innerHTML = '<div class="spinner"></div>';
  let index;
  try {
    index = await loadAudioIndex(true);
  } catch {
    root.innerHTML = '<div class="admin-toolbar">발음 목록을 불러오지 못했어요. <button class="btn btn-ghost" onclick="renderAdminAudio()">다시 시도</button></div>';
    return;
  }
  const unique = new Map();
  for (const ws of STATE.wordsets) {
    for (const item of ws.words || []) {
      const word = String(item.word || "").trim();
      const term = spokenForm(word);
      const key = term || "#" + word;
      if (!unique.has(key)) unique.set(key, {word, term, book: ws.name,books:new Set()});
      unique.get(key).books.add(ws.id);
    }
  }
  const rows = [...unique.values()];
  for (let i = 0; i < rows.length; i += 256) {
    if (view !== adminVoiceView) return;
    await Promise.all(rows.slice(i,i+256).map(async row => {
      if (row.term) row.id = await idForSpeech(row.term);
      row.status = !row.id ? "check" : index[row.id] ? "ready" : "pending";
    }));
  }
  if (view !== adminVoiceView) return;
  const pending = rows.filter(r => r.status === "pending").length;
  const check = rows.filter(r => r.status === "check").length;
  const ready = rows.length - pending - check;
  const labels = {all:"전체",ready:"생성 완료",pending:"생성 대기",check:"표기 확인"};
  const counts = {all:rows.length,ready,pending,check};
  root.innerHTML = `
    <div class="admin-page-head">
      <div>
        <div class="admin-page-title">발음 관리</div>
        <div class="admin-page-desc">Heart　미국식 영어　1배속　같은 발음은 한 번만 집계해요.</div>
      </div>
      <button class="btn btn-ghost" id="audio-refresh">새로고침</button>
    </div>
    <div class="admin-stat-grid">
      ${Object.entries(labels).map(([key,label]) => `
        <button class="admin-stat-card audio-stat" data-status="${key}">
          <span class="admin-stat-value">${counts[key].toLocaleString("ko-KR")}</span>
          <span class="admin-stat-label">${label}</span>
        </button>`).join("")}
    </div>
    <details class="admin-toolbar"><summary>발음 생성 설정</summary>
      <div class="admin-toolbar-row">
        <strong>신규 단어 자동 생성</strong>
        <a class="btn btn-ghost" target="_blank" rel="noopener noreferrer" href="${heartWorkflow}">GitHub에서 실행 ↗</a>
      </div>
      <p class="admin-page-desc">4시간마다 새 단어를 확인해요. 먼저 생성하려면 GitHub에서 Run workflow를 누르고 발음 ID를 비워 두세요.</p>
      <p class="admin-page-desc">한 단어를 다시 만들려면 해당 행의 ID를 복사해 Run workflow의 발음 ID에 붙여 넣으세요. GitHub 쓰기 권한이 필요해요.</p>
    </details>
    <div class="admin-toolbar">
      <select id="audio-book" class="form-input" aria-label="교재 선택"><option value="">전체 교재</option>${STATE.wordsets.map(w=>`<option value="${escapeHtml(w.id)}">${escapeHtml(w.name)}</option>`).join("")}</select>
      <input class="admin-search-field" type="search" id="audio-query" aria-label="단어 검색" placeholder="단어 또는 표현 검색">
      <p class="admin-page-desc" id="audio-count" aria-live="polite"></p>
      <div id="audio-rows"></div>
      <div class="audio-pages">
        <button class="btn btn-ghost" id="audio-prev">이전</button>
        <span id="audio-page"></span>
        <button class="btn btn-ghost" id="audio-next">다음</button>
      </div>
    </div>`;
  const find = id => root.querySelector("#audio-"+id);
  let filter = pending ? "pending" : "all";
  let page = 0;
  const size = 24;
  const list = find("rows");
  function draw() {
    stopVoicePreview();
    const query = find("query").value.trim().toLowerCase();
    const matching = rows.filter(r => (!find("book").value||r.books.has(find("book").value)) && (filter === "all" || filter === r.status) &&
      (!query || r.word.toLowerCase().includes(query) || r.term.includes(query)));
    root.querySelectorAll(".audio-stat").forEach(button => {
      button.setAttribute("aria-pressed",String(button.dataset.status === filter));
    });
    const pages = Math.max(1,Math.ceil(matching.length/size));
    find("count").textContent = labels[filter] + "　" + matching.length.toLocaleString("ko-KR") + "개";
    find("page").textContent = (page+1) + " / " + pages;
    find("prev").disabled = !page;
    find("next").disabled = page+1 >= pages;
    const visible = matching.slice(page*size,(page+1)*size);
    list.innerHTML = visible.map((r,i) => `
      <div class="audio-row">
        <div>
          <strong>${escapeHtml(r.word)}</strong>
          <div class="admin-page-desc">${escapeHtml(r.book || "")}${r.term && r.term !== r.word.toLowerCase() ? "　발음 " + escapeHtml(r.term) : ""}</div>
        </div>
        <div class="admin-toolbar-row">
          ${r.status === "ready" ? `
            <button class="btn btn-ghost" data-play="${i}">▶ 미리듣기</button>
            <button class="btn btn-ghost" data-copy="${i}">재생성 ID 복사</button>` :
            r.status === "pending" ? "생성 대기" : "영어 표기를 확인해 주세요"}
        </div>
      </div>`).join("") || '<div class="empty">해당하는 단어가 없어요.</div>';
    list.onclick = async event => {
      const button = event.target.closest("button");
      if (!button) return;
      if (button.dataset.copy) {
        const id = visible[button.dataset.copy].id;
        try {
          await navigator.clipboard.writeText(id);
          showToast("발음 ID를 복사했어요. GitHub 실행 화면에 붙여 넣으세요.");
        } catch { window.prompt("이 발음 ID를 복사하세요.", id); }
        return;
      }
      stopVoicePreview();
      const id = visible[button.dataset.play].id;
      const audio = new Audio(`./audio/${id.slice(0,2)}/${id}.mp3?v=${index[id]}`);
      adminVoicePlayer = audio;
      try { await audio.play(); }
      catch { if (adminVoicePlayer === audio) showToast("발음 파일을 재생할 수 없어요."); }
    };
  }
  find("query").oninput = () => { page = 0; draw(); };
  find("prev").onclick = () => { page--; draw(); find("query").scrollIntoView({block:"center"}); };
  find("next").onclick = () => { page++; draw(); find("query").scrollIntoView({block:"center"}); };
  find("book").onchange=()=>{page=0;draw();};
  find("refresh").onclick = async () => {
    stopVoicePreview();
    await loadWordsets(true);
    if (view === adminVoiceView) renderAdminAudio();
  };
  root.querySelectorAll(".audio-stat").forEach(button => {
    button.onclick = () => { filter = button.dataset.status; page = 0; draw(); };
  });
  draw();
}
