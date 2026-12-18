(() => {
  const root = document.getElementById("gr-app");
  const CIRCLED = ["", "①", "②", "③", "④", "⑤"];

  const esc = s => String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

  let port = null;
  let unit = null;
  let progress = { tracks: {} };

  const state = {
    trackId: "middle",
    highSub: "high-school",
    view: "home", // "home" | "concept" | "step" | "summary"
    stepNo: 1,
    qIndex: 0,
    retryOnly: false,
    retryQueue: [],
    showRoles: true,
    showHint: false,
    draft: null
  };

  function getTrack() {
    return unit.tracks.find(t => t.id === state.trackId) || unit.tracks[0];
  }

  function getTrackProgress(trackId = state.trackId) {
    if (!progress.tracks) progress.tracks = {};
    if (!progress.tracks[trackId]) progress.tracks[trackId] = { conceptDone: false, results: {} };
    return progress.tracks[trackId];
  }

  function persist() {
    port?.postMessage({ type: "save", progress });
  }

  function getStepData(no = state.stepNo) {
    return getTrack().steps.find(s => s.step === no);
  }

  function activeItems() {
    const step = getStepData();
    if (!step) return [];
    if (state.retryOnly) {
      const set = new Set(state.retryQueue);
      return step.items.filter(it => set.has(it.id));
    }
    return step.items;
  }

  function currentItem() {
    const list = activeItems();
    return list[state.qIndex] || list[0] || null;
  }

  function initDraftFor(item) {
    state.showHint = false;
    if (!item) { state.draft = null; return; }
    if (item.type === "roles") {
      state.draft = { o: null, oc: null, slot: "o" };
    } else if (item.type === "order") {
      state.draft = {
        pool: GrammarCore.shuffleTokens(item.tokens, item.id),
        picked: []
      };
    } else {
      state.draft = { value: "" };
    }
  }

  function selectTrack(trackId) {
    const target = unit.tracks.find(t => t.id === trackId);
    if (!target) return;
    state.trackId = target.id;
    if (target.group === "high") state.highSub = target.id;
    state.retryOnly = false;
    state.retryQueue = [];
    if (state.view === "step" || state.view === "summary") {
      openStep(state.stepNo);
    } else {
      render();
    }
  }

  function openHome() {
    state.view = "home";
    state.retryOnly = false;
    state.retryQueue = [];
    render();
    window.scrollTo(0, 0);
  }

  function openConcept() {
    state.view = "concept";
    state.retryOnly = false;
    render();
    window.scrollTo(0, 0);
  }

  function openStep(stepNo, opts = {}) {
    state.stepNo = stepNo;
    state.view = "step";
    state.retryOnly = !!opts.retryOnly;
    state.retryQueue = opts.retryIds ? opts.retryIds.slice() : [];
    const list = activeItems();
    const tp = getTrackProgress();
    if (typeof opts.qIndex === "number") {
      state.qIndex = Math.max(0, Math.min(list.length - 1, opts.qIndex));
    } else if (state.retryOnly) {
      state.qIndex = 0;
    } else {
      const firstOpen = list.findIndex(it => !tp.results[it.id]);
      state.qIndex = firstOpen >= 0 ? firstOpen : 0;
    }
    initDraftFor(currentItem());
    render();
    window.scrollTo(0, 0);
  }

  function openSummary() {
    state.view = "summary";
    state.retryOnly = false;
    render();
    window.scrollTo(0, 0);
  }

  function recordSubmission(item, submission) {
    const res = GrammarCore.gradeItem(item, submission);
    const tp = getTrackProgress();
    tp.results[item.id] = {
      ok: res.ok,
      submission,
      expected: res.expected,
      correction: res.correction || ""
    };
    persist();
    render();
  }

  function resetStep(stepNo, onlyIds = null) {
    const step = getStepData(stepNo);
    const tp = getTrackProgress();
    const targets = onlyIds ? new Set(onlyIds) : new Set(step.items.map(i => i.id));
    for (const id of targets) delete tp.results[id];
    persist();
  }

  function resetTrack() {
    const tr = getTrack();
    if (!confirm(`'${tr.label}' 난이도의 진행 기록을 초기화할까요?`)) return;
    progress.tracks[state.trackId] = { conceptDone: false, results: {} };
    persist();
    openHome();
  }

  function renderHeader() {
    const track = getTrack();
    const tp = getTrackProgress();
    const stats = GrammarCore.trackStats(track, tp);
    const isHigh = track.group === "high";

    return `
      <header class="gr-header">
        <div class="gr-header-inner">
          <div class="gr-top-row">
            <div class="gr-brand">
              <button class="gr-back" type="button" data-act="leave">‹ FIT 홈</button>
              <div class="gr-title-wrap">
                <h1 class="gr-title">어법 학습</h1>
                <span class="gr-beta-tag">UNIT 01 · 5형식</span>
              </div>
            </div>
            <div class="gr-track-controls" role="group" aria-label="난이도 선택">
              <div class="gr-seg">
                <button type="button" data-act="group-middle" aria-pressed="${!isHigh}">중등</button>
                <button type="button" data-act="group-high" aria-pressed="${isHigh}">고등</button>
              </div>
              ${isHigh ? `
                <div class="gr-seg sub" role="group" aria-label="고등 트랙 선택">
                  <button type="button" data-act="track" data-id="high-school" aria-pressed="${track.id === "high-school"}">내신</button>
                  <button type="button" data-act="track" data-id="high-csat" aria-pressed="${track.id === "high-csat"}">수능</button>
                </div>
              ` : ""}
            </div>
          </div>
          <nav class="gr-step-nav" aria-label="학습 단계">
            <button type="button" class="gr-step-tab" data-act="home" aria-current="${state.view === "home" ? "page" : "false"}">홈</button>
            <button type="button" class="gr-step-tab" data-act="concept" aria-current="${state.view === "concept" ? "page" : "false"}">
              개념${stats.conceptDone ? '<span class="tab-dot">✓</span>' : ""}
            </button>
            ${track.steps.map((st, idx) => {
              const s = stats.perStep[idx];
              const active = (state.view === "step" || state.view === "summary") && state.stepNo === st.step;
              return `<button type="button" class="gr-step-tab" data-act="step" data-step="${st.step}" aria-current="${active ? "page" : "false"}">
                STEP ${st.step} ${esc(st.short)}${s.completed ? '<span class="tab-dot">✓</span>' : ""}
              </button>`;
            }).join("")}
          </nav>
        </div>
      </header>
    `;
  }

  function renderHome() {
    const track = getTrack();
    const tp = getTrackProgress();
    const stats = GrammarCore.trackStats(track, tp);
    const acc = stats.totalAnswered ? Math.round((stats.totalCorrect / stats.totalAnswered) * 100) : 0;

    let nextAction = { act: "concept", label: "개념 학습부터 시작하기" };
    if (stats.conceptDone) {
      const openStepObj = stats.perStep.find(s => !s.completed);
      if (openStepObj) {
        nextAction = { act: "step", step: openStepObj.step, label: `STEP ${openStepObj.step} 이어서 학습하기` };
      } else {
        nextAction = { act: "step", step: 1, label: "STEP 1 복습하기" };
      }
    }

    return `
      <section class="gr-card gr-hero">
        <div class="gr-hero-top">
          <span class="gr-pill">UNIT 0${unit.number} · ${esc(track.badge)}</span>
          <span class="gr-pill">스텝당 10문항 · 총 ${stats.totalQuestions}문항</span>
        </div>
        <h2>${esc(unit.title)}</h2>
        <div class="gr-hero-formula font-en">${esc(unit.formula)}</div>
        <p>${esc(track.desc)}</p>
        <div class="gr-kpi-row">
          <div class="gr-kpi"><small>완료한 스텝</small><strong>${stats.completedSteps} / ${stats.totalSteps}</strong></div>
          <div class="gr-kpi"><small>풀이 현황</small><strong>${stats.totalAnswered} / ${stats.totalQuestions}</strong></div>
          <div class="gr-kpi"><small>정답률</small><strong>${stats.totalAnswered ? acc + "%" : "—"}</strong></div>
        </div>
        <div class="gr-hero-actions">
          <button type="button" class="btn hero-cta" data-act="${nextAction.act}" ${nextAction.step ? `data-step="${nextAction.step}"` : ""}>${nextAction.label} →</button>
          ${stats.totalAnswered || stats.conceptDone ? `<button type="button" class="btn hero-ghost" data-act="reset-track">이 난이도 초기화</button>` : ""}
        </div>
      </section>

      <section>
        <div class="gr-section-head">
          <h3>${esc(track.badge)} 학습 로드맵</h3>
          <small>개념을 익힌 뒤 STEP 1~5 순서로 연습해 보세요</small>
        </div>
        <div class="gr-roadmap">
          <button type="button" class="gr-step-card is-concept ${stats.conceptDone ? "is-done" : ""}" data-act="concept">
            <div>
              <div class="gr-step-top" style="margin-bottom:6px">
                <span class="gr-step-badge">CONCEPT · 핵심 개념</span>
                <span class="gr-step-status ${stats.conceptDone ? "done" : ""}">${stats.conceptDone ? "✓ 학습 완료" : "시작 전"}</span>
              </div>
              <h4>5형식 핵심 공식 &amp; ${esc(track.badge)} 필수 패턴</h4>
              <p>${esc(track.concept.formulaRule)}</p>
            </div>
            <span class="btn primary" style="flex:none;pointer-events:none">개념 보기 →</span>
          </button>

          ${track.steps.map((st, idx) => {
            const s = stats.perStep[idx];
            const pct = s.total ? Math.round((s.answered / s.total) * 100) : 0;
            return `
              <button type="button" class="gr-step-card ${s.completed ? "is-done" : ""}" data-act="step" data-step="${st.step}">
                <div class="gr-step-top">
                  <span class="gr-step-badge">STEP ${st.step}</span>
                  <span class="gr-step-status ${s.completed ? "done" : ""}">
                    ${s.completed ? `✓ ${s.correct}/${s.total} 정답` : `${s.answered}/${s.total} 풀이`}
                  </span>
                </div>
                <h4>${esc(st.title)}</h4>
                <p>${esc(st.desc)}</p>
                <div class="gr-mini-bar"><span style="width:${pct}%"></span></div>
              </button>
            `;
          }).join("")}
        </div>
      </section>

      <div class="gr-upcoming">
        <strong>다음 어법 단원 예정</strong>
        <span>UNIT 02 수동태 · UNIT 03 분사와 분사구문 · UNIT 04 관계사 (순차 오픈 예정)</span>
      </div>
    `;
  }

  function renderConcept() {
    const track = getTrack();
    const tp = getTrackProgress();
    const c = track.concept;

    return `
      <section class="gr-card">
        <div class="concept-toolbar">
          <div>
            <span class="gr-pill" style="background:var(--pine-bg);color:var(--pine)">CONCEPT · ${esc(track.badge)}</span>
            <h2 style="margin-top:8px;font-size:21px;font-weight:900">5형식 핵심 개념 (${esc(unit.formula)})</h2>
          </div>
          <button type="button" class="toggle-chip" data-act="toggle-roles" aria-pressed="${state.showRoles}">
            ${state.showRoles ? "✓ 성분 색칠 켜짐 (S·V·O·OC)" : "성분 색칠 켜기"}
          </button>
        </div>
        <p style="margin-top:10px;font-size:14.5px;color:var(--ink-soft)">${esc(c.intro)}</p>
        <div class="concept-banner">
          <strong>핵심 판단 공식</strong>
          <p>${esc(c.formulaRule)}</p>
        </div>
      </section>

      ${c.cards.map(card => `
        <article class="gr-card concept-card ${state.showRoles ? "show-roles" : ""}">
          <div class="concept-card-head">
            <span class="gr-pill">${esc(card.tag)}</span>
            <h3>${esc(card.title)}</h3>
          </div>
          <div class="verb-list">
            ${card.verbs.map(v => `<span class="verb-pill font-en">${esc(v)}</span>`).join("")}
          </div>
          <p style="font-size:14.5px;color:var(--ink-soft)">${esc(card.summary)}</p>
          <div class="concept-tip">💡 ${esc(card.tip)}</div>
          ${card.examples.map(e => `
            <div class="ex-box">
              <div class="ex-sentence font-en">
                ${e.parts.map(p => `<span class="role-token" data-role="${esc(p.role)}"><span class="role-tag">${esc(p.role)}</span>${esc(p.text)}</span>`).join(" ")}
              </div>
              <div class="ex-ko">${esc(e.ko)}</div>
              <div class="ex-note">${esc(e.note)}</div>
            </div>
          `).join("")}
        </article>
      `).join("")}

      <section class="gr-card">
        <h3 style="font-size:16px;font-weight:800">문제 풀기 전 체크리스트</h3>
        <ul class="checklist">
          ${c.checklist.map(line => `<li><span>${esc(line)}</span></li>`).join("")}
        </ul>
        <div class="q-footer" style="margin-top:18px">
          <button type="button" class="btn subtle" data-act="home">‹ 로드맵</button>
          <button type="button" class="btn pine" data-act="finish-concept">
            ${tp.conceptDone ? "STEP 1 풀러 가기 →" : "개념 학습 완료 & STEP 1 시작 →"}
          </button>
        </div>
      </section>
    `;
  }

  function renderBlankSentence(sentence, filledText, statusClass) {
    const parts = sentence.split("___");
    const blank = `<span class="q-blank ${filledText ? "" : "empty"} ${statusClass || ""}">${esc(filledText || "______")}</span>`;
    return `${esc(parts[0])}${blank}${esc(parts.slice(1).join("___"))}`;
  }

  function renderQuestionBody(item, rec) {
    const d = state.draft || {};
    if (item.type === "roles") {
      const oIdx = rec ? rec.submission?.o : d.o;
      const ocIdx = rec ? rec.submission?.oc : d.oc;
      const expectedO = item.chunks.findIndex(c => c.role === "O");
      const expectedOC = item.chunks.findIndex(c => c.role === "OC");
      return `
        <p class="q-prompt">문장에서 <strong>목적어(O)</strong>와 <strong>목적격 보어(OC)</strong>에 해당하는 덩어리를 각각 눌러 고르세요.</p>
        <div class="role-slots">
          <button type="button" class="role-slot slot-o ${!rec && d.slot === "o" ? "active" : ""} ${oIdx !== null && oIdx !== undefined ? "filled" : ""}" data-act="slot" data-slot="o" ${rec ? "disabled" : ""}>
            <small>1. 목적어 (O)</small>
            <strong class="font-en">${oIdx !== null && oIdx !== undefined ? esc(item.chunks[oIdx].text) : "덩어리를 선택하세요"}</strong>
          </button>
          <button type="button" class="role-slot slot-oc ${!rec && d.slot === "oc" ? "active" : ""} ${ocIdx !== null && ocIdx !== undefined ? "filled" : ""}" data-act="slot" data-slot="oc" ${rec ? "disabled" : ""}>
            <small>2. 목적격 보어 (OC)</small>
            <strong class="font-en">${ocIdx !== null && ocIdx !== undefined ? esc(item.chunks[ocIdx].text) : "덩어리를 선택하세요"}</strong>
          </button>
        </div>
        <div class="chunk-pool">
          ${item.chunks.map((c, idx) => {
            const isO = oIdx === idx;
            const isOC = ocIdx === idx;
            let cls = "";
            let badge = "";
            if (rec) {
              if (idx === expectedO) { cls = "pick-o"; badge = "O"; }
              else if (idx === expectedOC) { cls = "pick-oc"; badge = "OC"; }
              else { badge = c.role; }
            } else {
              if (isO) { cls = "pick-o"; badge = "O"; }
              else if (isOC) { cls = "pick-oc"; badge = "OC"; }
            }
            return `<button type="button" class="chunk-btn font-en ${cls}" data-act="pick-chunk" data-idx="${idx}" ${rec ? "disabled" : ""}>
              ${badge ? `<span class="chunk-badge">${esc(badge)}</span>` : ""}${esc(c.text)}
            </button>`;
          }).join("")}
        </div>
        <div class="q-ko">${esc(item.ko)}</div>
        ${!rec ? `
          <div class="q-footer">
            <button type="button" class="btn subtle" data-act="clear-roles">선택 초기화</button>
            <button type="button" class="btn primary" data-act="submit-roles" ${oIdx === null || ocIdx === null ? "disabled" : ""}>채점하기</button>
          </div>
        ` : ""}
      `;
    }

    if (item.type === "choice" || item.type === "voice") {
      const chosen = rec ? rec.submission : "";
      const blankStatus = rec ? (rec.ok ? "ok" : "bad") : "";
      return `
        <p class="q-prompt">${item.type === "voice" ? "목적어(O)와의 능동·수동 관계를 따져 알맞은 보어를 고르세요." : "5형식 동사에 알맞은 목적격 보어(OC)를 고르세요."}</p>
        ${item.type === "voice" ? `
          <div class="voice-focus">
            <span>목적어(O): <strong class="font-en">${esc(item.objectFocus)}</strong></span>
            ${state.showHint || rec ? `<span>${esc(item.relationHint)}</span>` : `<button type="button" class="voice-hint-btn" data-act="show-hint">생각 힌트 보기</button>`}
          </div>
        ` : ""}
        <div class="q-sentence-box font-en">${renderBlankSentence(item.sentence, chosen, blankStatus)}</div>
        <div class="q-ko">${esc(item.ko)}</div>
        <div class="options-grid">
          ${item.options.map((opt, idx) => {
            let cls = "";
            if (rec) {
              if (opt === item.answer) cls = "right";
              else if (opt === chosen) cls = "wrong";
            }
            return `<button type="button" class="opt-btn font-en ${cls}" data-act="choose" data-val="${esc(opt)}" ${rec ? "disabled" : ""}>
              <span class="opt-idx">${idx + 1}</span><span>${esc(opt)}</span>
            </button>`;
          }).join("")}
        </div>
      `;
    }

    if (item.type === "error") {
      const chosen = rec ? Number(rec.submission) : 0;
      return `
        <p class="q-prompt">${esc(item.prompt)}</p>
        <div class="q-sentence-box font-en">
          ${item.segments.map(seg => {
            if (!seg.mark) return esc(seg.text);
            let cls = "";
            if (rec) {
              if (seg.mark === item.wrongMark) cls = "right";
              else if (seg.mark === chosen) cls = "wrong";
            }
            return `<button type="button" class="err-seg-btn ${cls}" data-act="pick-error" data-mark="${seg.mark}" ${rec ? "disabled" : ""}>
              <span class="mark-no">${CIRCLED[seg.mark]}</span><span>${esc(seg.text)}</span>
            </button>`;
          }).join("")}
        </div>
        <div class="q-ko">${esc(item.ko)}</div>
      `;
    }

    if (item.type === "transform") {
      const val = rec ? String(rec.submission ?? "") : String(d.value ?? "");
      const blankStatus = rec ? (rec.ok ? "ok" : "bad") : "";
      return `
        <p class="q-prompt">${esc(item.prompt)}</p>
        <div class="q-sentence-box font-en">${renderBlankSentence(item.sentence, val, blankStatus)}</div>
        <div class="q-ko">${esc(item.ko)}</div>
        <div class="word-bank">
          <span class="word-bank-label">제시어</span>
          <span class="bank-chip font-en">${esc(item.cue)}</span>
          <span style="font-size:12px;color:var(--muted)">문맥과 어법에 맞게 어형을 변형해 입력하세요</span>
        </div>
        ${!rec ? `
          <div class="input-row">
            <input class="gr-input font-en" id="gr-text-input" type="text" autocomplete="off" autocapitalize="none" spellcheck="false"
              placeholder="정답 입력 (예: to try, closed ...)" value="${esc(val)}" />
            <button type="button" class="btn primary" data-act="submit-text">채점하기</button>
          </div>
        ` : ""}
      `;
    }

    if (item.type === "order") {
      const pool = d.pool || GrammarCore.shuffleTokens(item.tokens, item.id);
      const picked = rec
        ? (Array.isArray(rec.submission) ? rec.submission.map((text, i) => ({ text, origIdx: i })) : [])
        : (d.picked || []);
      const usedSet = new Set(picked.map(p => p.origIdx));
      return `
        <p class="q-prompt">${esc(item.prompt)}</p>
        <div class="q-sentence-box" style="font-size:16px">${esc(item.ko)}</div>
        <div class="order-tray ${picked.length ? "has-items" : ""}">
          ${picked.length
            ? picked.map((p, i) => `<button type="button" class="tok-chip placed font-en" data-act="unpick-token" data-pos="${i}" ${rec ? "disabled" : ""}>${esc(p.text)}</button>`).join("")
            : '<span class="order-placeholder">아래 단어 카드를 순서대로 눌러 문장을 완성하세요</span>'}
        </div>
        ${!rec ? `
          <div class="chunk-pool">
            ${pool.map(p => `<button type="button" class="tok-chip font-en ${usedSet.has(p.origIdx) ? "used" : ""}" data-act="pick-token" data-orig="${p.origIdx}" ${usedSet.has(p.origIdx) ? "disabled" : ""}>${esc(p.text)}</button>`).join("")}
          </div>
          <div class="q-footer">
            <button type="button" class="btn subtle" data-act="clear-order">다시 배열</button>
            <button type="button" class="btn primary" data-act="submit-order" ${picked.length !== item.tokens.length ? "disabled" : ""}>채점하기</button>
          </div>
        ` : ""}
      `;
    }

    if (item.type === "write") {
      const val = rec ? String(rec.submission ?? "") : String(d.value ?? "");
      return `
        <p class="q-prompt">${esc(item.prompt)}</p>
        <div class="q-sentence-box" style="font-size:16px">${esc(item.ko)}</div>
        <div class="word-bank">
          <span class="word-bank-label">제시 단어 (어형 변화 가능)</span>
          ${item.wordBank.map(w => `<span class="bank-chip font-en">${esc(w)}</span>`).join("")}
        </div>
        <div class="write-frame font-en">
          ${item.prefix ? `<span>${esc(item.prefix)}</span>` : ""}
          ${rec
            ? `<span class="q-blank ${rec.ok ? "ok" : "bad"}">${esc(val || "미입력")}</span>`
            : `<input class="gr-input font-en" id="gr-text-input" type="text" autocomplete="off" autocapitalize="none" spellcheck="false"
                placeholder="5형식 표현을 입력하세요" value="${esc(val)}" />`}
          ${item.suffix ? `<span>${esc(item.suffix)}</span>` : ""}
          ${!rec ? `<button type="button" class="btn primary" data-act="submit-text" style="margin-left:auto">채점하기</button>` : ""}
        </div>
      `;
    }

    return "";
  }

  function renderFeedback(item, rec) {
    if (!rec) return "";
    let answerLine = "";
    if (item.type === "roles") {
      const oText = item.chunks.find(c => c.role === "O")?.text || "";
      const ocText = item.chunks.find(c => c.role === "OC")?.text || "";
      answerLine = `정답: O = ${oText} / OC = ${ocText}`;
    } else if (item.type === "error") {
      answerLine = `정답: ${CIRCLED[item.wrongMark]} (${item.correction})`;
    } else if (item.type === "transform" || item.type === "write") {
      answerLine = `정답: ${item.answers.join(" / ")}`;
    } else if (item.type === "order") {
      answerLine = `모범 문장: ${item.tokens.join(" ")}`;
    } else {
      answerLine = `정답: ${item.answer}`;
    }
    return `
      <div class="feedback ${rec.ok ? "ok" : "bad"}" role="status">
        <div class="feedback-head">
          <span>${rec.ok ? "✓ 정답입니다!" : "✕ 아쉽지만 오답이에요"}</span>
          <span>${esc(item.tag)}</span>
        </div>
        <div class="feedback-answer font-en">${esc(answerLine)}</div>
        <p class="feedback-explain">${esc(item.explain)}</p>
      </div>
    `;
  }

  function renderStep() {
    const track = getTrack();
    const step = getStepData();
    const list = activeItems();
    const item = currentItem();
    const tp = getTrackProgress();
    const stats = GrammarCore.stepStats(step, tp.results);
    const rec = item ? tp.results[item.id] : null;
    const isLast = state.qIndex >= list.length - 1;

    return `
      <section class="gr-card q-strip-card">
        <div class="q-strip-head">
          <div class="q-strip-title">
            <span class="gr-step-badge">STEP ${step.step}</span>
            <h2>${esc(step.title)}</h2>
            ${state.retryOnly ? '<span class="gr-pill" style="background:var(--bad-bg);color:var(--bad)">오답 재도전</span>' : ""}
          </div>
          <span class="gr-step-status ${stats.completed ? "done" : ""}">${stats.correct} / ${stats.total} 정답</span>
        </div>
        <div class="q-dots" role="navigation" aria-label="문항 이동">
          ${list.map((q, idx) => {
            const r = tp.results[q.id];
            const cls = r ? (r.ok ? "ok" : "bad") : "";
            return `<button type="button" class="q-dot ${cls}" data-act="jump-q" data-idx="${idx}" aria-current="${idx === state.qIndex ? "true" : "false"}">${idx + 1}</button>`;
          }).join("")}
        </div>
      </section>

      ${item ? `
        <section class="gr-card q-card">
          <div class="q-meta">
            <span class="q-num">${esc(track.badge)} · Q${state.qIndex + 1} / ${list.length}</span>
            <span class="q-tag">${esc(item.tag)}</span>
          </div>
          ${renderQuestionBody(item, rec)}
          ${renderFeedback(item, rec)}
          <div class="q-footer">
            <button type="button" class="btn subtle" data-act="prev-q" ${state.qIndex === 0 ? "disabled" : ""}>‹ 이전</button>
            <div class="q-footer-right">
              ${rec ? `<button type="button" class="btn subtle" data-act="redo-one">이 문항 다시 풀기</button>` : ""}
              ${isLast
                ? `<button type="button" class="btn pine" data-act="summary">${stats.completed ? "STEP 결과 보기 →" : "현황 요약 보기 →"}</button>`
                : `<button type="button" class="btn ${rec ? "primary" : "subtle"}" data-act="next-q">다음 문항 ›</button>`}
            </div>
          </div>
        </section>
      ` : ""}
    `;
  }

  function renderSummary() {
    const track = getTrack();
    const step = getStepData();
    const tp = getTrackProgress();
    const stats = GrammarCore.stepStats(step, tp.results);
    const pct = stats.total ? Math.round((stats.correct / stats.total) * 100) : 0;
    const nextStep = step.step < track.steps.length ? step.step + 1 : null;

    return `
      <section class="gr-card">
        <span class="gr-step-badge">${esc(track.badge)} · STEP ${step.step} 결과</span>
        <h2 style="margin-top:8px;font-size:21px;font-weight:900">${esc(step.title)}</h2>
        <div class="summary-score">
          <b>${stats.correct} / ${stats.total}</b>
          <span>정답률 ${pct}%</span>
        </div>
        <div class="gr-mini-bar" style="height:8px"><span style="width:${pct}%"></span></div>
        <div class="q-footer" style="margin-top:16px">
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            ${stats.wrongIds.length ? `<button type="button" class="btn danger" data-act="retry-wrong">오답 ${stats.wrongIds.length}문항만 다시 풀기</button>` : ""}
            <button type="button" class="btn subtle" data-act="retry-all">STEP ${step.step} 전체 다시 풀기</button>
          </div>
          ${nextStep
            ? `<button type="button" class="btn pine" data-act="step" data-step="${nextStep}">STEP ${nextStep} 시작하기 →</button>`
            : `<button type="button" class="btn pine" data-act="home">단원 홈으로 →</button>`}
        </div>

        <div class="summary-list">
          ${step.items.map((it, idx) => {
            const r = tp.results[it.id];
            const status = !r ? "미풀이" : (r.ok ? "정답" : "오답");
            const cls = !r ? "" : (r.ok ? "ok" : "bad");
            const preview = it.sentence || it.ko;
            return `<button type="button" class="summary-row ${cls}" data-act="inspect-q" data-idx="${idx}">
              <span class="s-badge">Q${idx + 1} · ${status}</span>
              <span class="summary-row-text">${esc(preview)}<small>${esc(it.tag)}</small></span>
              <span style="color:var(--muted);font-weight:800">›</span>
            </button>`;
          }).join("")}
        </div>
      </section>
    `;
  }

  function render() {
    if (!unit) return;
    let body = "";
    if (state.view === "home") body = renderHome();
    else if (state.view === "concept") body = renderConcept();
    else if (state.view === "step") body = renderStep();
    else if (state.view === "summary") body = renderSummary();
    root.innerHTML = `${renderHeader()}<main class="gr-main">${body}</main>`;
    root.querySelector('.gr-step-tab[aria-current="page"]')?.scrollIntoView?.({ block: "nearest", inline: "center" });
  }

  root.addEventListener("click", e => {
    const btn = e.target.closest("[data-act]");
    if (!btn || btn.disabled) return;
    const act = btn.dataset.act;
    const item = currentItem();

    switch (act) {
      case "leave":
        port?.postMessage({ type: "leave" });
        return;
      case "group-middle":
        return selectTrack("middle");
      case "group-high":
        return selectTrack(state.highSub || "high-school");
      case "track":
        return selectTrack(btn.dataset.id);
      case "home":
        return openHome();
      case "concept":
        return openConcept();
      case "step":
        return openStep(Number(btn.dataset.step));
      case "toggle-roles":
        state.showRoles = !state.showRoles;
        return render();
      case "finish-concept":
        getTrackProgress().conceptDone = true;
        persist();
        return openStep(1);
      case "reset-track":
        return resetTrack();
      case "jump-q":
        state.qIndex = Number(btn.dataset.idx);
        initDraftFor(currentItem());
        return render();
      case "prev-q":
        if (state.qIndex > 0) {
          state.qIndex--;
          initDraftFor(currentItem());
          render();
        }
        return;
      case "next-q":
        if (state.qIndex < activeItems().length - 1) {
          state.qIndex++;
          initDraftFor(currentItem());
          render();
        }
        return;
      case "summary":
        return openSummary();
      case "inspect-q":
        return openStep(state.stepNo, { qIndex: Number(btn.dataset.idx) });
      case "retry-wrong": {
        const wrongIds = GrammarCore.stepStats(getStepData(), getTrackProgress().results).wrongIds;
        if (!wrongIds.length) return;
        resetStep(state.stepNo, wrongIds);
        return openStep(state.stepNo, { retryOnly: true, retryIds: wrongIds });
      }
      case "retry-all":
        resetStep(state.stepNo);
        return openStep(state.stepNo);
      case "redo-one":
        if (!item) return;
        delete getTrackProgress().results[item.id];
        persist();
        initDraftFor(item);
        return render();
      case "slot":
        if (state.draft) {
          state.draft.slot = btn.dataset.slot;
          render();
        }
        return;
      case "pick-chunk": {
        const idx = Number(btn.dataset.idx);
        if (!state.draft) return;
        if (state.draft.slot === "o") {
          state.draft.o = idx;
          if (state.draft.oc === idx) state.draft.oc = null;
          state.draft.slot = "oc";
        } else {
          state.draft.oc = idx;
          if (state.draft.o === idx) state.draft.o = null;
          if (state.draft.o === null) state.draft.slot = "o";
        }
        return render();
      }
      case "clear-roles":
        state.draft = { o: null, oc: null, slot: "o" };
        return render();
      case "submit-roles":
        if (!item || state.draft?.o === null || state.draft?.oc === null) return;
        return recordSubmission(item, { o: state.draft.o, oc: state.draft.oc });
      case "show-hint":
        state.showHint = true;
        return render();
      case "choose":
        if (!item) return;
        return recordSubmission(item, btn.dataset.val);
      case "pick-error":
        if (!item) return;
        return recordSubmission(item, Number(btn.dataset.mark));
      case "pick-token": {
        const orig = Number(btn.dataset.orig);
        const tok = state.draft?.pool?.find(p => p.origIdx === orig);
        if (!tok) return;
        if (!state.draft.picked.some(p => p.origIdx === orig)) {
          state.draft.picked.push(tok);
          render();
        }
        return;
      }
      case "unpick-token": {
        const pos = Number(btn.dataset.pos);
        if (!state.draft?.picked) return;
        state.draft.picked.splice(pos, 1);
        return render();
      }
      case "clear-order":
        if (state.draft) {
          state.draft.picked = [];
          render();
        }
        return;
      case "submit-order":
        if (!item || !state.draft?.picked?.length) return;
        return recordSubmission(item, state.draft.picked.map(p => p.text));
      case "submit-text": {
        const input = document.getElementById("gr-text-input");
        const val = (input ? input.value : state.draft?.value || "").trim();
        if (!item || !val) return;
        return recordSubmission(item, val);
      }
    }
  });

  root.addEventListener("input", e => {
    if (e.target.id === "gr-text-input" && state.draft) {
      state.draft.value = e.target.value;
    }
  });

  root.addEventListener("keydown", e => {
    if (e.key !== "Enter" || e.target.id !== "gr-text-input") return;
    e.preventDefault();
    const item = currentItem();
    const val = (e.target.value || "").trim();
    if (!item || !val) return;
    recordSubmission(item, val);
  });

  window.addEventListener("message", function start(e) {
    if (e.source !== parent || e.data?.type !== "fit-grammar" || !e.ports[0]) return;
    window.removeEventListener("message", start);
    port = e.ports[0];
    unit = e.data.unit;
    progress = e.data.progress && typeof e.data.progress === "object"
      ? e.data.progress
      : { tracks: {} };
    if (!progress.tracks) progress.tracks = {};
    render();
  });
})();
