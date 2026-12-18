const GrammarCore = (() => {
  function normalizeAnswer(value) {
    return String(value ?? "")
      .replace(/[’‘]/g, "'")
      .replace(/[“”]/g, '"')
      .replace(/\s+/g, " ")
      .trim()
      .replace(/[.!?]+$/g, "")
      .trim()
      .toLowerCase();
  }

  function hashSeed(text) {
    let h = 2166136261;
    const s = String(text || "");
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function seededRng(seedText) {
    let a = hashSeed(seedText) || 1;
    return () => {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffleTokens(tokens, seedText) {
    const items = tokens.map((text, origIdx) => ({ text, origIdx }));
    if (items.length <= 1) return items;
    const rng = seededRng(seedText);
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    if (items.every((item, idx) => item.origIdx === idx)) {
      items.push(items.shift());
    }
    return items;
  }

  function gradeItem(item, submission) {
    if (!item) return { ok: false, expected: null };
    switch (item.type) {
      case "roles": {
        const oIdx = item.chunks.findIndex(c => c.role === "O");
        const ocIdx = item.chunks.findIndex(c => c.role === "OC");
        const ok = !!submission && Number(submission.o) === oIdx && Number(submission.oc) === ocIdx;
        return {
          ok,
          expected: {
            o: oIdx,
            oc: ocIdx,
            oText: item.chunks[oIdx]?.text || "",
            ocText: item.chunks[ocIdx]?.text || ""
          }
        };
      }
      case "choice":
      case "voice": {
        const ok = String(submission ?? "") === String(item.answer);
        return { ok, expected: item.answer };
      }
      case "error": {
        const ok = Number(submission) === Number(item.wrongMark);
        return { ok, expected: item.wrongMark, correction: item.correction };
      }
      case "transform":
      case "write": {
        const norm = normalizeAnswer(submission);
        const ok = !!norm && item.answers.some(ans => normalizeAnswer(ans) === norm);
        return { ok, expected: item.answers[0], answers: item.answers };
      }
      case "order": {
        const expected = item.tokens.join(" ");
        const joined = Array.isArray(submission) ? submission.join(" ") : String(submission ?? "");
        const ok = normalizeAnswer(joined) === normalizeAnswer(expected);
        return { ok, expected };
      }
      default:
        return { ok: false, expected: null };
    }
  }

  function stepStats(stepData, resultsMap = {}) {
    const items = stepData?.items || [];
    let answered = 0;
    let correct = 0;
    const wrongIds = [];
    for (const item of items) {
      const rec = resultsMap[item.id];
      if (!rec) continue;
      answered++;
      if (rec.ok) correct++;
      else wrongIds.push(item.id);
    }
    return {
      total: items.length,
      answered,
      correct,
      wrongIds,
      completed: items.length > 0 && answered === items.length
    };
  }

  function trackStats(trackData, trackProgress = {}) {
    const results = trackProgress?.results || {};
    const steps = trackData?.steps || [];
    let completedSteps = 0;
    let totalAnswered = 0;
    let totalCorrect = 0;
    let totalQuestions = 0;
    const perStep = steps.map(st => {
      const s = stepStats(st, results);
      if (s.completed) completedSteps++;
      totalAnswered += s.answered;
      totalCorrect += s.correct;
      totalQuestions += s.total;
      return { step: st.step, ...s };
    });
    return {
      conceptDone: !!trackProgress?.conceptDone,
      completedSteps,
      totalSteps: steps.length,
      totalAnswered,
      totalCorrect,
      totalQuestions,
      perStep
    };
  }

  return { normalizeAnswer, shuffleTokens, gradeItem, stepStats, trackStats };
})();

if (typeof module !== "undefined") module.exports = GrammarCore;
