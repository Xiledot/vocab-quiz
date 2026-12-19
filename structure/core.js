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
    { id: "vVi", short: "vVi", label: "준·자동사",     group: "core", family: "verb" },
    { id: "vVt", short: "vVt", label: "준·타동사",     group: "core", family: "verb" },
    { id: "vO",  short: "vO",  label: "준·목적어",     group: "core", family: "comp" },
    { id: "vIO", short: "vIO", label: "준·간목",       group: "core", family: "comp" },
    { id: "vDO", short: "vDO", label: "준·직목",       group: "core", family: "comp" },
    { id: "vSC", short: "vSC", label: "준·주격보어",   group: "core", family: "comp" },
    { id: "vOC", short: "vOC", label: "준·목적격보어", group: "core", family: "comp" },
    { id: "ADV", short: "( )", label: "부사",          group: "mod",  family: "adv"  },
    { id: "ADJ", short: "[ ]", label: "형용사",        group: "mod",  family: "adj"  }
  ];

  const VERB_ROLES = new Set(["Vi", "Vt", "vVi", "vVt"]);

  const FORM_OPTIONS = {
    S:   ["명사구", "to부정사구", "동명사구", "명사절"],
    O:   ["명사구", "to부정사구", "동명사구", "명사절"],
    IO:  ["명사구", "to부정사구", "동명사구", "명사절"],
    DO:  ["명사구", "to부정사구", "동명사구", "명사절"],
    SC:  ["명사구", "형용사구", "to부정사구", "동명사구", "분사구", "원형부정사구", "명사절"],
    OC:  ["명사구", "형용사구", "to부정사구", "동명사구", "분사구", "원형부정사구", "명사절"],
    ADV: ["전치사구", "부사구", "to부정사구", "분사구문", "부사절"],
    ADJ: ["전치사구", "형용사구", "to부정사구", "분사구", "관계사절"],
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

  function formOptionsFor(role) {
    return FORM_OPTIONS[role] || [];
  }

  function formatSpanLabel(sp) {
    const info = ROLE_MAP[sp.role] || { short: sp.role, label: sp.role };
    const head = (sp.role === "ADV" || sp.role === "ADJ") ? `${info.short} ${info.label}` : info.short;
    return sp.form ? `${head} · ${sp.form}` : head;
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

    const matched = [];
    const formMismatch = [];
    const missed = [];
    const extra = [];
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
    usr.forEach((u, i) => {
      if (!usedUser.has(i)) extra.push(u);
    });

    const total = exp.length;
    const score = matched.length;
    const exact = missed.length === 0 && formMismatch.length === 0 && extra.length === 0;
    const accuracy = total ? Math.round((score / total) * 100) : 100;
    return { exact, score, total, accuracy, matched, formMismatch, missed, extra };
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

  function passageProgress(passage, progressMap = {}) {
    const sentences = passage?.sentences || [];
    let s1Done = 0;
    let s2Total = 0;
    let s2Done = 0;
    for (const s of sentences) {
      const rec = progressMap[s.id];
      if (rec?.s1Checked) s1Done++;
      for (const v of s.stage2 || []) {
        s2Total++;
        if (rec?.s2Checked?.[v.id]) s2Done++;
      }
    }
    return {
      totalSentences: sentences.length,
      s1Done,
      s2Total,
      s2Done,
      completed: sentences.length > 0 && s1Done === sentences.length
    };
  }

  return {
    STAGE1_ROLES,
    STAGE2_ROLES,
    ROLE_MAP,
    FORM_OPTIONS,
    needsForm,
    formOptionsFor,
    formatSpanLabel,
    tokenize,
    splitSentences,
    normalizeSpan,
    addSpan,
    gradeSpans,
    spanText,
    tokenDecorations,
    passageProgress
  };
})();

if (typeof module !== "undefined") module.exports = StructureCore;
