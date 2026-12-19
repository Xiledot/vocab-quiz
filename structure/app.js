(() => {
  const root = document.getElementById("st-app");
  const esc = s => String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

  const SAMPLE_1 = "Every weekend, the students in our club visit the community garden near the river. Planting fresh vegetables together makes everyone feel proud and happy.";
  const SAMPLE_2 = "In modern classrooms, students who actively question complex arguments develop sharper analytical habits. Encouraging learners to explain difficult concepts in their own words makes it easier for them to retain key ideas.";

  let port = null;
  let dataset = null;
  let store = { progress: {}, free: { text: "", sentences: [], annotations: {}, saved: [] } };

  const state = {
    mode: "regular",       // "regular" | "naesin" | "free"
    view: "books",         // "books" | "numbers" | "study" | "naesin-cat" | "free"
    bookId: null,
    unitFilter: "ALL",
    listStyle: "grid",     // "grid" | "list"
    jumpDraft: "",
    jumpErr: "",
    sentIdx: 0,
    drawerOpen: false,
    hideAdv: false,

    // Naesin state
    naesinCatId: null,

    // Guided question state
    qIdx: 0,
    sel: null,             // null | { anchor, start, end }
    lastBanner: null,      // null | { ok: boolean, text: string }
    verbalDone: null,      // null | { ok, text, verbal, picked }
    syncStatus: "",

    // Free-paste analyzer state (2-step tap-first popover)
    freeStage: 1,
    freeSentIdx: 0,
    freeSel: null,         // null | { anchor, start, end, pendingRole }
    freeTextDraft: "",
    freeOverview: false
  };

  function persist(immediate = false) {
    port?.postMessage({ type: "save", store, immediate });
  }

  function mergeRemoteProgress(remoteProgress, resets = {}) {
    if (!store.progress) store.progress = {};
    const remote = remoteProgress && typeof remoteProgress === "object" ? remoteProgress : {};
    let changed = false;

    // Apply teacher resets if newer than local record
    for (const [sid, resetAt] of Object.entries(resets || {})) {
      const localRec = store.progress[sid];
      if (localRec && String(resetAt) > String(localRec.updatedAt || "")) {
        delete store.progress[sid];
        changed = true;
      }
    }

    for (const [sid, rRec] of Object.entries(remote)) {
      if (!rRec || typeof rRec !== "object") continue;
      const lRec = store.progress[sid];
      if (!lRec || String(rRec.updatedAt || "") > String(lRec.updatedAt || "")) {
        store.progress[sid] = rRec;
        changed = true;
      }
    }
    return changed;
  }

  function getBooks() {
    return dataset?.regular?.books || [];
  }

  function getBook() {
    const books = getBooks();
    return books.find(b => b.id === state.bookId) || books[0] || null;
  }

  function getSentence() {
    const book = getBook();
    if (!book || !book.sentences.length) return null;
    return book.sentences[state.sentIdx] || book.sentences[0];
  }

  function getNaesinCategories() {
    return dataset?.naesin?.categories || [];
  }

  function getNaesinCategory() {
    const cats = getNaesinCategories();
    return cats.find(c => c.id === state.naesinCatId) || cats[0] || null;
  }

  function getSentRec(sid) {
    if (!store.progress) store.progress = {};
    if (!store.progress[sid]) {
      store.progress[sid] = { step: 0, spans: [], outcomes: [], mistakes: [], completed: false };
    }
    if (!Array.isArray(store.progress[sid].outcomes)) store.progress[sid].outcomes = [];
    if (!Array.isArray(store.progress[sid].mistakes)) store.progress[sid].mistakes = [];
    return store.progress[sid];
  }

  function mergeSpan(list, sp) {
    if (!sp) return list;
    const copy = (list || []).slice();
    const idx = copy.findIndex(x => x.role === sp.role && x.start === sp.start && x.end === sp.end);
    if (idx >= 0) copy[idx] = { ...sp };
    else copy.push({ ...sp });
    copy.sort((a, b) => a.start - b.start || a.end - b.end);
    return copy;
  }

  function switchMode(mode) {
    state.mode = mode;
    state.sel = null;
    state.freeSel = null;
    state.lastBanner = null;
    state.verbalDone = null;
    state.drawerOpen = false;
    state.jumpErr = "";
    if (mode === "free") {
      state.view = "free";
      state.freeStage = 1;
      if (!state.freeTextDraft && store.free?.text) state.freeTextDraft = store.free.text;
    } else if (mode === "naesin") {
      state.view = "books";
      state.naesinCatId = null;
    } else {
      state.view = "books";
    }
    render();
    window.scrollTo(0, 0);
  }

  function openBook(bookId) {
    state.bookId = bookId;
    state.unitFilter = "ALL";
    state.jumpDraft = "";
    state.jumpErr = "";
    state.drawerOpen = false;
    state.view = "numbers";
    render();
    window.scrollTo(0, 0);
  }

  function openSentence(idx) {
    const book = getBook();
    if (!book || !book.sentences.length) return;
    state.view = "study";
    state.drawerOpen = false;
    loadSentence(idx);
    window.scrollTo(0, 0);
  }

  function loadSentence(idx) {
    const book = getBook();
    if (!book || !book.sentences.length) return;
    state.sentIdx = Math.max(0, Math.min(book.sentences.length - 1, idx));
    const sent = getSentence();
    const rec = getSentRec(sent.id);
    const qs = StructureCore.buildQuestions(sent);
    state.qIdx = rec.completed ? qs.length : Math.min(rec.step || 0, qs.length);
    state.sel = null;
    state.lastBanner = null;
    state.verbalDone = null;
    render();
  }

  function jumpToNumber() {
    const book = getBook();
    if (!book) return;
    const raw = String(state.jumpDraft || "").trim().replace(/^0+/, "");
    if (!raw) {
      state.jumpErr = "";
      return render();
    }
    const idx = book.sentences.findIndex(s => String(s.num).replace(/^0+/, "") === raw || String(s.num) === state.jumpDraft.trim());
    if (idx < 0) {
      state.jumpErr = `${state.jumpDraft.trim()}번 문장이 없습니다.`;
      return render();
    }
    state.jumpErr = "";
    state.jumpDraft = "";
    return openSentence(idx);
  }

  function renderHeader() {
    return `
      <header class="st-header">
        <div class="st-header-inner">
          <div class="st-top-row">
            <div class="st-brand">
              <button type="button" class="st-back" data-act="leave">‹ FIT 홈</button>
              <h1 class="st-title">구조 학습</h1>
              ${state.syncStatus ? `<span id="st-sync-badge" class="st-sync">${esc(state.syncStatus)}</span>` : '<span id="st-sync-badge" class="st-sync" hidden></span>'}
            </div>
            <div class="st-seg" role="group" aria-label="대분류 선택">
              <button type="button" data-act="mode" data-mode="regular" aria-pressed="${state.mode === "regular"}">정규</button>
              <button type="button" data-act="mode" data-mode="naesin" aria-pressed="${state.mode === "naesin"}">내신</button>
              <button type="button" class="is-free" data-act="mode" data-mode="free" aria-pressed="${state.mode === "free"}">직접 붙여넣기</button>
            </div>
          </div>
        </div>
      </header>
    `;
  }

  function renderRegularBooks() {
    const books = getBooks();
    return `
      <section class="book-grid">
        ${books.map(book => {
          const prog = StructureCore.sentenceListProgress(book.sentences, store.progress);
          const pct = prog.totalSentences ? Math.round((prog.done / prog.totalSentences) * 100) : 0;
          return `
            <button type="button" class="book-card ${prog.completed ? "done" : ""}" data-act="open-book" data-id="${esc(book.id)}">
              <div class="book-card-top">
                <span class="st-pill">정규 교재</span>
                <span style="font-size:12px;font-weight:800;color:${prog.completed ? "var(--ok)" : "var(--muted)"}">
                  ${prog.completed ? "✓ 완료" : `${prog.done} / ${prog.totalSentences}`}
                </span>
              </div>
              <h3 class="font-en">${esc(book.title)}</h3>
              <div class="book-sub">${esc(book.subtitle)}</div>
              <div class="book-prog-bar"><div class="book-prog-fill" style="width:${pct}%"></div></div>
              <div class="book-meta">
                <span>${esc(book.rangeLabel)}</span>
                <span style="color:var(--indigo)">${prog.totalSentences}문장 →</span>
              </div>
            </button>
          `;
        }).join("")}
      </section>
    `;
  }

  function renderNumberPicker() {
    const book = getBook();
    if (!book) return "";
    const prog = StructureCore.sentenceListProgress(book.sentences, store.progress);

    const units = [];
    const unitSet = new Set();
    for (const s of book.sentences) {
      if (!unitSet.has(s.unit)) {
        unitSet.add(s.unit);
        units.push(s.unit);
      }
    }

    const filtered = state.unitFilter === "ALL"
      ? book.sentences.map((s, idx) => ({ s, idx }))
      : book.sentences.map((s, idx) => ({ s, idx })).filter(x => x.s.unit === state.unitFilter);

    // Group by unit -> point
    const grouped = [];
    for (const item of filtered) {
      let uGroup = grouped.find(g => g.unit === item.s.unit);
      if (!uGroup) {
        uGroup = { unit: item.s.unit, points: [] };
        grouped.push(uGroup);
      }
      let pGroup = uGroup.points.find(p => p.point === item.s.point);
      if (!pGroup) {
        pGroup = { point: item.s.point, items: [] };
        uGroup.points.push(pGroup);
      }
      pGroup.items.push(item);
    }

    return `
      <section class="st-card">
        <div class="p-bar">
          <div class="p-bar-left">
            <button type="button" class="btn sm subtle" data-act="back-books">‹ 교재 목록</button>
            <strong class="font-en" style="font-size:17px">${esc(book.title)}</strong>
            <span class="st-pill">${prog.done} / ${prog.totalSentences} 완료</span>
          </div>
          <div class="action-group">
            <div class="jump-row">
              <input id="jump-num-input" class="jump-input" type="text" inputmode="numeric" placeholder="번호 이동" value="${esc(state.jumpDraft)}" aria-label="문장 번호 입력">
              <button type="button" class="btn sm primary" data-act="jump-num">이동</button>
            </div>
            <div class="st-seg" role="group" aria-label="보기 방식">
              <button type="button" data-act="list-style" data-style="grid" aria-pressed="${state.listStyle === "grid"}">번호</button>
              <button type="button" data-act="list-style" data-style="list" aria-pressed="${state.listStyle === "list"}">문장</button>
            </div>
          </div>
        </div>
        ${state.jumpErr ? `<div class="quiz-msg bad" style="margin-top:10px">${esc(state.jumpErr)}</div>` : ""}
        ${units.length > 1 ? `
          <div class="unit-tabs">
            <button type="button" class="unit-tab" data-act="unit-filter" data-unit="ALL" aria-pressed="${state.unitFilter === "ALL"}">전체 (${book.sentences.length})</button>
            ${units.map(u => {
              const shortU = u.split(" ").slice(0, 2).join(" ");
              return `<button type="button" class="unit-tab" data-act="unit-filter" data-unit="${esc(u)}" aria-pressed="${state.unitFilter === u}">${esc(shortU)}</button>`;
            }).join("")}
          </div>
        ` : ""}
      </section>

      ${grouped.map(ug => {
        const uSents = ug.points.flatMap(p => p.items.map(x => x.s));
        const uProg = StructureCore.sentenceListProgress(uSents, store.progress);
        return `
          <section class="st-card unit-section">
            <div class="unit-heading">
              <span>${esc(ug.unit)}</span>
              <span style="font-size:12px;color:${uProg.completed ? "var(--ok)" : "var(--muted)"}">${uProg.done} / ${uProg.totalSentences}</span>
            </div>
            ${ug.points.map(pg => `
              <div class="point-block">
                <div class="point-title">${esc(pg.point)}</div>
                ${state.listStyle === "grid" ? `
                  <div class="num-grid">
                    ${pg.items.map(({ s, idx }) => {
                      const done = !!getSentRec(s.id).completed;
                      return `<button type="button" class="num-tile ${done ? "done" : ""}" data-act="open-sent" data-idx="${idx}" title="${esc(s.text)}">
                        ${done ? "✓ " : ""}${esc(s.num)}
                      </button>`;
                    }).join("")}
                  </div>
                ` : `
                  <div class="sent-list">
                    ${pg.items.map(({ s, idx }) => {
                      const done = !!getSentRec(s.id).completed;
                      return `<button type="button" class="sent-row ${done ? "done" : ""}" data-act="open-sent" data-idx="${idx}">
                        <span class="sent-row-num">${done ? "✓ " : ""}${esc(s.num)}</span>
                        <span class="font-en">${esc(s.text)}</span>
                      </button>`;
                    }).join("")}
                  </div>
                `}
              </div>
            `).join("")}
          </section>
        `;
      }).join("")}
    `;
  }

  function renderNaesinCategories() {
    const cats = getNaesinCategories();
    return `
      <section class="naesin-grid">
        ${cats.map(cat => `
          <button type="button" class="book-card" data-act="open-naesin-cat" data-id="${esc(cat.id)}">
            <div class="book-card-top">
              <span class="st-pill">내신</span>
              <span style="font-size:12px;font-weight:800;color:var(--muted)">${cat.items.length}개</span>
            </div>
            <h3>${esc(cat.title)}</h3>
            <div class="book-sub">${cat.items.length ? `${cat.items.length}개 지문 등록됨` : "지문 추가 예정"}</div>
          </button>
        `).join("")}
      </section>
    `;
  }

  function renderNaesinCategoryDetail() {
    const cat = getNaesinCategory();
    if (!cat) return "";
    return `
      <section class="st-card">
        <div class="p-bar">
          <div class="p-bar-left">
            <button type="button" class="btn sm subtle" data-act="back-books">‹ 내신 목록</button>
            <strong style="font-size:17px">${esc(cat.title)}</strong>
          </div>
          <span class="st-pill">${cat.items.length}개</span>
        </div>
        ${cat.items.length === 0 ? `
          <div class="empty-box">
            <h3>아직 등록된 지문이 없습니다</h3>
            <p>${esc(cat.title)} 지문이 추가되면 이곳에서 바로 학습할 수 있습니다.</p>
          </div>
        ` : ""}
      </section>
    `;
  }

  function renderTokens(tokens, spans, opts = {}) {
    const { interactive = false, sel = null, focus = null, tapAction = "tap-tok", clickable = true } = opts;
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

    return `<div class="token-canvas font-en ${state.hideAdv ? "hide-adv" : ""}">
      ${decs.map(d => {
        const inSel = !!sel && d.idx >= sel.start && d.idx <= sel.end;
        const inFocus = !!focus && d.idx >= focus.start && d.idx <= focus.end;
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
          inSel && d.idx === sel.end ? "sel-end" : "",
          inFocus ? "is-focus" : "",
          inFocus && d.idx === focus.start ? "focus-start" : "",
          inFocus && d.idx === focus.end ? "focus-end" : ""
        ].filter(Boolean).join(" ");
        const tag = d.coreStart
          ? `<span class="tok-tag">${esc(d.coreLabel)}</span>`
          : (d.advLabel
              ? `<span class="tok-tag mod-adv">${esc(d.advLabel)}</span>`
              : (d.adjLabel ? `<span class="tok-tag mod-adj">${esc(d.adjLabel)}</span>` : ""));
        return `<button type="button" class="${cls}" ${d.coreFamily ? `data-family="${esc(d.coreFamily)}"` : ""}
          ${clickable ? `data-act="${tapAction}" data-idx="${d.idx}"` : "disabled"}>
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

  function renderStudy() {
    const book = getBook();
    const sent = getSentence();
    if (!book || !sent) return "";
    const rec = getSentRec(sent.id);
    const qs = StructureCore.buildQuestions(sent);
    const finished = rec.completed || state.qIdx >= qs.length;
    const q = finished ? null : qs[state.qIdx];
    const shownSpans = finished ? sent.stage1 : (rec.spans || []);

    const canTapTokens = !finished && !state.verbalDone && (q?.kind === "select-span" || q?.kind === "pick-target");
    const tapAction = q?.kind === "pick-target" ? "tap-target" : "tap-guided";
    const selText = state.sel ? sent.tokens.slice(state.sel.start, state.sel.end + 1).join(" ") : "";
    const rightCount = rec.outcomes.filter(Boolean).length;
    const prevSent = state.sentIdx > 0 ? book.sentences[state.sentIdx - 1] : null;
    const nextSent = state.sentIdx < book.sentences.length - 1 ? book.sentences[state.sentIdx + 1] : null;

    const unitItems = book.sentences
      .map((s, idx) => ({ s, idx }))
      .filter(x => x.s.unit === sent.unit);

    return `
      <section class="st-card" style="padding:12px 16px">
        <div class="p-bar">
          <div class="p-bar-left">
            <button type="button" class="btn sm subtle" data-act="back-numbers">‹ 번호 목록</button>
            <strong class="font-en" style="font-size:15px">${esc(book.title)}</strong>
            <span class="st-pill" style="background:var(--ink);color:#fff">${esc(sent.num)}번</span>
            <span class="st-pill" style="background:var(--indigo-bg);color:var(--indigo)">${esc(sent.point)}</span>
          </div>
          <div class="action-group">
            <button type="button" class="btn sm subtle" data-act="prev-sent" ${!prevSent ? "disabled" : ""}>‹ ${prevSent ? `${esc(prevSent.num)}번` : "이전"}</button>
            <button type="button" class="btn sm subtle" data-act="next-sent" ${!nextSent ? "disabled" : ""}>${nextSent ? `${esc(nextSent.num)}번` : "다음"} ›</button>
            <button type="button" class="btn sm subtle" data-act="toggle-drawer">${state.drawerOpen ? "번호 접기 ▴" : "번호 펼치기 ▾"}</button>
          </div>
        </div>
        ${state.drawerOpen ? `
          <div class="p-context-list">
            <div style="font-size:12px;font-weight:800;color:var(--muted);margin-bottom:4px">${esc(sent.unit)}</div>
            <div class="num-grid">
              ${unitItems.map(({ s, idx }) => {
                const done = !!getSentRec(s.id).completed;
                return `<button type="button" class="num-tile ${idx === state.sentIdx ? "active" : ""} ${done ? "done" : ""}" data-act="select-sent" data-idx="${idx}">
                  ${done ? "✓ " : ""}${esc(s.num)}
                </button>`;
              }).join("")}
            </div>
          </div>
        ` : ""}
      </section>

      <section class="st-card">
        <div class="quiz-progress">
          <div class="quiz-steps">
            ${qs.map((_, i) => {
              const out = rec.outcomes[i];
              const cls = out === true ? "done" : (out === false ? "bad" : (i === state.qIdx && !finished ? "cur" : ""));
              return `<span class="quiz-pip ${cls}"></span>`;
            }).join("")}
          </div>
          <span class="quiz-step-label">${finished ? `${rightCount} / ${qs.length} 정답` : `${state.qIdx + 1} / ${qs.length}`}</span>
          <button type="button" class="toggle-pill" data-act="toggle-adv" aria-pressed="${state.hideAdv}">
            ${state.hideAdv ? "✓ 부사 접힘" : "부사 접기"}
          </button>
        </div>

        ${renderTokens(sent.tokens, shownSpans, {
          interactive: true,
          sel: q?.kind === "select-span" ? state.sel : null,
          focus: q?.focus || null,
          tapAction,
          clickable: canTapTokens
        })}

        ${finished ? `
          <div class="result-box ${rec.mistakes.length ? "partial" : "ok"}" role="status">
            <div class="result-head">
              <span>${rec.mistakes.length ? `${esc(sent.num)}번 완료 (${rightCount} / ${qs.length} 정답)` : `✓ ${esc(sent.num)}번 모든 문제를 맞혔습니다!`}</span>
              <button type="button" class="btn sm subtle" data-act="restart-sent">다시 풀기</button>
            </div>
            ${rec.mistakes.length ? `
              <div class="mistake-box">
                <h4>틀린 문제 정리 (${rec.mistakes.length}개)</h4>
                ${rec.mistakes.map(m => `
                  <div class="mistake-row">
                    <b>${esc(m.tag)}</b> — ${esc(m.prompt)}<br>
                    내 답: <span>${esc(m.myAnswer)}</span> → <span class="ans-ok">정답: ${esc(m.rightAnswer)}</span>
                  </div>
                `).join("")}
              </div>
            ` : ""}
            ${sent.chunksKo && sent.chunksKo.length ? `<div class="chunks-ko">${sent.chunksKo.map(c => `<span>${esc(c)}</span>`).join("")}</div>` : ""}
            <p class="explain-note"><strong>해석:</strong> ${esc(sent.ko)}<br>${esc(sent.note)}</p>
            ${sent.stage2 && sent.stage2.length ? `
              <div style="display:flex;flex-direction:column;gap:8px;margin-top:4px">
                ${sent.stage2.map(v => `
                  <div class="model-box">
                    <h4>준동사 내부 구조 / ${esc(v.kind)} (${esc(v.pattern)})</h4>
                    ${renderTokens(sent.tokens.slice(v.start, v.end + 1), v.spans, { interactive: false })}
                    <p class="explain-note" style="margin-top:8px">${esc(v.note)}</p>
                  </div>
                `).join("")}
              </div>
            ` : ""}
            <div class="action-bar" style="margin-top:4px">
              <button type="button" class="btn sm subtle" data-act="back-numbers">번호 목록</button>
              ${nextSent
                ? `<button type="button" class="btn ok" data-act="next-sent">다음 번호 (${esc(nextSent.num)}번) →</button>`
                : `<button type="button" class="btn indigo" data-act="back-numbers">교재 번호 목록으로 →</button>`}
            </div>
          </div>
        ` : `
          <div class="quiz-box">
            ${state.lastBanner ? `<div class="quiz-msg ${state.lastBanner.ok ? "ok" : "bad"}" role="status">${state.lastBanner.ok ? "✓ " : "✕ "}${esc(state.lastBanner.text)}</div>` : ""}
            <div class="quiz-box-head">
              <span class="st-pill" style="background:var(--indigo-bg);color:var(--indigo)">Q${state.qIdx + 1} ${esc(q.tag)}</span>
              <div class="action-group">
                ${!state.verbalDone ? `<button type="button" class="btn sm subtle" data-act="skip-q">모르겠어요</button>` : ""}
              </div>
            </div>

            <div class="quiz-prompt">${esc(q.prompt)}</div>

            ${q.kind === "select-span" && !state.verbalDone ? `
              <div class="action-bar" style="margin-top:0">
                <div class="role-popup-sel">
                  ${selText
                    ? `<span class="sel-pill font-en">${esc(selText)}</span><button type="button" class="btn sm subtle" data-act="clear-sel">다시 선택</button>`
                    : `<small>문장에서 단어를 누르세요 (여러 단어는 시작 → 끝 탭)</small>`}
                </div>
                ${state.sel ? `<button type="button" class="btn primary" data-act="submit-span">확인</button>` : ""}
              </div>
            ` : ""}

            ${q.kind === "pick-target" && !state.verbalDone ? `
              <div class="action-bar" style="margin-top:0">
                <small style="color:var(--muted);font-weight:700">문장에서 수식받는 단어를 누르거나 아래 버튼을 누르세요</small>
                <button type="button" class="btn indigo sm" data-act="tap-target-sentence">문장 전체 수식</button>
              </div>
            ` : ""}

            ${(q.kind === "pick-choice" || q.kind === "verbal-pattern") ? `
              <div class="quiz-choices">
                ${q.options.map(opt => {
                  let cls = "";
                  if (state.verbalDone && opt === q.answer) cls = "right";
                  else if (state.verbalDone && !state.verbalDone.ok && opt === state.verbalDone.picked) cls = "wrong";
                  return `<button type="button" class="choice-btn ${cls}" data-act="pick-choice" data-val="${esc(opt)}" ${state.verbalDone ? "disabled" : ""}>${esc(opt)}</button>`;
                }).join("")}
              </div>
            ` : ""}

            ${state.verbalDone ? `
              <div class="quiz-msg ${state.verbalDone.ok ? "ok" : "bad"}" role="status">
                ${state.verbalDone.ok ? "✓ " : "✕ "}${esc(state.verbalDone.text)}
              </div>
              <div class="verbal-reveal">
                <div style="font-size:12px;font-weight:800;color:var(--muted);margin-bottom:8px">${esc(state.verbalDone.verbal.kind)} 내부 구조 (${esc(state.verbalDone.verbal.pattern)})</div>
                ${renderTokens(sent.tokens.slice(state.verbalDone.verbal.start, state.verbalDone.verbal.end + 1), state.verbalDone.verbal.spans, { interactive: false })}
                <p class="explain-note" style="margin-top:8px">${esc(state.verbalDone.verbal.note)}</p>
              </div>
              <div class="action-bar" style="margin-top:0">
                <span></span>
                <button type="button" class="btn primary" data-act="next-q">문장 완성 보기 →</button>
              </div>
            ` : ""}
          </div>
        `}
      </section>
    `;
  }

  // ---------------------------------------------------------------------------
  // Free Paste Mode (2-step tap-first popover preserved for arbitrary passages)
  // ---------------------------------------------------------------------------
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

  function renderFreePopup(stageNo, tokens, spans) {
    if (!state.freeSel) return "";
    const { start, end, pendingRole } = state.freeSel;
    const selectedText = tokens.slice(start, end + 1).join(" ");

    if (pendingRole) {
      const info = StructureCore.ROLE_MAP[pendingRole] || { short: pendingRole, label: pendingRole };
      const forms = StructureCore.formOptionsFor(pendingRole);
      return `
        <div class="role-popup" role="dialog" aria-label="구/절 선택">
          <div class="role-popup-head">
            <div class="role-popup-sel">
              <button type="button" class="btn sm subtle" data-act="free-back-role">‹ 역할</button>
              <span class="sel-pill font-en">${esc(selectedText)}</span>
              <span class="st-pill">${esc(info.short)} ${esc(info.label)}</span>
            </div>
            <button type="button" class="btn sm subtle" data-act="free-cancel-sel">닫기</button>
          </div>
          <div class="palette-row">
            <span class="palette-label">구/절 선택</span>
            ${forms.map(f => `<button type="button" class="form-btn" data-act="free-apply-form" data-form="${esc(f)}">${esc(StructureCore.formDisplayLabel(pendingRole, f))}</button>`).join("")}
          </div>
        </div>
      `;
    }

    const roles = stageNo === 1 ? StructureCore.STAGE1_ROLES : StructureCore.STAGE2_ROLES;
    const core = roles.filter(r => r.group === "core");
    const mod = roles.filter(r => r.group === "mod");
    const covering = (spans || []).map((sp, i) => ({ sp, i })).filter(({ sp }) => start >= sp.start && end <= sp.end);

    return `
      <div class="role-popup" role="dialog" aria-label="구성요소 선택">
        <div class="role-popup-head">
          <div class="role-popup-sel">
            <span class="sel-pill font-en">${esc(selectedText)}</span>
            <small>다른 단어 탭으로 범위 확장</small>
          </div>
          <button type="button" class="btn sm subtle" data-act="free-cancel-sel">닫기</button>
        </div>
        ${covering.length ? `
          <div class="existing-bar">
            <span>기존 표시: ${covering.map(({ sp }) => `<b>${esc(StructureCore.formatSpanLabel(sp))}</b>`).join(", ")}</span>
            <div class="action-group">
              ${covering.map(({ sp, i }) => `<button type="button" class="btn sm danger" data-act="free-remove-span" data-idx="${i}">${esc(StructureCore.formatSpanLabel(sp))} 삭제</button>`).join("")}
            </div>
          </div>
        ` : ""}
        <div class="palette-wrap">
          <div class="palette-row">
            ${core.map(r => `<button type="button" class="role-btn" data-act="free-choose-role" data-role="${esc(r.id)}" data-family="${esc(r.family)}"><span class="r-code font-en">${esc(r.short)}</span><span>${esc(r.label)}</span></button>`).join("")}
          </div>
          <div class="palette-row">
            ${mod.map(r => `<button type="button" class="role-btn" data-act="free-choose-role" data-role="${esc(r.id)}" data-family="${esc(r.family)}"><span class="r-code font-en">${esc(r.short)}</span><span>${esc(r.label)}</span></button>`).join("")}
          </div>
        </div>
      </div>
    `;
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
            <button type="button" class="btn sm subtle" data-act="free-sample-1">예시 1</button>
            <button type="button" class="btn sm subtle" data-act="free-sample-2">예시 2</button>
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
                  ${renderTokens(tks, a.s1, { interactive: false })}
                  ${a.s2.length ? `<h4 style="margin-top:10px">2단계 준동사</h4>${renderTokens(tks, a.s2, { interactive: false })}` : ""}
                </div>`;
              }).join("")}
            </div>
          ` : `
            <div class="stage-bar">
              <div class="stage-tabs">
                <button type="button" class="stage-tab" data-act="free-stage" data-stage="1" aria-selected="${state.freeStage === 1}">1단계 본문장</button>
                <button type="button" class="stage-tab" data-act="free-stage" data-stage="2" aria-selected="${state.freeStage === 2}">2단계 준동사</button>
              </div>
              <button type="button" class="toggle-pill" data-act="toggle-adv" aria-pressed="${state.hideAdv}">
                ${state.hideAdv ? "✓ 부사 접힘" : "부사 접기"}
              </button>
            </div>

            ${renderTokens(tokens, activeSpans, { interactive: true, sel: state.freeSel, tapAction: "free-tap-tok", clickable: true })}
            ${renderFreePopup(state.freeStage, tokens, activeSpans)}
            ${activeSpans.length ? `
              <div class="marked-list">
                ${activeSpans.map((sp, i) => `
                  <button type="button" class="span-chip" data-act="free-remove-span" data-idx="${i}">
                    <b>${esc(StructureCore.formatSpanLabel(sp))}</b>
                    <span class="font-en">${esc(StructureCore.spanText(tokens, sp))}</span>
                    <span aria-hidden="true">×</span>
                  </button>
                `).join("")}
              </div>
            ` : ""}

            <div class="action-bar">
              <div class="action-group">
                <button type="button" class="btn sm subtle" data-act="free-undo" ${!activeSpans.length ? "disabled" : ""}>되돌리기</button>
                <button type="button" class="btn sm subtle" data-act="free-clear" ${!activeSpans.length ? "disabled" : ""}>초기화</button>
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
                  <small style="color:var(--muted);font-size:12px">${item.sentences.length}문장 / ${esc(item.savedAt)}</small>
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
    else if (state.mode === "naesin") {
      body = state.view === "naesin-cat" ? renderNaesinCategoryDetail() : renderNaesinCategories();
    } else {
      if (state.view === "books") body = renderRegularBooks();
      else if (state.view === "numbers") body = renderNumberPicker();
      else if (state.view === "study") body = renderStudy();
    }
    root.innerHTML = `${renderHeader()}<main class="st-main">${body}</main>`;
  }

  function expectedLabelFor(q) {
    if (q.kind === "select-span") return q.span.text;
    if (q.kind === "pick-target") return q.modifies.wholeSentence ? "문장 전체" : q.modifies.label;
    return q.answer;
  }

  function finishQuestion(q, ok, myAnswer) {
    const sent = getSentence();
    const qs = StructureCore.buildQuestions(sent);
    const rec = getSentRec(sent.id);
    const rightAnswer = expectedLabelFor(q);

    if (q.revealSpan) rec.spans = mergeSpan(rec.spans, q.revealSpan);
    rec.outcomes[state.qIdx] = !!ok;
    rec.totalQ = qs.length;
    rec.correctQ = rec.outcomes.filter(Boolean).length;
    rec.updatedAt = new Date().toISOString();
    if (!ok) {
      rec.mistakes.push({
        tag: `Q${state.qIdx + 1} ${q.tag}`,
        prompt: q.prompt,
        myAnswer: myAnswer || "모르겠어요",
        rightAnswer
      });
    }
    state.sel = null;

    if (q.kind === "verbal-pattern") {
      state.lastBanner = null;
      state.verbalDone = {
        ok,
        picked: myAnswer,
        text: ok ? q.okMsg : `오답입니다. 정답은 ${rightAnswer}입니다.`,
        verbal: q.verbal
      };
      persist(false);
      return render();
    }

    state.qIdx++;
    state.verbalDone = null;
    let doneNow = false;
    if (state.qIdx >= qs.length) {
      rec.completed = true;
      rec.step = qs.length;
      rec.spans = sent.stage1.slice();
      state.lastBanner = null;
      doneNow = true;
    } else {
      rec.step = state.qIdx;
      state.lastBanner = ok
        ? { ok: true, text: q.okMsg }
        : { ok: false, text: `오답 — 정답: ${rightAnswer}` };
    }
    persist(doneNow);
    return render();
  }

  function mutateFreeSpans(updater) {
    const ann = freeAnnFor(state.freeSentIdx);
    if (state.freeStage === 1) ann.s1 = updater(ann.s1);
    else ann.s2 = updater(ann.s2);
    persist();
  }

  root.addEventListener("input", e => {
    if (e.target.id === "free-input") state.freeTextDraft = e.target.value;
    if (e.target.id === "jump-num-input") {
      state.jumpDraft = e.target.value;
      state.jumpErr = "";
    }
  });

  root.addEventListener("keydown", e => {
    if (e.target.id === "jump-num-input" && e.key === "Enter") {
      e.preventDefault();
      jumpToNumber();
    }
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
      case "open-book":
        return openBook(btn.dataset.id);
      case "back-books":
        state.view = "books";
        state.drawerOpen = false;
        render();
        window.scrollTo(0, 0);
        return;
      case "back-numbers":
        state.view = "numbers";
        state.drawerOpen = false;
        render();
        window.scrollTo(0, 0);
        return;
      case "unit-filter":
        state.unitFilter = btn.dataset.unit;
        return render();
      case "list-style":
        state.listStyle = btn.dataset.style;
        return render();
      case "jump-num":
        return jumpToNumber();
      case "open-sent":
        return openSentence(Number(btn.dataset.idx));
      case "select-sent":
        state.drawerOpen = false;
        return loadSentence(Number(btn.dataset.idx));
      case "prev-sent":
        return loadSentence(state.sentIdx - 1);
      case "next-sent":
        return loadSentence(state.sentIdx + 1);
      case "toggle-drawer":
        state.drawerOpen = !state.drawerOpen;
        return render();
      case "toggle-adv":
        state.hideAdv = !state.hideAdv;
        return render();
      case "open-naesin-cat":
        state.naesinCatId = btn.dataset.id;
        state.view = "naesin-cat";
        render();
        window.scrollTo(0, 0);
        return;
      case "restart-sent": {
        const sent = getSentence();
        store.progress[sent.id] = { step: 0, spans: [], outcomes: [], mistakes: [], completed: false, updatedAt: new Date().toISOString() };
        persist(true);
        return loadSentence(state.sentIdx);
      }

      // Guided question actions
      case "tap-guided": {
        const idx = Number(btn.dataset.idx);
        const sent = getSentence();
        const q = StructureCore.buildQuestions(sent)[state.qIdx];
        state.lastBanner = null;
        if (!state.sel) {
          state.sel = { anchor: idx, start: idx, end: idx };
        } else if (state.sel.start === idx && state.sel.end === idx) {
          state.sel = null;
          return render();
        } else {
          const anchor = state.sel.anchor;
          state.sel = { anchor, start: Math.min(anchor, idx), end: Math.max(anchor, idx) };
        }
        if (q?.kind === "select-span" && state.sel) {
          const res = StructureCore.gradeGuidedAnswer(q, state.sel);
          if (res.ok) return finishQuestion(q, true, q.span.text);
        }
        return render();
      }
      case "clear-sel":
        state.sel = null;
        return render();
      case "submit-span": {
        const sent = getSentence();
        const q = StructureCore.buildQuestions(sent)[state.qIdx];
        const res = StructureCore.gradeGuidedAnswer(q, state.sel);
        const pickedText = state.sel ? sent.tokens.slice(state.sel.start, state.sel.end + 1).join(" ") : "";
        return finishQuestion(q, res.ok, pickedText);
      }
      case "pick-choice": {
        const sent = getSentence();
        const q = StructureCore.buildQuestions(sent)[state.qIdx];
        const val = btn.dataset.val;
        const res = StructureCore.gradeGuidedAnswer(q, val);
        return finishQuestion(q, res.ok, val);
      }
      case "tap-target":
      case "tap-target-sentence": {
        const sent = getSentence();
        const q = StructureCore.buildQuestions(sent)[state.qIdx];
        const sub = act === "tap-target-sentence" ? "SENTENCE" : Number(btn.dataset.idx);
        const pickedLabel = sub === "SENTENCE" ? "문장 전체" : sent.tokens[sub];
        const res = StructureCore.gradeGuidedAnswer(q, sub);
        return finishQuestion(q, res.ok, pickedLabel);
      }
      case "skip-q": {
        const sent = getSentence();
        const q = StructureCore.buildQuestions(sent)[state.qIdx];
        return finishQuestion(q, false, "모르겠어요");
      }
      case "next-q": {
        const sent = getSentence();
        const qs = StructureCore.buildQuestions(sent);
        const rec = getSentRec(sent.id);
        state.qIdx++;
        state.sel = null;
        state.verbalDone = null;
        state.lastBanner = null;
        if (state.qIdx >= qs.length) {
          rec.completed = true;
          rec.step = qs.length;
          rec.spans = sent.stage1.slice();
        } else {
          rec.step = state.qIdx;
        }
        rec.totalQ = qs.length;
        rec.correctQ = rec.outcomes.filter(Boolean).length;
        rec.updatedAt = new Date().toISOString();
        persist(!!rec.completed);
        return render();
      }

      // Free paste mode actions
      case "free-sample-1":
        state.freeTextDraft = SAMPLE_1;
        return render();
      case "free-sample-2":
        state.freeTextDraft = SAMPLE_2;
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
        state.freeSel = null;
        state.freeOverview = false;
        persist();
        return render();
      }
      case "free-select-sent":
        state.freeSentIdx = Number(btn.dataset.idx);
        state.freeSel = null;
        return render();
      case "free-stage":
        state.freeStage = Number(btn.dataset.stage);
        state.freeSel = null;
        return render();
      case "free-toggle-overview":
        state.freeOverview = !state.freeOverview;
        state.freeSel = null;
        return render();
      case "free-tap-tok": {
        const idx = Number(btn.dataset.idx);
        if (!state.freeSel) {
          state.freeSel = { anchor: idx, start: idx, end: idx, pendingRole: null };
          return render();
        }
        if (state.freeSel.start === idx && state.freeSel.end === idx) {
          state.freeSel = null;
          return render();
        }
        const anchor = state.freeSel.anchor;
        state.freeSel = { anchor, start: Math.min(anchor, idx), end: Math.max(anchor, idx), pendingRole: null };
        return render();
      }
      case "free-cancel-sel":
        state.freeSel = null;
        return render();
      case "free-back-role":
        if (state.freeSel) { state.freeSel.pendingRole = null; render(); }
        return;
      case "free-choose-role": {
        if (!state.freeSel) return;
        const { start, end } = state.freeSel;
        const role = btn.dataset.role;
        if (StructureCore.needsForm(role, start, end)) {
          state.freeSel = { ...state.freeSel, pendingRole: role };
          return render();
        }
        state.freeSel = null;
        mutateFreeSpans(list => StructureCore.addSpan(list, role, start, end, ""));
        return render();
      }
      case "free-apply-form": {
        if (!state.freeSel?.pendingRole) return;
        const { start, end, pendingRole } = state.freeSel;
        const form = btn.dataset.form;
        state.freeSel = null;
        mutateFreeSpans(list => StructureCore.addSpan(list, pendingRole, start, end, form));
        return render();
      }
      case "free-remove-span": {
        const i = Number(btn.dataset.idx);
        state.freeSel = null;
        mutateFreeSpans(list => list.filter((_, idx) => idx !== i));
        return render();
      }
      case "free-undo":
        state.freeSel = null;
        mutateFreeSpans(list => list.slice(0, -1));
        return render();
      case "free-clear":
        state.freeSel = null;
        mutateFreeSpans(() => []);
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
        state.freeSel = null;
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
    port.onmessage = ({ data: msg }) => {
      if (!msg) return;
      if (msg.type === "sync-status") {
        state.syncStatus = String(msg.status || "");
        const el = document.getElementById("st-sync-badge");
        if (el) {
          el.textContent = state.syncStatus;
          el.hidden = !state.syncStatus;
        }
      } else if (msg.type === "merge-progress") {
        if (mergeRemoteProgress(msg.progress, msg.resets)) {
          if (state.view === "study") loadSentence(state.sentIdx);
          else render();
        }
      }
    };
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
