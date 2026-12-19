(() => {
  const root = document.getElementById("st-app");
  const esc = s => String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

  const SAMPLE_MIDDLE = "Every weekend, the students in our club visit the community garden near the river. Planting fresh vegetables together makes everyone feel proud and happy.";
  const SAMPLE_HIGH = "In modern classrooms, students who actively question complex arguments develop sharper analytical habits. Encouraging learners to explain difficult concepts in their own words makes it easier for them to retain key ideas.";

  let port = null;
  let dataset = null;
  let store = { progress: {}, free: { text: "", sentences: [], annotations: {}, saved: [] } };

  const state = {
    mode: "middle",        // "middle" | "high" | "free"
    view: "list",          // "list" | "study" | "overview"
    passageId: null,
    sentIdx: 0,
    stage: 1,              // 1 (본문장) | 2 (준동사)
    verbalIdx: 0,
    sel: null,             // null | { anchor, start, end, pendingRole }
    passageOpen: false,
    hideAdv: false,
    showModel: false,
    freeStage: 1,
    freeSentIdx: 0,
    freeTextDraft: "",
    freeOverview: false
  };

  function persist() {
    port?.postMessage({ type: "save", store });
  }

  function getTrack() {
    return dataset.tracks.find(t => t.id === state.mode) || dataset.tracks[0];
  }

  function getPassage() {
    const tr = getTrack();
    return tr.passages.find(p => p.id === state.passageId) || tr.passages[0];
  }

  function getSentence() {
    const p = getPassage();
    return p.sentences[state.sentIdx] || p.sentences[0];
  }

  function getSentRec(sid) {
    if (!store.progress) store.progress = {};
    if (!store.progress[sid]) {
      store.progress[sid] = {
        s1Spans: [],
        s1Checked: false,
        s2Spans: {},
        s2Pattern: {},
        s2Checked: {}
      };
    }
    return store.progress[sid];
  }

  function switchMode(mode) {
    state.mode = mode;
    state.sel = null;
    state.showModel = false;
    state.passageOpen = false;
    if (mode === "free") {
      state.view = "free";
      state.freeStage = 1;
      if (!state.freeTextDraft && store.free?.text) state.freeTextDraft = store.free.text;
    } else {
      state.view = "list";
      state.stage = 1;
    }
    render();
    window.scrollTo(0, 0);
  }

  function openPassage(pid, sentIdx = 0) {
    state.passageId = pid;
    state.sentIdx = sentIdx;
    state.view = "study";
    state.stage = 1;
    state.verbalIdx = 0;
    state.sel = null;
    state.passageOpen = false;
    state.showModel = false;
    render();
    window.scrollTo(0, 0);
  }

  function setStage(stageNo, verbalIdx = 0) {
    state.stage = stageNo;
    state.verbalIdx = verbalIdx;
    state.sel = null;
    state.showModel = false;
    render();
  }

  function renderHeader() {
    return `
      <header class="st-header">
        <div class="st-header-inner">
          <div class="st-top-row">
            <div class="st-brand">
              <button type="button" class="st-back" data-act="leave">‹ FIT 홈</button>
              <h1 class="st-title">구조 학습</h1>
            </div>
            <div class="st-seg" role="group" aria-label="모드 선택">
              <button type="button" data-act="mode" data-mode="middle" aria-pressed="${state.mode === "middle"}">중등</button>
              <button type="button" data-act="mode" data-mode="high" aria-pressed="${state.mode === "high"}">고등</button>
              <button type="button" class="is-free" data-act="mode" data-mode="free" aria-pressed="${state.mode === "free"}">직접 붙여넣기</button>
            </div>
          </div>
        </div>
      </header>
    `;
  }

  function renderList() {
    const tr = getTrack();
    return `
      <section class="passage-grid">
        ${tr.passages.map(p => {
          const prog = StructureCore.passageProgress(p, store.progress);
          return `
            <button type="button" class="passage-card ${prog.completed ? "done" : ""}" data-act="open-passage" data-id="${esc(p.id)}">
              <div class="passage-card-top">
                <span class="st-pill">지문 0${p.num}</span>
                <span style="font-size:12px;font-weight:800;color:${prog.completed ? "var(--ok)" : "var(--muted)"}">
                  ${prog.completed ? "✓ 완료" : `${prog.s1Done}/${prog.totalSentences}`}
                  ${prog.s2Total ? ` · 준동사 ${prog.s2Done}/${prog.s2Total}` : ""}
                </span>
              </div>
              <h3>${esc(p.title)}</h3>
              <div class="p-focus">${esc(p.focus)}</div>
              <div class="passage-preview font-en">${esc(p.sentences[0].text)}</div>
            </button>
          `;
        }).join("")}
      </section>
    `;
  }

  function renderRolePopup(stageNo, tokens, spans) {
    if (!state.sel) return "";
    const { start, end, pendingRole } = state.sel;
    const selectedText = tokens.slice(start, end + 1).join(" ");

    // Step 2 of popup: choose phrase/clause form for 2+ word non-verb selection
    if (pendingRole) {
      const info = StructureCore.ROLE_MAP[pendingRole] || { short: pendingRole, label: pendingRole };
      const forms = StructureCore.formOptionsFor(pendingRole);
      return `
        <div class="role-popup" role="dialog" aria-label="구·절 선택">
          <div class="role-popup-head">
            <div class="role-popup-sel">
              <button type="button" class="btn sm subtle" data-act="back-role">‹ 역할</button>
              <span class="sel-pill font-en">${esc(selectedText)}</span>
              <span class="st-pill">${esc(info.short)} ${esc(info.label)}</span>
            </div>
            <button type="button" class="btn sm subtle" data-act="cancel-sel">닫기</button>
          </div>
          <div class="palette-row">
            <span class="palette-label">구 · 절 선택</span>
            ${forms.map(f => `
              <button type="button" class="form-btn" data-act="apply-form" data-form="${esc(f)}">${esc(f)}</button>
            `).join("")}
          </div>
        </div>
      `;
    }

    // Step 1 of popup: choose clause role
    const roles = stageNo === 1 ? StructureCore.STAGE1_ROLES : StructureCore.STAGE2_ROLES;
    const core = roles.filter(r => r.group === "core");
    const mod = roles.filter(r => r.group === "mod");
    const covering = (spans || [])
      .map((sp, i) => ({ sp, i }))
      .filter(({ sp }) => start >= sp.start && end <= sp.end);

    return `
      <div class="role-popup" role="dialog" aria-label="구성요소 선택">
        <div class="role-popup-head">
          <div class="role-popup-sel">
            <span class="sel-pill font-en">${esc(selectedText)}</span>
            <small>다른 단어 탭으로 범위 확장</small>
          </div>
          <button type="button" class="btn sm subtle" data-act="cancel-sel">닫기</button>
        </div>

        ${covering.length ? `
          <div class="existing-bar">
            <span>기존 표시: ${covering.map(({ sp }) => `<b>${esc(StructureCore.formatSpanLabel(sp))}</b>`).join(", ")}</span>
            <div class="action-group">
              ${covering.map(({ sp, i }) => `
                ${(sp.start !== start || sp.end !== end)
                  ? `<button type="button" class="btn sm subtle" data-act="select-existing" data-idx="${i}">전체 선택</button>`
                  : ""}
                <button type="button" class="btn sm danger" data-act="remove-span" data-idx="${i}">${esc(StructureCore.formatSpanLabel(sp))} 삭제</button>
              `).join("")}
            </div>
          </div>
        ` : ""}

        <div class="palette-wrap">
          <div class="palette-row">
            ${core.map(r => `
              <button type="button" class="role-btn" data-act="choose-role" data-role="${esc(r.id)}" data-family="${esc(r.family)}">
                <span class="r-code font-en">${esc(r.short)}</span><span>${esc(r.label)}</span>
              </button>
            `).join("")}
          </div>
          <div class="palette-row">
            ${mod.map(r => `
              <button type="button" class="role-btn" data-act="choose-role" data-role="${esc(r.id)}" data-family="${esc(r.family)}">
                <span class="r-code font-en">${esc(r.short)}</span><span>${esc(r.label)}</span>
              </button>
            `).join("")}
          </div>
        </div>
      </div>
    `;
  }

  function renderTokens(tokens, spans, interactive) {
    const decs = StructureCore.tokenDecorations(tokens, spans);
    if (!interactive) {
      return `<div class="model-tokens font-en">
        ${decs.map(d => {
          const cls = [
            "model-tok",
            d.coreRole ? "has-core" : "",
            d.coreStart ? "core-start" : "",
            d.coreEnd ? "core-end" : "",
            d.inAdv ? "in-adv" : "",
            d.inAdj ? "in-adj" : ""
          ].filter(Boolean).join(" ");
          const tag = d.coreStart
            ? `<span class="tok-tag">${esc(d.coreLabel)}</span>`
            : (d.advLabel
                ? `<span class="tok-tag mod-adv">${esc(d.advLabel)}</span>`
                : (d.adjLabel ? `<span class="tok-tag mod-adj">${esc(d.adjLabel)}</span>` : ""));
          return `<span class="${cls}" ${d.coreFamily ? `data-family="${esc(d.coreFamily)}"` : ""}>
            ${tag}
            ${d.advStart ? '<span class="br-adv">(</span>' : ""}
            ${d.adjStart ? '<span class="br-adj">[</span>' : ""}
            <span>${esc(d.word)}</span>
            ${d.adjEnd ? '<span class="br-adj">]</span>' : ""}
            ${d.advEnd ? '<span class="br-adv">)</span>' : ""}
          </span>`;
        }).join("")}
      </div>`;
    }

    const sel = state.sel;
    return `<div class="token-canvas font-en ${state.hideAdv ? "hide-adv" : ""}">
      ${decs.map(d => {
        const inSel = !!sel && d.idx >= sel.start && d.idx <= sel.end;
        const cls = [
          "tok-btn",
          d.coreRole ? "has-core" : "",
          d.coreStart ? "core-start" : "",
          d.coreEnd ? "core-end" : "",
          d.inAdv ? "in-adv" : "",
          d.advStart ? "adv-start" : "",
          d.advEnd ? "adv-end" : "",
          d.inAdj ? "in-adj" : "",
          d.adjStart ? "adj-start" : "",
          d.adjEnd ? "adj-end" : "",
          inSel ? "is-selected" : "",
          inSel && d.idx === sel.start ? "sel-start" : "",
          inSel && d.idx === sel.end ? "sel-end" : ""
        ].filter(Boolean).join(" ");
        const tag = d.coreStart
          ? `<span class="tok-tag">${esc(d.coreLabel)}</span>`
          : (d.advLabel
              ? `<span class="tok-tag mod-adv">${esc(d.advLabel)}</span>`
              : (d.adjLabel ? `<span class="tok-tag mod-adj">${esc(d.adjLabel)}</span>` : ""));
        return `<button type="button" class="${cls}" ${d.coreFamily ? `data-family="${esc(d.coreFamily)}"` : ""} data-act="tap-tok" data-idx="${d.idx}">
          ${tag}
          ${d.advStart ? '<span class="br-adv">(</span>' : ""}
          ${d.adjStart ? '<span class="br-adj">[</span>' : ""}
          <span>${esc(d.word)}</span>
          ${d.adjEnd ? '<span class="br-adj">]</span>' : ""}
          ${d.advEnd ? '<span class="br-adv">)</span>' : ""}
        </button>`;
      }).join("")}
    </div>`;
  }

  function renderMarkedChips(tokens, spans) {
    if (!spans.length) return "";
    return `
      <div class="marked-list">
        ${spans.map((sp, i) => `
          <button type="button" class="span-chip" data-act="remove-span" data-idx="${i}" title="눌러서 삭제">
            <b>${esc(StructureCore.formatSpanLabel(sp))}</b>
            <span class="font-en">${esc(StructureCore.spanText(tokens, sp))}</span>
            <span aria-hidden="true">×</span>
          </button>
        `).join("")}
      </div>
    `;
  }

  function renderStudy() {
    const passage = getPassage();
    const sent = getSentence();
    const rec = getSentRec(sent.id);
    const hasStage2 = (sent.stage2 || []).length > 0;
    if (state.stage === 2 && !hasStage2) state.stage = 1;

    const verbal = hasStage2 ? (sent.stage2[state.verbalIdx] || sent.stage2[0]) : null;
    const activeTokens = state.stage === 1
      ? sent.tokens
      : sent.tokens.slice(verbal.start, verbal.end + 1);
    const activeSpans = state.stage === 1
      ? rec.s1Spans
      : (rec.s2Spans[verbal.id] || []);
    const isChecked = state.stage === 1
      ? rec.s1Checked
      : !!rec.s2Checked[verbal.id];
    const expectedSpans = state.stage === 1 ? sent.stage1 : verbal.spans;
    const grade = (isChecked || state.showModel) ? StructureCore.gradeSpans(expectedSpans, activeSpans) : null;
    const pickedPattern = verbal ? (rec.s2Pattern[verbal.id] || "") : "";

    return `
      <section class="st-card" style="padding:12px 16px">
        <div class="p-bar">
          <div class="p-bar-left">
            <button type="button" class="btn sm subtle" data-act="back-list">‹ 목록</button>
            <strong style="font-size:15px">지문 0${passage.num} · ${esc(passage.title)}</strong>
            <div class="p-sent-pills">
              ${passage.sentences.map((s, idx) => {
                const r = getSentRec(s.id);
                return `<button type="button" class="p-num-pill ${idx === state.sentIdx ? "active" : ""} ${r.s1Checked ? "done" : ""}" data-act="select-sent" data-idx="${idx}">
                  ${r.s1Checked ? "✓" : idx + 1}
                </button>`;
              }).join("")}
            </div>
          </div>
          <div class="action-group">
            <button type="button" class="btn sm subtle" data-act="toggle-passage">${state.passageOpen ? "지문 접기 ▴" : "지문 보기 ▾"}</button>
            <button type="button" class="btn sm indigo" data-act="open-overview">전체 분석</button>
          </div>
        </div>
        ${state.passageOpen ? `
          <div class="p-context-list">
            ${passage.sentences.map((s, idx) => {
              const r = getSentRec(s.id);
              return `<button type="button" class="p-sent-btn ${idx === state.sentIdx ? "active" : ""} ${r.s1Checked ? "done" : ""}" data-act="select-sent" data-idx="${idx}">
                <span class="p-sent-num">${r.s1Checked ? "✓" : idx + 1}</span>
                <span class="font-en">${esc(s.text)}</span>
              </button>`;
            }).join("")}
          </div>
        ` : ""}
      </section>

      <section class="st-card">
        <div class="stage-bar">
          <div class="stage-tabs" role="tablist">
            <button type="button" class="stage-tab" role="tab" data-act="set-stage" data-stage="1" aria-selected="${state.stage === 1}">
              1단계 · 본문장
            </button>
            <button type="button" class="stage-tab" role="tab" data-act="set-stage" data-stage="2" aria-selected="${state.stage === 2}" ${!hasStage2 ? "disabled" : ""}>
              2단계 · 준동사 ${hasStage2 ? `(${sent.stage2.length})` : ""}
            </button>
          </div>
          <button type="button" class="toggle-pill" data-act="toggle-adv" aria-pressed="${state.hideAdv}">
            ${state.hideAdv ? "✓ 부사 접힘" : "부사 ( ) 접기"}
          </button>
        </div>

        ${state.stage === 2 && verbal ? `
          <div class="verbal-picker">
            ${sent.stage2.map((v, idx) => `
              <button type="button" class="verbal-btn font-en" data-act="pick-verbal" data-idx="${idx}" aria-selected="${idx === state.verbalIdx}">
                ${rec.s2Checked[v.id] ? "✓ " : ""}${esc(v.phrase)}
              </button>
            `).join("")}
          </div>
          <div class="pattern-row">
            <span class="palette-label"><b style="color:var(--ink)">${esc(verbal.kind)}</b></span>
            ${["1형식", "2형식", "3형식", "4형식", "5형식"].map(pt => `
              <button type="button" class="pattern-btn" data-act="pick-pattern" data-val="${esc(pt)}" aria-pressed="${pickedPattern === pt}">${esc(pt)}</button>
            `).join("")}
          </div>
        ` : ""}

        ${renderTokens(activeTokens, activeSpans, true)}
        ${renderRolePopup(state.stage, activeTokens, activeSpans)}
        ${renderMarkedChips(activeTokens, activeSpans)}

        <div class="action-bar">
          <div class="action-group">
            <button type="button" class="btn sm subtle" data-act="undo-span" ${!activeSpans.length ? "disabled" : ""}>되돌리기</button>
            <button type="button" class="btn sm subtle" data-act="clear-spans" ${!activeSpans.length ? "disabled" : ""}>초기화</button>
            <button type="button" class="btn sm subtle" data-act="toggle-model">
              ${state.showModel ? "정답 숨기기" : "정답 보기"}
            </button>
          </div>
          <div class="action-group">
            <button type="button" class="btn primary" data-act="check-spans">채점하기</button>
            ${state.sentIdx < passage.sentences.length - 1
              ? `<button type="button" class="btn ok" data-act="next-sent">다음 문장 ›</button>`
              : `<button type="button" class="btn ok" data-act="open-overview">전체 분석 ›</button>`}
          </div>
        </div>

        ${grade ? `
          <div class="result-box ${grade.exact ? "ok" : "partial"}" role="status">
            <div class="result-head">
              <span>${grade.exact
                ? "✓ 정확합니다!"
                : (isChecked ? `${grade.score} / ${grade.total} 일치 (${grade.accuracy}%)` : "모범 분석")}</span>
              ${state.stage === 2 && verbal ? `
                <span class="st-pill" style="background:#fff">
                  ${esc(verbal.pattern)}${pickedPattern ? (verbal.pattern.startsWith(pickedPattern) ? " ✓" : ` (선택: ${esc(pickedPattern)})`) : ""}
                </span>
              ` : ""}
            </div>

            <div class="model-box">
              <h4>모범 구조</h4>
              ${renderTokens(activeTokens, expectedSpans, false)}
              ${isChecked && (grade.formMismatch.length || grade.missed.length) ? `
                <div class="diff-list">
                  ${grade.formMismatch.map(({ expected, gotForm }) => `
                    <span class="diff-tag warn">구·절 확인 · ${esc(StructureCore.formatSpanLabel(expected))} (내 선택: ${esc(gotForm)})</span>
                  `).join("")}
                  ${grade.missed.map(m => `
                    <span class="diff-tag miss">${esc(StructureCore.formatSpanLabel(m))}: "${esc(m.text)}"</span>
                  `).join("")}
                </div>
              ` : ""}
            </div>

            ${state.stage === 1 && hasStage2 ? `
              <div class="zoom-row">
                ${sent.stage2.map((v, idx) => `
                  <button type="button" class="zoom-btn" data-act="zoom-verbal" data-idx="${idx}">
                    🔍 2단계 준동사 확대: <span class="font-en">${esc(v.phrase)}</span> →
                  </button>
                `).join("")}
              </div>
            ` : ""}

            ${state.stage === 1 ? `
              <div class="chunks-ko">${sent.chunksKo.map(c => `<span>${esc(c)}</span>`).join("")}</div>
              <p class="explain-note">${esc(sent.ko)}<br>${esc(sent.note)}</p>
            ` : `
              <p class="explain-note">${esc(verbal.note)}</p>
            `}
          </div>
        ` : ""}
      </section>
    `;
  }

  function renderOverview() {
    const passage = getPassage();
    return `
      <section class="st-card">
        <div class="p-bar">
          <div class="p-bar-left">
            <button type="button" class="btn sm subtle" data-act="back-study">‹ 분석으로</button>
            <strong style="font-size:16px">지문 0${passage.num} · ${esc(passage.title)}</strong>
          </div>
          <button type="button" class="btn sm subtle" data-act="back-list">목록</button>
        </div>

        <div style="display:flex;flex-direction:column;gap:14px;margin-top:14px">
          ${passage.sentences.map((s, idx) => `
            <div class="model-box">
              <h4>문장 ${idx + 1}</h4>
              ${renderTokens(s.tokens, s.stage1, false)}
              <div class="chunks-ko" style="margin-top:10px">${s.chunksKo.map(c => `<span>${esc(c)}</span>`).join("")}</div>
              <p class="explain-note" style="margin-top:8px">${esc(s.ko)}</p>
              ${s.stage2.length ? `
                <div style="margin-top:10px;padding-top:10px;border-top:1px dashed var(--line-strong);display:flex;flex-direction:column;gap:8px">
                  ${s.stage2.map(v => `
                    <div>
                      <span class="st-pill" style="background:var(--indigo-bg);color:var(--indigo);margin-bottom:6px">${esc(v.kind)} · ${esc(v.pattern)}</span>
                      ${renderTokens(s.tokens.slice(v.start, v.end + 1), v.spans, false)}
                    </div>
                  `).join("")}
                </div>
              ` : ""}
            </div>
          `).join("")}
        </div>
      </section>
    `;
  }

  function ensureFreeStore() {
    if (!store.free) store.free = { text: "", sentences: [], annotations: {}, saved: [] };
    if (!store.free.annotations) store.free.annotations = {};
    if (!store.free.saved) store.free.saved = [];
    return store.free;
  }

  function freeAnnFor(idx) {
    const f = ensureFreeStore();
    if (!f.annotations[idx]) f.annotations[idx] = { s1: [], s2: [] };
    return f.annotations[idx];
  }

  function renderFree() {
    const f = ensureFreeStore();
    const sents = f.sentences || [];
    const hasSents = sents.length > 0;
    const activeSent = hasSents ? (sents[state.freeSentIdx] || sents[0]) : "";
    const tokens = StructureCore.tokenize(activeSent);
    const ann = hasSents ? freeAnnFor(state.freeSentIdx) : { s1: [], s2: [] };
    const activeSpans = state.freeStage === 1 ? ann.s1 : ann.s2;

    return `
      <section class="st-card">
        <div class="p-bar" style="margin-bottom:10px">
          <h2 style="font-size:17px;font-weight:900">직접 지문 분석</h2>
          <div class="action-group">
            <button type="button" class="btn sm subtle" data-act="free-sample-m">중등 예시</button>
            <button type="button" class="btn sm subtle" data-act="free-sample-h">고등 예시</button>
          </div>
        </div>
        <textarea id="free-input" class="free-textarea font-en" placeholder="영어 지문 붙여넣기...">${esc(state.freeTextDraft)}</textarea>
        <div class="action-bar">
          <button type="button" class="btn sm subtle" data-act="free-clear-input">비우기</button>
          <div class="action-group">
            ${hasSents ? `<button type="button" class="btn sm subtle" data-act="free-save-slot">저장</button>` : ""}
            <button type="button" class="btn indigo" data-act="free-apply">분석 시작 →</button>
          </div>
        </div>
      </section>

      ${hasSents ? `
        <section class="st-card">
          <div class="p-bar" style="margin-bottom:12px">
            <div class="p-sent-pills">
              ${sents.map((_, idx) => {
                const a = freeAnnFor(idx);
                const count = a.s1.length + a.s2.length;
                return `<button type="button" class="p-num-pill ${idx === state.freeSentIdx ? "active" : ""} ${count ? "done" : ""}" data-act="free-select-sent" data-idx="${idx}">${idx + 1}</button>`;
              }).join("")}
            </div>
            <button type="button" class="btn sm ${state.freeOverview ? "primary" : "subtle"}" data-act="free-toggle-overview">
              ${state.freeOverview ? "편집으로" : "전체 보기"}
            </button>
          </div>

          ${state.freeOverview ? `
            <div style="display:flex;flex-direction:column;gap:12px">
              ${sents.map((s, i) => {
                const a = freeAnnFor(i);
                const tks = StructureCore.tokenize(s);
                return `<div class="model-box">
                  <h4>문장 ${i + 1}</h4>
                  ${renderTokens(tks, a.s1, false)}
                  ${a.s2.length ? `<h4 style="margin-top:10px">2단계 준동사</h4>${renderTokens(tks, a.s2, false)}` : ""}
                </div>`;
              }).join("")}
            </div>
          ` : `
            <div class="stage-bar">
              <div class="stage-tabs">
                <button type="button" class="stage-tab" data-act="free-stage" data-stage="1" aria-selected="${state.freeStage === 1}">1단계 · 본문장</button>
                <button type="button" class="stage-tab" data-act="free-stage" data-stage="2" aria-selected="${state.freeStage === 2}">2단계 · 준동사</button>
              </div>
              <button type="button" class="toggle-pill" data-act="toggle-adv" aria-pressed="${state.hideAdv}">
                ${state.hideAdv ? "✓ 부사 접힘" : "부사 ( ) 접기"}
              </button>
            </div>

            ${renderTokens(tokens, activeSpans, true)}
            ${renderRolePopup(state.freeStage, tokens, activeSpans)}
            ${renderMarkedChips(tokens, activeSpans)}

            <div class="action-bar">
              <div class="action-group">
                <button type="button" class="btn sm subtle" data-act="undo-span" ${!activeSpans.length ? "disabled" : ""}>되돌리기</button>
                <button type="button" class="btn sm subtle" data-act="clear-spans" ${!activeSpans.length ? "disabled" : ""}>초기화</button>
              </div>
            </div>
          `}
        </section>
      ` : ""}

      ${f.saved.length ? `
        <section class="st-card">
          <h3 style="font-size:15px;font-weight:800">저장한 지문 (${f.saved.length})</h3>
          <div class="saved-list">
            ${f.saved.map((item, idx) => `
              <div class="saved-item">
                <div style="min-width:0;flex:1">
                  <div class="font-en" style="font-size:13.5px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(item.title)}</div>
                  <small style="color:var(--muted);font-size:12px">${item.sentences.length}문장 · ${esc(item.savedAt)}</small>
                </div>
                <div class="action-group">
                  <button type="button" class="btn sm" data-act="free-load-slot" data-idx="${idx}">열기</button>
                  <button type="button" class="btn sm danger" data-act="free-delete-slot" data-idx="${idx}">삭제</button>
                </div>
              </div>
            `).join("")}
          </div>
        </section>
      ` : ""}
    `;
  }

  function render() {
    if (!dataset) return;
    let body = "";
    if (state.mode === "free") body = renderFree();
    else if (state.view === "list") body = renderList();
    else if (state.view === "study") body = renderStudy();
    else if (state.view === "overview") body = renderOverview();
    root.innerHTML = `${renderHeader()}<main class="st-main">${body}</main>`;
  }

  function currentSpansList() {
    if (state.mode === "free") {
      const ann = freeAnnFor(state.freeSentIdx);
      return state.freeStage === 1 ? ann.s1 : ann.s2;
    }
    const sent = getSentence();
    const rec = getSentRec(sent.id);
    if (state.stage === 1) return rec.s1Spans;
    const v = sent.stage2[state.verbalIdx] || sent.stage2[0];
    return v ? (rec.s2Spans[v.id] || []) : [];
  }

  function mutateCurrentSpans(updater) {
    if (state.mode === "free") {
      const ann = freeAnnFor(state.freeSentIdx);
      if (state.freeStage === 1) ann.s1 = updater(ann.s1);
      else ann.s2 = updater(ann.s2);
      persist();
      return;
    }
    const sent = getSentence();
    const rec = getSentRec(sent.id);
    if (state.stage === 1) {
      rec.s1Spans = updater(rec.s1Spans);
      rec.s1Checked = false;
    } else {
      const v = sent.stage2[state.verbalIdx] || sent.stage2[0];
      if (!v) return;
      rec.s2Spans[v.id] = updater(rec.s2Spans[v.id] || []);
      rec.s2Checked[v.id] = false;
    }
    persist();
  }

  root.addEventListener("input", e => {
    if (e.target.id === "free-input") state.freeTextDraft = e.target.value;
  });

  root.addEventListener("click", e => {
    const btn = e.target.closest("[data-act]");
    if (!btn || btn.disabled) return;
    const act = btn.dataset.act;

    switch (act) {
      case "leave":
        port?.postMessage({ type: "leave" });
        return;
      case "mode":
        return switchMode(btn.dataset.mode);
      case "open-passage":
        return openPassage(btn.dataset.id, 0);
      case "back-list":
        state.view = "list";
        state.sel = null;
        return render();
      case "back-study":
        state.view = "study";
        return render();
      case "open-overview":
        state.view = "overview";
        state.sel = null;
        render();
        window.scrollTo(0, 0);
        return;
      case "toggle-passage":
        state.passageOpen = !state.passageOpen;
        return render();
      case "select-sent":
        state.sentIdx = Number(btn.dataset.idx);
        state.stage = 1;
        state.verbalIdx = 0;
        state.sel = null;
        state.showModel = false;
        return render();
      case "next-sent":
        state.sentIdx = Math.min(getPassage().sentences.length - 1, state.sentIdx + 1);
        state.stage = 1;
        state.verbalIdx = 0;
        state.sel = null;
        state.showModel = false;
        return render();
      case "set-stage":
        return setStage(Number(btn.dataset.stage), 0);
      case "zoom-verbal":
        return setStage(2, Number(btn.dataset.idx));
      case "pick-verbal":
        state.verbalIdx = Number(btn.dataset.idx);
        state.sel = null;
        state.showModel = false;
        return render();
      case "pick-pattern": {
        const sent = getSentence();
        const v = sent.stage2[state.verbalIdx] || sent.stage2[0];
        if (!v) return;
        const rec = getSentRec(sent.id);
        rec.s2Pattern[v.id] = btn.dataset.val;
        persist();
        return render();
      }
      case "toggle-adv":
        state.hideAdv = !state.hideAdv;
        return render();
      case "cancel-sel":
        state.sel = null;
        return render();
      case "back-role":
        if (state.sel) {
          state.sel.pendingRole = null;
          render();
        }
        return;
      case "select-existing": {
        const sp = currentSpansList()[Number(btn.dataset.idx)];
        if (!sp) return;
        state.sel = { anchor: sp.start, start: sp.start, end: sp.end, pendingRole: null };
        return render();
      }
      case "tap-tok": {
        const idx = Number(btn.dataset.idx);
        if (!state.sel) {
          state.sel = { anchor: idx, start: idx, end: idx, pendingRole: null };
          return render();
        }
        if (state.sel.start === idx && state.sel.end === idx) {
          state.sel = null;
          return render();
        }
        const anchor = state.sel.anchor;
        state.sel = {
          anchor,
          start: Math.min(anchor, idx),
          end: Math.max(anchor, idx),
          pendingRole: null
        };
        return render();
      }
      case "choose-role": {
        if (!state.sel) return;
        const { start, end } = state.sel;
        const role = btn.dataset.role;
        if (StructureCore.needsForm(role, start, end)) {
          state.sel = { ...state.sel, pendingRole: role };
          return render();
        }
        state.sel = null;
        mutateCurrentSpans(list => StructureCore.addSpan(list, role, start, end, ""));
        return render();
      }
      case "apply-form": {
        if (!state.sel?.pendingRole) return;
        const { start, end, pendingRole } = state.sel;
        const form = btn.dataset.form;
        state.sel = null;
        mutateCurrentSpans(list => StructureCore.addSpan(list, pendingRole, start, end, form));
        return render();
      }
      case "remove-span": {
        const i = Number(btn.dataset.idx);
        state.sel = null;
        mutateCurrentSpans(list => list.filter((_, idx) => idx !== i));
        return render();
      }
      case "undo-span":
        state.sel = null;
        mutateCurrentSpans(list => list.slice(0, -1));
        return render();
      case "clear-spans":
        state.sel = null;
        mutateCurrentSpans(() => []);
        return render();
      case "toggle-model":
        state.showModel = !state.showModel;
        return render();
      case "check-spans": {
        const sent = getSentence();
        const rec = getSentRec(sent.id);
        if (state.stage === 1) rec.s1Checked = true;
        else {
          const v = sent.stage2[state.verbalIdx] || sent.stage2[0];
          if (v) rec.s2Checked[v.id] = true;
        }
        state.sel = null;
        persist();
        return render();
      }
      case "free-sample-m":
        state.freeTextDraft = SAMPLE_MIDDLE;
        return render();
      case "free-sample-h":
        state.freeTextDraft = SAMPLE_HIGH;
        return render();
      case "free-clear-input":
        state.freeTextDraft = "";
        return render();
      case "free-apply": {
        const sents = StructureCore.splitSentences(state.freeTextDraft);
        if (!sents.length) return;
        const f = ensureFreeStore();
        f.text = state.freeTextDraft.trim();
        f.sentences = sents;
        f.annotations = {};
        state.freeSentIdx = 0;
        state.freeStage = 1;
        state.sel = null;
        state.freeOverview = false;
        persist();
        return render();
      }
      case "free-select-sent":
        state.freeSentIdx = Number(btn.dataset.idx);
        state.sel = null;
        return render();
      case "free-stage":
        state.freeStage = Number(btn.dataset.stage);
        state.sel = null;
        return render();
      case "free-toggle-overview":
        state.freeOverview = !state.freeOverview;
        state.sel = null;
        return render();
      case "free-save-slot": {
        const f = ensureFreeStore();
        if (!f.sentences.length) return;
        const now = new Date();
        const stamp = `${now.getMonth() + 1}/${now.getDate()} ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
        f.saved.unshift({
          title: f.sentences[0].slice(0, 60),
          text: f.text,
          sentences: f.sentences.slice(),
          annotations: JSON.parse(JSON.stringify(f.annotations)),
          savedAt: stamp
        });
        f.saved = f.saved.slice(0, 12);
        persist();
        return render();
      }
      case "free-load-slot": {
        const f = ensureFreeStore();
        const item = f.saved[Number(btn.dataset.idx)];
        if (!item) return;
        f.text = item.text;
        f.sentences = item.sentences.slice();
        f.annotations = JSON.parse(JSON.stringify(item.annotations || {}));
        state.freeTextDraft = item.text;
        state.freeSentIdx = 0;
        state.freeOverview = false;
        state.sel = null;
        persist();
        return render();
      }
      case "free-delete-slot": {
        const f = ensureFreeStore();
        f.saved.splice(Number(btn.dataset.idx), 1);
        persist();
        return render();
      }
    }
  });

  window.addEventListener("message", function start(e) {
    if (e.source !== parent || e.data?.type !== "fit-structure" || !e.ports[0]) return;
    window.removeEventListener("message", start);
    port = e.ports[0];
    dataset = e.data.dataset;
    store = e.data.store && typeof e.data.store === "object"
      ? e.data.store
      : { progress: {}, free: { text: "", sentences: [], annotations: {}, saved: [] } };
    if (!store.progress) store.progress = {};
    if (!store.free) store.free = { text: "", sentences: [], annotations: {}, saved: [] };
    state.freeTextDraft = store.free.text || "";
    render();
  });
})();
