const StructureCore = (() => {
  const STAGE1_ROLES = [
    { id: "S",   short: "S",   label: "주어",       group: "core" },
    { id: "Vi",  short: "Vi",  label: "자동사",     group: "core" },
    { id: "Vt",  short: "Vt",  label: "타동사",     group: "core" },
    { id: "O",   short: "O",   label: "목적어",     group: "core" },
    { id: "IO",  short: "IO",  label: "간접목적어", group: "core" },
    { id: "DO",  short: "DO",  label: "직접목적어", group: "core" },
    { id: "SC",  short: "SC",  label: "주격보어",   group: "core" },
    { id: "OC",  short: "OC",  label: "목적격보어", group: "core" },
    { id: "ADV", short: "( )", label: "부사 묶기",  group: "mod"  },
    { id: "ADJ", short: "[ ]", label: "형용사구·절", group: "mod"  }
  ];

  const STAGE2_ROLES = [
    { id: "vVi", short: "vVi", label: "준·자동사",     group: "core" },
    { id: "vVt", short: "vVt", label: "준·타동사",     group: "core" },
    { id: "vO",  short: "vO",  label: "준·목적어",     group: "core" },
    { id: "vIO", short: "vIO", label: "준·간목",       group: "core" },
    { id: "vDO", short: "vDO", label: "준·직목",       group: "core" },
    { id: "vSC", short: "vSC", label: "준·주격보어",   group: "core" },
    { id: "vOC", short: "vOC", label: "준·목적격보어", group: "core" },
    { id: "ADV", short: "( )", label: "부사 묶기",     group: "mod"  },
    { id: "ADJ", short: "[ ]", label: "형용사구·절",   group: "mod"  }
  ];

  const ROLE_MAP = Object.fromEntries([...STAGE1_ROLES, ...STAGE2_ROLES].map(r => [r.id, r]));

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

  function normalizeSpan(role, a, b) {
    const start = Math.min(Number(a), Number(b));
    const end = Math.max(Number(a), Number(b));
    return { role, start, end };
  }

  function sameSpan(x, y) {
    return x.role === y.role && x.start === y.start && x.end === y.end;
  }

  function addSpan(list, role, a, b) {
    const next = normalizeSpan(role, a, b);
    const copy = (list || []).slice();
    const dupIdx = copy.findIndex(sp => sameSpan(sp, next));
    if (dupIdx >= 0) {
      copy.splice(dupIdx, 1);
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
    const exp = (expectedSpans || []).map(s => ({ role: s.role, start: s.start, end: s.end, text: s.text }));
    const usr = (userSpans || []).map(s => ({ role: s.role, start: s.start, end: s.end }));

    const matched = [];
    const missed = [];
    const extra = [];
    const usedUser = new Set();

    for (const e of exp) {
      const idx = usr.findIndex((u, i) => !usedUser.has(i) && sameSpan(e, u));
      if (idx >= 0) {
        usedUser.add(idx);
        matched.push(e);
      } else {
        missed.push(e);
      }
    }
    usr.forEach((u, i) => {
      if (!usedUser.has(i)) extra.push(u);
    });

    const total = exp.length;
    const score = matched.length;
    const exact = missed.length === 0 && extra.length === 0;
    const accuracy = total ? Math.round((score / total) * 100) : 100;
    return { exact, score, total, accuracy, matched, missed, extra };
  }

  function spanText(tokens, sp) {
    return (tokens || []).slice(sp.start, sp.end + 1).join(" ");
  }

  function tokenDecorations(tokens, spans) {
    return (tokens || []).map((word, idx) => {
      const core = (spans || []).find(sp => sp.role !== "ADV" && sp.role !== "ADJ" && idx >= sp.start && idx <= sp.end) || null;
      const adv = (spans || []).find(sp => sp.role === "ADV" && idx >= sp.start && idx <= sp.end) || null;
      const adj = (spans || []).find(sp => sp.role === "ADJ" && idx >= sp.start && idx <= sp.end) || null;
      return {
        idx,
        word,
        coreRole: core ? core.role : "",
        coreStart: !!core && core.start === idx,
        coreEnd: !!core && core.end === idx,
        inAdv: !!adv,
        advStart: !!adv && adv.start === idx,
        advEnd: !!adv && adv.end === idx,
        inAdj: !!adj,
        adjStart: !!adj && adj.start === idx,
        adjEnd: !!adj && adj.end === idx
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
