const StructureCore = (() => {
  const STAGE1_ROLES = [
    { id: "S",   short: "S",   label: "주어",       group: "core", family: "subj" },
    { id: "Vi",  short: "Vi",  label: "자동사",     group: "core", family: "verb" },
    { id: "Vt",  short: "Vt",  label: "타동사",     group: "core", family: "verb" },
    { id: "O",   short: "O",   label: "목적어",     group: "core", family: "comp" },
    { id: "IO",  short: "IO",  label: "간접목적어", group: "core", family: "comp" },
    { id: "DO",  short: "DO",  label: "직접목적어", group: "core", family: "comp" },
    { id: "SC",  short: "SC",  label: "주격보어",   group: "core", family: "comp" },
    { id: "OC",  short: "OC",  label: "목적격보어", group: "core", family: "comp" },
    { id: "ADV", short: "( )", label: "부사",       group: "mod",  family: "adv"  },
    { id: "ADJ", short: "[ ]", label: "형용사",     group: "mod",  family: "adj"  }
  ];

  const STAGE2_ROLES = [
    { id: "vVi", short: "vVi", label: "자동사(준)",     group: "core", family: "verb" },
    { id: "vVt", short: "vVt", label: "타동사(준)",     group: "core", family: "verb" },
    { id: "vO",  short: "vO",  label: "목적어(준)",     group: "core", family: "comp" },
    { id: "vIO", short: "vIO", label: "간목(준)",       group: "core", family: "comp" },
    { id: "vDO", short: "vDO", label: "직목(준)",       group: "core", family: "comp" },
    { id: "vSC", short: "vSC", label: "주격보어(준)",   group: "core", family: "comp" },
    { id: "vOC", short: "vOC", label: "목적격보어(준)", group: "core", family: "comp" },
    { id: "ADV", short: "( )", label: "부사",           group: "mod",  family: "adv"  },
    { id: "ADJ", short: "[ ]", label: "형용사",         group: "mod",  family: "adj"  }
  ];

  const VERB_ROLES = new Set(["Vi", "Vt", "vVi", "vVt"]);

  const FORM_OPTIONS = {
    S:   ["명사구", "to부정사구", "동명사구", "명사절"],
    O:   ["명사구", "to부정사구", "동명사구", "원형부정사구", "명사절"],
    IO:  ["명사구", "to부정사구", "동명사구", "명사절"],
    DO:  ["명사구", "to부정사구", "동명사구", "명사절"],
    SC:  ["명사구", "형용사구", "to부정사구", "동명사구", "분사구", "원형부정사구", "명사절"],
    OC:  ["명사구", "형용사구", "to부정사구", "동명사구", "분사구", "원형부정사구", "명사절"],
    ADV: ["부사구", "전치사구", "to부정사구", "분사구문", "부사절"],
    ADJ: ["형용사구", "전치사구", "to부정사구", "분사구", "관계사절"],
    vO:  ["명사구", "to부정사구", "동명사구", "명사절"],
    vIO: ["명사구", "to부정사구", "동명사구", "명사절"],
    vDO: ["명사구", "to부정사구", "동명사구", "명사절"],
    vSC: ["명사구", "형용사구", "to부정사구", "동명사구", "분사구", "원형부정사구", "명사절"],
    vOC: ["명사구", "형용사구", "to부정사구", "동명사구", "분사구", "원형부정사구", "명사절"]
  };

  const ROLE_MAP = Object.fromEntries([...STAGE1_ROLES, ...STAGE2_ROLES].map(r => [r.id, r]));

  function needsForm(role, a, b) {
    const start = Math.min(Number(a), Number(b));
    const end = Math.max(Number(a), Number(b));
    return end > start && !VERB_ROLES.has(role) && Array.isArray(FORM_OPTIONS[role]);
  }

  const FORM_LABELS = {
    noun: {
      "명사구": "일반 명사구",
      "to부정사구": "to부정사(명사구)",
      "동명사구": "동명사(명사구)",
      "원형부정사구": "원형부정사(명사구)",
      "명사절": "명사절"
    },
    comp: {
      "명사구": "일반 명사구",
      "형용사구": "일반 형용사구",
      "to부정사구": "to부정사구",
      "동명사구": "동명사(명사구)",
      "분사구": "분사(형용사구)",
      "원형부정사구": "원형부정사구",
      "명사절": "명사절"
    },
    adj: {
      "형용사구": "일반 형용사구",
      "전치사구": "전치사구(형용사)",
      "to부정사구": "to부정사(형용사)",
      "분사구": "분사(형용사)",
      "관계사절": "관계사절(형용사절)"
    },
    adv: {
      "부사구": "일반 부사구",
      "전치사구": "전치사구(부사)",
      "to부정사구": "to부정사(부사)",
      "분사구문": "분사구문(부사)",
      "부사절": "부사절"
    }
  };

  function formGroupFor(role) {
    if (role === "ADJ") return "adj";
    if (role === "ADV") return "adv";
    if (role === "SC" || role === "OC" || role === "vSC" || role === "vOC") return "comp";
    return "noun";
  }

  function formDisplayLabel(role, form) {
    if (!form) return "";
    return FORM_LABELS[formGroupFor(role)]?.[form] || form;
  }

  function formOptionsFor(role) {
    return FORM_OPTIONS[role] || [];
  }

  function formChoicesFor(role) {
    return formOptionsFor(role).map(f => formDisplayLabel(role, f));
  }

  function formatSpanLabel(sp) {
    const info = ROLE_MAP[sp.role] || { short: sp.role, label: sp.role };
    const head = (sp.role === "ADV" || sp.role === "ADJ") ? `${info.short} ${info.label}` : info.short;
    return sp.form ? `${head} / ${sp.form}` : head;
  }

  function tokenize(text) {
    return String(text || "").trim().split(/\s+/).filter(Boolean);
  }

  function splitSentences(rawText) {
    const cleaned = String(rawText || "").replace(/\r\n/g, "\n").trim();
    if (!cleaned) return [];
    const out = [];
    for (const para of cleaned.split(/\n+/)) {
      const p = para.trim();
      if (!p) continue;
      const parts = p
        .replace(/\b(Mr|Mrs|Ms|Dr|Prof|St|vs|etc|e\.g|i\.e)\./gi, "$1\u0000")
        .split(/(?<=[.!?])\s+/)
        .map(s => s.replace(/\u0000/g, ".").trim())
        .filter(Boolean);
      out.push(...parts);
    }
    return out;
  }

  function normalizeSpan(role, a, b, form = "") {
    const start = Math.min(Number(a), Number(b));
    const end = Math.max(Number(a), Number(b));
    return { role, start, end, form: needsForm(role, start, end) ? String(form || "") : "" };
  }

  function sameKey(x, y) {
    return x.role === y.role && x.start === y.start && x.end === y.end;
  }

  function addSpan(list, role, a, b, form = "") {
    const next = normalizeSpan(role, a, b, form);
    const copy = (list || []).slice();
    const dupIdx = copy.findIndex(sp => sameKey(sp, next));
    if (dupIdx >= 0) {
      if ((copy[dupIdx].form || "") === next.form) {
        copy.splice(dupIdx, 1);
        return copy;
      }
      copy[dupIdx] = next;
      return copy;
    }
    const isMod = role === "ADV" || role === "ADJ";
    const filtered = isMod
      ? copy.filter(sp => !(sp.role === role && !(sp.end < next.start || sp.start > next.end)))
      : copy.filter(sp => {
          const spIsMod = sp.role === "ADV" || sp.role === "ADJ";
          if (spIsMod) return true;
          return sp.end < next.start || sp.start > next.end;
        });
    filtered.push(next);
    filtered.sort((x, y) => x.start - y.start || x.end - y.end || x.role.localeCompare(y.role));
    return filtered;
  }

  function gradeSpans(expectedSpans, userSpans) {
    const exp = (expectedSpans || []).map(s => ({
      role: s.role, start: s.start, end: s.end, form: s.form || "", text: s.text
    }));
    const usr = (userSpans || []).map(s => ({
      role: s.role, start: s.start, end: s.end, form: s.form || ""
    }));
    const matched = [], formMismatch = [], missed = [], extra = [];
    const usedUser = new Set();
    for (const e of exp) {
      const idx = usr.findIndex((u, i) => !usedUser.has(i) && sameKey(e, u));
      if (idx >= 0) {
        usedUser.add(idx);
        const u = usr[idx];
        if (!e.form || u.form === e.form) matched.push(e);
        else formMismatch.push({ expected: e, gotForm: u.form || "미선택" });
      } else {
        missed.push(e);
      }
    }
    usr.forEach((u, i) => { if (!usedUser.has(i)) extra.push(u); });
    const total = exp.length, score = matched.length;
    return {
      exact: missed.length === 0 && formMismatch.length === 0 && extra.length === 0,
      score, total,
      accuracy: total ? Math.round((score / total) * 100) : 100,
      matched, formMismatch, missed, extra
    };
  }

  function spanText(tokens, sp) {
    return (tokens || []).slice(sp.start, sp.end + 1).join(" ");
  }

  function tokenDecorations(tokens, spans) {
    return (tokens || []).map((word, idx) => {
      const core = (spans || []).find(sp => sp.role !== "ADV" && sp.role !== "ADJ" && idx >= sp.start && idx <= sp.end) || null;
      const adv = (spans || []).find(sp => sp.role === "ADV" && idx >= sp.start && idx <= sp.end) || null;
      const adj = (spans || []).find(sp => sp.role === "ADJ" && idx >= sp.start && idx <= sp.end) || null;
      const family = core ? (ROLE_MAP[core.role]?.family || "") : "";
      return {
        idx,
        word,
        coreRole: core ? core.role : "",
        coreFamily: family,
        coreLabel: core ? formatSpanLabel(core) : "",
        coreStart: !!core && core.start === idx,
        coreEnd: !!core && core.end === idx,
        inAdv: !!adv,
        advStart: !!adv && adv.start === idx,
        advEnd: !!adv && adv.end === idx,
        advLabel: adv && !core && adv.start === idx ? (adv.form || "부사") : "",
        inAdj: !!adj,
        adjStart: !!adj && adj.start === idx,
        adjEnd: !!adj && adj.end === idx,
        adjLabel: adj && !core && !adv && adj.start === idx ? (adj.form || "형용사") : ""
      };
    });
  }

  // ---------------------------------------------------------------------------
  // Guided Step-by-Step Question Generator (4~6 focused steps per sentence)
  // Order: 주어(S) -> 본동사(Vi/Vt) -> 뒤 성분(O/IO/DO/SC/OC) -> 수식어(+수식 대상) -> 준동사 내부
  // ---------------------------------------------------------------------------
  function buildQuestions(sent) {
    const qs = [];
    const s1 = sent.stage1 || [];

    // 1. Subject (S)
    const subj = s1.find(sp => sp.role === "S");
    if (subj) {
      qs.push({
        id: `${sent.id}-q-subj`,
        kind: "select-span",
        tag: "주어 찾기",
        prompt: "이 문장의 주어(S)를 선택하세요.",
        span: { ...subj, form: "" },
        revealSpan: { ...subj, form: "" },
        okMsg: `주어(S)는 "${subj.text}"입니다.`
      });
      if (subj.form) {
        const subjAns = formDisplayLabel("S", subj.form);
        qs.push({
          id: `${sent.id}-q-subj-form`,
          kind: "pick-choice",
          tag: "주어 형태",
          prompt: `"${subj.text}"는 어떤 형태인가요?`,
          focus: { start: subj.start, end: subj.end },
          options: formChoicesFor("S"),
          answer: subjAns,
          revealSpan: subj,
          okMsg: `주어 "${subj.text}"는 ${subjAns}입니다.`
        });
      }
    }

    // 2. Main Verb (Vi / Vt) + Transitivity
    const verb = s1.find(sp => sp.role === "Vi" || sp.role === "Vt");
    if (verb) {
      qs.push({
        id: `${sent.id}-q-verb`,
        kind: "select-span",
        tag: "본동사 찾기",
        prompt: "이 문장의 본동사(V)를 선택하세요.",
        span: verb,
        revealSpan: verb,
        okMsg: `본동사는 "${verb.text}"입니다.`
      });
      if (verb.passive) {
        qs.push({
          id: `${sent.id}-q-verb-voice`,
          kind: "pick-choice",
          tag: "태 구분",
          prompt: `본동사 "${verb.text}"는 능동태인가요, 수동태인가요?`,
          focus: { start: verb.start, end: verb.end },
          options: ["능동태", "수동태"],
          answer: "수동태",
          revealSpan: verb,
          okMsg: `"${verb.text}"는 be + p.p. 형태의 수동태입니다.`
        });
      } else {
        qs.push({
          id: `${sent.id}-q-verb-type`,
          kind: "pick-choice",
          tag: "동사 종류",
          prompt: `본동사 "${verb.text}"는 자동사인가요, 타동사인가요?`,
          focus: { start: verb.start, end: verb.end },
          options: ["Vi 자동사", "Vt 타동사"],
          answer: verb.role === "Vi" ? "Vi 자동사" : "Vt 타동사",
          revealSpan: verb,
          okMsg: verb.role === "Vi"
            ? `"${verb.text}"는 자동사(Vi)입니다.`
            : `"${verb.text}"는 타동사(Vt)입니다.`
        });
      }
    }

    // 3. Complements (O / IO / DO / SC / OC)
    const compRoles = ["SC", "IO", "DO", "O", "OC"];
    const comps = s1.filter(sp => compRoles.includes(sp.role));
    const askCompForm = sp => !!sp.form && sp.form !== "명사구";

    for (const sp of comps) {
      const info = ROLE_MAP[sp.role];
      const isRealObj = sp.role === "O" && sp.start > (verb?.end ?? -1) && comps.filter(c => c.role === "O").length > 1 && sp.text !== "it";
      const label = isRealObj ? "진목적어(O)" : `${info.label}(${info.short})`;
      qs.push({
        id: `${sent.id}-q-comp-${sp.role}-${sp.start}`,
        kind: "select-span",
        tag: `${info.label} 찾기`,
        prompt: `이 문장의 ${label}를 선택하세요.`,
        span: sp,
        revealSpan: askCompForm(sp) ? { ...sp, form: "" } : sp,
        okMsg: `${label}는 "${sp.text}"입니다.`
      });
      if (askCompForm(sp) && qs.length < 6) {
        const compAns = formDisplayLabel(sp.role, sp.form);
        qs.push({
          id: `${sent.id}-q-comp-form-${sp.role}-${sp.start}`,
          kind: "pick-choice",
          tag: `${info.label} 형태`,
          prompt: `"${sp.text}"는 어떤 형태인가요?`,
          focus: { start: sp.start, end: sp.end },
          options: formChoicesFor(sp.role),
          answer: compAns,
          revealSpan: sp,
          okMsg: `"${sp.text}"는 ${compAns}입니다.`
        });
      }
    }

    // 4. Modifier spotlight (keep total per sentence crisp around 5~6 questions)
    const mods = s1.filter(sp => (sp.role === "ADJ" || sp.role === "ADV") && sp.modifies && sp.end > sp.start);
    const chosenMod = mods.find(m => m.role === "ADJ") || mods[0] || null;
    if (chosenMod && qs.length <= 5) {
      const isAdj = chosenMod.role === "ADJ";
      const modTitle = isAdj ? "형용사구/절" : "부사구/절";
      if (isAdj) {
        const targetWord = chosenMod.modifies.label;
        qs.push({
          id: `${sent.id}-q-mod-${chosenMod.start}`,
          kind: "select-span",
          tag: `${modTitle} 찾기`,
          prompt: `명사 "${targetWord}"를 수식하는 형용사구/절을 선택하세요.`,
          focus: chosenMod.modifies.wholeSentence ? null : { start: chosenMod.modifies.start, end: chosenMod.modifies.end },
          span: chosenMod,
          revealSpan: chosenMod.form ? { ...chosenMod, form: "" } : chosenMod,
          okMsg: `"${chosenMod.text}"는 "${targetWord}"를 수식하는 형용사구/절입니다.`
        });
        if (chosenMod.form && qs.length <= 5) {
          const adjAns = formDisplayLabel("ADJ", chosenMod.form);
          qs.push({
            id: `${sent.id}-q-mod-form-${chosenMod.start}`,
            kind: "pick-choice",
            tag: "형용사구/절 형태",
            prompt: `"${chosenMod.text}"는 어떤 형태인가요?`,
            focus: { start: chosenMod.start, end: chosenMod.end },
            options: formChoicesFor("ADJ"),
            answer: adjAns,
            revealSpan: chosenMod,
            okMsg: `"${chosenMod.text}"는 ${adjAns}입니다.`
          });
        }
      } else {
        if (qs.length <= 4) {
          qs.push({
            id: `${sent.id}-q-mod-${chosenMod.start}`,
            kind: "select-span",
            tag: `${modTitle} 찾기`,
            prompt: "동사나 문장 전체를 꾸미는 부사구/절을 선택하세요.",
            span: chosenMod,
            revealSpan: chosenMod,
            okMsg: `"${chosenMod.text}"는 ${chosenMod.form || modTitle}입니다.`
          });
        }
        qs.push({
          id: `${sent.id}-q-mod-target-${chosenMod.start}`,
          kind: "pick-target",
          tag: "수식 대상",
          prompt: `"${chosenMod.text}"는 누구를 수식하나요?`,
          focus: { start: chosenMod.start, end: chosenMod.end },
          modifies: chosenMod.modifies,
          modRole: chosenMod.role,
          modForm: chosenMod.form || modTitle,
          revealSpan: chosenMod,
          okMsg: chosenMod.modifies.wholeSentence
            ? `"${chosenMod.text}"는 문장 전체를 수식하는 부사(${chosenMod.form || "부사구"})입니다.`
            : `"${chosenMod.text}"는 "${chosenMod.modifies.label}"를 수식하는 부사(${chosenMod.form || modTitle})입니다.`
        });
      }
    }

    // 5. Stage 2 Verbal internal pattern (if sentence has a verbal phrase)
    const primaryVerbal = (sent.stage2 || [])[0] || null;
    if (primaryVerbal && qs.length <= 6) {
      qs.push({
        id: `${sent.id}-q-verbal-${primaryVerbal.id}`,
        kind: "verbal-pattern",
        tag: "준동사 내부 형식",
        prompt: `준동사구 "${primaryVerbal.phrase}"의 내부는 몇 형식인가요?`,
        focus: { start: primaryVerbal.start, end: primaryVerbal.end },
        verbal: primaryVerbal,
        options: ["1형식", "2형식", "3형식", "4형식", "5형식"],
        answer: primaryVerbal.pattern.slice(0, 3),
        okMsg: `${primaryVerbal.kind} "${primaryVerbal.phrase}" 내부는 ${primaryVerbal.pattern}입니다.`
      });
    }

    return qs;
  }

  function gradeGuidedAnswer(q, submission) {
    if (!q) return { ok: false, hint: "" };
    if (q.kind === "select-span") {
      if (!submission) return { ok: false, hint: "문장에서 단어를 눌러 범위를 선택하세요." };
      const s = Math.min(Number(submission.start), Number(submission.end));
      const e = Math.max(Number(submission.start), Number(submission.end));
      const es = q.span.start, ee = q.span.end;
      if (s === es && e === ee) return { ok: true, msg: q.okMsg };
      const overlaps = !(e < es || s > ee);
      if (overlaps && (e - s) < (ee - es)) {
        return { ok: false, hint: "범위가 조금 짧아요. 앞뒤로 이어지는 표현까지 포함해 보세요." };
      }
      if (overlaps && (e - s) > (ee - es)) {
        return { ok: false, hint: "범위가 조금 넓어요. 핵심 구간만 딱 잡아 보세요." };
      }
      if (overlaps) {
        return { ok: false, hint: "시작이나 끝 단어를 한두 칸 조정해 보세요." };
      }
      return { ok: false, hint: "위치가 달라요. 다시 찾아보세요." };
    }
    if (q.kind === "pick-choice" || q.kind === "verbal-pattern") {
      const ok = String(submission) === String(q.answer);
      return ok
        ? { ok: true, msg: q.okMsg }
        : { ok: false, hint: "다시 한 번 생각해 보세요!" };
    }
    if (q.kind === "pick-target") {
      const mod = q.modifies;
      if (mod.wholeSentence) {
        const ok = submission === "SENTENCE";
        return ok
          ? { ok: true, msg: q.okMsg }
          : { ok: false, hint: "특정 단어 하나보다 문장 전체의 시간/이유/배경을 꾸미는지 생각해 보세요." };
      }
      const idx = Number(submission);
      const ok = submission !== "SENTENCE" && idx >= mod.start && idx <= mod.end;
      return ok
        ? { ok: true, msg: q.okMsg }
        : { ok: false, hint: q.modRole === "ADJ"
            ? "형용사구/절은 바로 앞에 있는 명사를 꾸밉니다."
            : "부사구/절은 주로 동사나 형용사를 꾸밉니다." };
    }
    return { ok: false, hint: "" };
  }

  function sentenceListProgress(sentences = [], progressMap = {}) {
    let done = 0;
    for (const s of sentences) {
      if (progressMap[s.id]?.completed) done++;
    }
    return {
      totalSentences: sentences.length,
      done,
      completed: sentences.length > 0 && done === sentences.length
    };
  }

  function passageProgress(passage, progressMap = {}) {
    return sentenceListProgress(passage?.sentences || [], progressMap);
  }

  return {
    STAGE1_ROLES,
    STAGE2_ROLES,
    ROLE_MAP,
    FORM_OPTIONS,
    needsForm,
    formOptionsFor,
    formDisplayLabel,
    formChoicesFor,
    formatSpanLabel,
    tokenize,
    splitSentences,
    normalizeSpan,
    addSpan,
    gradeSpans,
    spanText,
    tokenDecorations,
    buildQuestions,
    gradeGuidedAnswer,
    sentenceListProgress,
    passageProgress
  };
})();

if (typeof module !== "undefined") module.exports = StructureCore;
