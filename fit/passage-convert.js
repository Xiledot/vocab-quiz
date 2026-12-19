// Converts teacher/AI-friendly FIT-TEXT markup into FIT-1 or FIT-patch-1 data.
// Pure data transform: no HTML, scripts or answer indices are emitted.
const SchoolConvert = (() => {
  const CIRCLED = ["①", "②", "③", "④", "⑤", "⑥", "⑦", "⑧", "⑨", "⑩"];
  const WORD_RE = /[a-z]+(?:['’‑-][a-z]+)*/gi;
  const VALID_WORD_RE = /^[a-z]+(?:['’-][a-z]+)*$/i;

  const normWord = s => String(s || "").trim().toLowerCase().replaceAll("'", "’").replaceAll("‑", "-");
  const cleanLine = s => String(s || "").replace(/\r/g, "");

  function parseBaseDict(text) {
    const dict = {};
    let pos = "";
    for (const raw of cleanLine(text).split("\n")) {
      const line = raw.trim();
      if (!line) continue;
      const space = line.indexOf(" ");
      if (space < 0) { pos = line; continue; }
      const meaning = line.slice(space + 1).trim();
      if (!pos || !meaning) continue;
      for (const k of line.slice(0, space).split(",")) {
        const key = normWord(k);
        if (key && !dict[key]) dict[key] = pos + " | " + meaning;
      }
    }
    return dict;
  }

  function stripOuterFences(src) {
    let s = cleanLine(src).trim();
    const fenced = s.match(/`{3,}[a-z0-9_-]*\s*\n([\s\S]*?)\n`{3,}/i);
    if (fenced) {
      const inner = fenced[1].trim();
      if (/(?:^|\n)\s*(?:\[(?:기본\s*정보|정보|메타|단어(?:\s*사전)?|어휘|원문|변형|쉬운\s*설명|핵심|전개|문장|내용|어법|서술형|1\s*세트|2\s*세트)\s*\]|={2,}\s*(?:새\s*지문|지문|원문|변형)\s*={2,})/.test(inner)) {
        return inner;
      }
    }
    const exact = s.match(/^`{3,}[a-z0-9_-]*\s*\n([\s\S]*?)\n`{3,}\s*$/i);
    if (exact) s = exact[1].trim();
    else s = s.replace(/^`{3,}[a-z0-9_-]*\s*\n/i, "").replace(/\n`{3,}\s*$/i, "").trim();
    return s;
  }

  function isTextFormat(src) {
    const s = stripOuterFences(src);
    if (!s) return false;
    if (s[0] === "{" || s[0] === "[") {
      // Distinguish JSON array from "[기본정보]" / "[단어]" / "[원문]" headers
      if (/^\[(?:기본\s*정보|정보|메타|단어(?:\s*사전)?|어휘|원문|변형|쉬운\s*설명|핵심|전개|문장|내용|어법|서술형|1\s*세트|2\s*세트)\s*\]/m.test(s)) {
        return true;
      }
      return false;
    }
    return /(?:^|\n)\s*(?:\[(?:기본\s*정보|정보|메타|단어(?:\s*사전)?|어휘|원문|변형|쉬운\s*설명|핵심|전개|문장|내용|어법|서술형|1\s*세트|2\s*세트)\s*\]|={2,}\s*(?:새\s*지문|지문|원문|변형)\s*={2,})/.test(s);
  }

  function splitSlash(text) {
    const s = String(text || "").trim();
    if (!s) return [];
    const sep = s.includes(" / ") ? /\s+\/\s+/ : s.includes("/") ? /\s*\/\s*/ : /\s*\|\s*/;
    return s.split(sep).map(v => v.trim()).filter(Boolean);
  }

  function stripMarker(opt) {
    let s = String(opt || "").trim();
    let marked = false;
    // Handle *① text, ① *text, *1) text, 1) *text, **text**, *text, text*, and bare *②
    if (/^\*{1,2}\s*/.test(s)) { marked = true; s = s.replace(/^\*{1,2}\s*/, "").trim(); }
    if (/\s*\*{1,2}$/.test(s)) { marked = true; s = s.replace(/\s*\*{1,2}$/, "").trim(); }
    // Only strip list prefix when non-empty label text follows it (keep bare "①" for insertion/irrelevant questions)
    const stripped = s.replace(/^(?:[①-⑳]|\(\d+\)|\d+[.)]|[-•])\s+(?=\S)/, "").trim();
    if (stripped) s = stripped;
    if (/^\*{1,2}\s*/.test(s)) { marked = true; s = s.replace(/^\*{1,2}\s*/, "").trim(); }
    if (/\s*\*{1,2}$/.test(s)) { marked = true; s = s.replace(/\s*\*{1,2}$/, "").trim(); }
    return { text: s, marked };
  }

  function parseOptionsList(rawItems, explicitAnswer) {
    const options = [];
    const seen = new Set();
    let answer = "";
    for (const item of rawItems) {
      const { text, marked } = stripMarker(item);
      if (!text) continue;
      if (!seen.has(text)) {
        seen.add(text);
        options.push(text);
      }
      if (marked && !answer) answer = text;
    }
    if (!answer && explicitAnswer != null && String(explicitAnswer).trim()) {
      const ans = String(explicitAnswer).trim().replace(/^\*+|\*+$/g, "").trim();
      const idxCircled = CIRCLED.indexOf(ans);
      if (idxCircled >= 0 && options[idxCircled]) answer = options[idxCircled];
      else if (/^\d+$/.test(ans) && options[Number(ans) - 1]) answer = options[Number(ans) - 1];
      else {
        const cleanedAns = stripMarker(ans).text;
        const found = options.find(o => o === ans || o === cleanedAns);
        answer = found || cleanedAns;
      }
    }
    return { options, answer };
  }

  function parsePairs(text) {
    const out = [];
    for (const raw of cleanLine(text).split("\n")) {
      const line = raw.trim().replace(/^[-•]\s*/, "");
      if (!line) continue;
      const parts = line.includes("||") ? line.split("||") : line.split(/\s*\|\s*/);
      if (parts.length >= 2) {
        const en = parts[0].trim();
        const ko = parts.slice(1).join(" | ").trim();
        if (en && ko) out.push([en, ko]);
      }
    }
    return out;
  }

  function splitKeyValue(line) {
    const m = line.match(/^([가-힣a-zA-Z0-9\s]{1,12})\s*[:：]\s*(.*)$/);
    if (!m) return null;
    return { key: m[1].replace(/\s+/g, ""), value: m[2].trim() };
  }

  function splitBlocks(body, startKeySet, allowBareNumber = true) {
    const blocks = [];
    let cur = null;
    const push = () => { if (cur && cur.lines.some(l => l.trim())) blocks.push(cur); };
    for (const raw of cleanLine(body).split("\n")) {
      const trimmed = raw.trim();
      if (!trimmed) {
        if (cur) cur.lines.push("");
        continue;
      }
      if (/^-{3,}$/.test(trimmed)) {
        push(); cur = null; continue;
      }
      const inMultiline = cur && ["보기", "본문", "문제", "지문", "대조", "지문해석"].includes(cur.lastKey);
      const strongHead = trimmed.match(/^(?:#{2,3}\s+(.+)|(?:Q|문항)\s*\d+[.)]?\s*(.*))$/i);
      const numHead = allowBareNumber && !inMultiline
        ? trimmed.match(/^(?:(\d+)[.)]\s*(.*)|문장\s*(\d+)\s*[:.)]?\s*(.*))$/)
        : (!cur || cur.lastKey === "해설")
          ? trimmed.match(/^(?:(\d+)[.)]\s+(.+))$/)
          : null;
      if (strongHead) {
        push();
        cur = { heading: (strongHead[1] || strongHead[2] || "").trim(), num: "", lines: [] };
        continue;
      }
      if (numHead) {
        const num = numHead[1] || numHead[3] || "";
        const heading = (numHead[2] || numHead[4] || "").trim();
        push();
        cur = { heading: heading || (num ? "문장 " + num : ""), num, lines: [] };
        continue;
      }
      const kv = splitKeyValue(trimmed);
      if (kv && startKeySet && startKeySet.has(kv.key) && cur && cur.seenKeys && cur.seenKeys.has(kv.key)) {
        push();
        cur = { heading: "", num: "", lines: [] };
      }
      if (!cur) cur = { heading: "", num: "", lines: [] };
      if (kv) {
        cur.lastKey = kv.key;
        cur.seenKeys = cur.seenKeys || new Set();
        cur.seenKeys.add(kv.key);
      }
      cur.lines.push(raw);
    }
    push();
    return blocks;
  }

  function parseTaggedFields(lines, allowedKeys) {
    const entries = [];
    let cur = null;
    for (const raw of lines) {
      const trimmed = raw.trim();
      const kv = splitKeyValue(trimmed);
      if (kv && allowedKeys.has(kv.key)) {
        cur = { key: kv.key, value: kv.value };
        entries.push(cur);
      } else if (cur) {
        cur.value = cur.value ? cur.value + "\n" + trimmed : trimmed;
      } else if (trimmed) {
        cur = { key: "_text", value: trimmed };
        entries.push(cur);
      }
    }
    for (const e of entries) e.value = e.value.trim();
    return entries;
  }

  function parseMeta(body) {
    const meta = {};
    const map = {
      대분류: "category", 분류: "category", 카테고리: "category",
      교재: "book", 교재명: "book",
      단원: "unit", 단원명: "unit",
      번호: "label", 지문번호: "label", 라벨: "label",
      제목: "title", 지문제목: "title"
    };
    for (const raw of cleanLine(body).split("\n")) {
      const line = raw.trim().replace(/^[-•]\s*/, "");
      if (!line) continue;
      const kv = splitKeyValue(line);
      if (!kv) continue;
      const target = map[kv.key];
      if (target) meta[target] = kv.value;
    }
    return meta;
  }

  function parseWords(body) {
    const words = {};
    for (const raw of cleanLine(body).split("\n")) {
      const line = raw.trim().replace(/^[-•*]\s*/, "").replace(/^\d+[.)]\s*/, "");
      if (!line) continue;
      let wordPart = "", meanPart = "";
      const colonIdx = line.search(/[:：=]/);
      if (colonIdx > 0) {
        wordPart = line.slice(0, colonIdx).trim();
        meanPart = line.slice(colonIdx + 1).trim();
      } else {
        const dash = line.match(/^([a-zA-Z'’‑-]+)\s+[-–—]\s+(.+)$/);
        if (dash) { wordPart = dash[1].trim(); meanPart = dash[2].trim(); }
      }
      if (!wordPart || !meanPart) continue;
      const key = normWord(wordPart);
      if (VALID_WORD_RE.test(key)) words[key] = meanPart;
    }
    return words;
  }

  function parseFlow(body) {
    return cleanLine(body).split("\n")
      .map(l => l.trim().replace(/^(?:[-•*]|\d+[.)])\s*/, "").trim())
      .filter(Boolean);
  }

  function splitTokenBlocks(text) {
    const s = String(text || "").trim();
    if (!s) return [];
    // Detect whether "|" appears outside of [...] brackets
    let hasTopPipe = false, d = 0;
    for (const ch of s) {
      if (ch === "[") d++;
      else if (ch === "]" && d > 0) d--;
      else if (ch === "|" && d === 0) { hasTopPipe = true; break; }
    }
    const sep = hasTopPipe ? "|" : "/";
    const out = [];
    let cur = "", depth = 0;
    for (const ch of s) {
      if (ch === "[") depth++;
      else if (ch === "]" && depth > 0) depth--;
      if (ch === sep && depth === 0) {
        if (cur.trim()) out.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }

  function parseSentences(body) {
    const allowed = new Set(["영문", "원문", "해석", "직역", "의역", "해설"]);
    const blocks = splitBlocks(body, new Set(["영문", "원문"]));
    return blocks.map(b => {
      const entries = parseTaggedFields(b.lines, allowed);
      const get = (...keys) => entries.find(e => keys.includes(e.key))?.value || "";
      return {
        en: get("영문", "원문"),
        ko: get("해석"),
        literal: splitTokenBlocks(get("직역")).map(parseWritingToken),
        natural: splitTokenBlocks(get("의역")).map(parseWritingToken),
        guide: get("해설")
      };
    }).filter(s => s.en || s.ko);
  }

  function parseInlineFieldSpec(spec) {
    let text = String(spec || "").trim();
    let shuffle;
    if (/(?:\[고정\]|\(고정\))\s*$/.test(text)) {
      shuffle = false;
      text = text.replace(/(?:\[고정\]|\(고정\))\s*$/, "").trim();
    }
    let label = "";
    let optPart = text;
    if (text.includes("|")) {
      const idx = text.indexOf("|");
      label = text.slice(0, idx).trim();
      optPart = text.slice(idx + 1).trim();
    }
    const { options, answer } = parseOptionsList(splitSlash(optPart));
    if (shuffle === undefined && options.length === 2) {
      const pair = options.map(o => o.toUpperCase()).join("/");
      if (pair === "O/X" || pair === "X/O" || pair === "T/F" || pair === "F/T") shuffle = false;
    }
    const field = { options, answer };
    if (label) field.label = label;
    if (shuffle === false) field.shuffle = false;
    return field;
  }

  function parseGrammar(body) {
    const allowed = new Set(["제목", "문장", "본문", "문제", "질문", "보기", "정답", "해설", "대조", "지문해석"]);
    const blocks = splitBlocks(body, new Set(["문장", "본문"]));
    return blocks.map((b, idx) => {
      const entries = parseTaggedFields(b.lines, allowed);
      const get = (...keys) => entries.find(e => keys.includes(e.key))?.value || "";
      const title = get("제목") || b.heading || ("문장 " + (idx + 1));
      const rawSent = get("문장", "본문", "문제") || entries.find(e => e.key === "_text")?.value || "";
      const guide = get("해설");
      const pairsRaw = get("대조", "지문해석");

      // Prefer inline bracket syntax: "Practice [build / *builds] confidence."
      const choiceBrackets = [...rawSent.matchAll(/\[([^\[\]]+)\]/g)].filter(m => /[\/|]/.test(m[1]));
      let stem = rawSent;
      let fields = [];

      if (choiceBrackets.length) {
        const multi = choiceBrackets.length > 1;
        let k = 0;
        stem = rawSent.replace(/\[([^\[\]]+)\]/g, (full, inner) => {
          if (!/[\/|]/.test(inner)) return full;
          const label = CIRCLED[k] || String(k + 1);
          const { options, answer } = parseOptionsList(splitSlash(inner));
          fields.push({ label, options, answer });
          k++;
          return multi ? label + " ____" : "____";
        });
      } else {
        // Fallback: explicit ____ blanks + 질문 lines
        const qLines = entries.filter(e => e.key === "질문");
        if (qLines.length) {
          fields = qLines.map((e, j) => {
            const f = parseInlineFieldSpec(e.value);
            if (!f.label) f.label = CIRCLED[j] || String(j + 1);
            return f;
          });
        }
      }

      const q = { title, stem, fields, guide };
      if (pairsRaw) {
        const pairs = parsePairs(pairsRaw);
        if (pairs.length) q.pairs = pairs;
      }
      return q;
    }).filter(q => q.stem || q.fields.length);
  }

  function splitWritingBlocks(text) {
    // Split on "|" outside of [...] brackets
    const out = [];
    let cur = "", depth = 0;
    for (const ch of String(text || "")) {
      if (ch === "[") depth++;
      else if (ch === "]" && depth > 0) depth--;
      if (ch === "|" && depth === 0) {
        if (cur.trim()) out.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }

  function parseWritingToken(part) {
    const m = part.match(/^\[([\s\S]+)\]([.,!?;:]*)$/);
    if (!m || !/[\/|:]/.test(m[1])) return part;
    const inner = m[1].trim();
    const trail = m[2] || "";
    let base = "", optText = inner;
    const colon = inner.indexOf(":");
    if (colon > 0) {
      base = inner.slice(0, colon).trim();
      optText = inner.slice(colon + 1).trim();
    }
    const { options, answer } = parseOptionsList(splitSlash(optText));
    const addTrail = s => (trail && s && !s.endsWith(trail) ? s + trail : s);
    const finalOptions = options.map(addTrail);
    const finalAnswer = addTrail(answer);
    if (!base && options.length) base = options[0].replace(/[.,!?;:]+$/, "");
    return { base, options: finalOptions, answer: finalAnswer };
  }

  function parseWriting(body) {
    const allowed = new Set(["제목", "해석", "문제", "지시", "배열", "어순", "블록", "해설"]);
    const blocks = splitBlocks(body, new Set(["해석", "배열"]));
    return blocks.map((b, idx) => {
      const entries = parseTaggedFields(b.lines, allowed);
      const get = (...keys) => entries.find(e => keys.includes(e.key))?.value || "";
      const title = get("제목") || b.heading || ("서술형 " + (idx + 1));
      const stem = get("해석", "문제", "지시");
      const rawTokens = get("배열", "어순", "블록");
      const tokens = splitWritingBlocks(rawTokens).map(parseWritingToken);
      const guide = get("해설");
      return { title, stem, tokens, guide };
    }).filter(q => q.stem || q.tokens.length);
  }

  function parseQuestionBlock(b, idx, isExam) {
    const allowed = new Set(["제목", "지시", "본문", "문제", "지문", "질문", "문항", "선택", "순서", "보기", "정답", "해설", "대조", "지문해석"]);
    const entries = parseTaggedFields(b.lines, allowed);
    const get = (...keys) => entries.find(e => keys.includes(e.key))?.value || "";
    const title = get("제목") || b.heading || ((isExam ? "문항 " : "내용 ") + (idx + 1));
    const guide = get("해설");
    const pairsRaw = get("대조", "지문해석");

    const stemParts = [];
    for (const e of entries) {
      if (["지시", "본문", "문제", "지문"].includes(e.key) && e.value) stemParts.push(e.value);
    }
    let stem = stemParts.join("\n").trim();

    const orderRaw = get("순서");
    const q = { title, guide };
    if (stem) q.stem = stem;

    if (!isExam && orderRaw) {
      q.tokens = orderRaw
        .replace(/[()]/g, " ")
        .split(/[\s/,→\-]+/)
        .map(s => s.trim())
        .filter(Boolean);
    } else {
      const inlineQs = entries.filter(e => ["질문", "문항", "선택"].includes(e.key));
      const optBlock = get("보기");
      const explicitAnswer = get("정답");

      if (!isExam && inlineQs.length && !optBlock) {
        q.fields = inlineQs.map(e => parseInlineFieldSpec(e.value));
      } else {
        // If "질문:" exists alongside "보기:", treat "질문" as prompt text in stem (or field label)
        if (inlineQs.length && optBlock) {
          const extra = inlineQs.map(e => e.value).filter(Boolean).join("\n");
          if (extra) q.stem = q.stem ? q.stem + "\n" + extra : extra;
        }
        const rawOptLines = optBlock
          ? (optBlock.includes("\n") ? optBlock.split("\n").map(l => l.trim()).filter(Boolean) : splitSlash(optBlock))
          : [];
        const { options, answer } = parseOptionsList(rawOptLines, explicitAnswer);
        const field = { options, answer };
        if (!isExam && options.length === 2) {
          const pair = options.map(o => o.toUpperCase()).join("/");
          if (pair === "O/X" || pair === "X/O") field.shuffle = false;
        }
        q.fields = [field];
      }
    }

    if (pairsRaw) {
      const pairs = parsePairs(pairsRaw);
      if (pairs.length) q.pairs = pairs;
    }
    return q;
  }

  function parseQuestions(body, isExam) {
    const blocks = splitBlocks(body, new Set(["문제", "지시"]), false);
    return blocks.map((b, i) => parseQuestionBlock(b, i, isExam)).filter(q => q.stem || q.tokens?.length || q.fields?.length);
  }

  function parseSinglePassage(src, opts = {}) {
    const baseDict = opts.baseDict || {};
    const baseDoc = opts.baseDoc || null;
    const forceTrack = opts.forceTrack === "original" || opts.forceTrack === "variant" ? opts.forceTrack : "";
    const metaOverride = opts.metaOverride || null;

    // Drop any conversational intro before the first section/track marker
    const firstHeader = src.search(/(?:^|\n)\s*(?:\[(?:기본\s*정보|정보|메타|단어(?:\s*사전)?|어휘|원문|변형|쉬운\s*설명|핵심|전개|문장|내용|어법|서술형|1\s*세트|2\s*세트)\s*\]|={2,}\s*(?:원문|변형)\s*={2,})/);
    const clean = firstHeader >= 0 ? src.slice(firstHeader).trim() : src.trim();

    let track = forceTrack || "original";
    let currentSection = null;
    const topSections = { meta: [], words: [] };
    const tracks = { original: {}, variant: {} };
    let sawOriginal = false, sawVariant = false;

    const sectionAliases = {
      기본정보: "meta", 정보: "meta", 메타: "meta",
      단어: "words", 단어사전: "words", 어휘: "words",
      쉬운설명: "easy",
      핵심: "core", 핵심요약: "core",
      전개: "flow", 글의전개: "flow", 흐름: "flow",
      문장: "sentences", 문장해석: "sentences", 본문: "sentences",
      내용: "content", 내용문제: "content", 내용확인: "content",
      어법: "grammar", 어법문제: "grammar",
      서술형: "writing", 서술형문제: "writing", 영작: "writing",
      "1세트": "set1", 실전1세트: "set1", 세트1: "set1", 문제풀이1: "set1",
      "2세트": "set2", 실전2세트: "set2", 세트2: "set2", 문제풀이2: "set2"
    };

    for (const raw of clean.split("\n")) {
      const trimmed = raw.trim();
      const trackMatch = trimmed.match(/^(?:={2,}\s*(원문|변형)(?:\s*과정)?\s*={2,}|\[(원문|변형)(?:\s*과정)?\]|#\s*(원문|변형)(?:\s*과정)?)$/);
      if (trackMatch) {
        const name = trackMatch[1] || trackMatch[2] || trackMatch[3];
        track = forceTrack || (name === "변형" ? "variant" : "original");
        if (track === "variant") sawVariant = true;
        else sawOriginal = true;
        currentSection = null;
        continue;
      }
      const secMatch = trimmed.match(/^\[([가-힣0-9\s]+)\]$/);
      if (secMatch) {
        const key = secMatch[1].replace(/\s+/g, "");
        if (sectionAliases[key]) {
          currentSection = sectionAliases[key];
          if (currentSection !== "meta" && currentSection !== "words") {
            if (track === "original") sawOriginal = true;
            else sawVariant = true;
            if (!tracks[track][currentSection]) tracks[track][currentSection] = [];
          }
          continue;
        }
      }
      if (!currentSection) continue;
      if (currentSection === "meta" || currentSection === "words") {
        topSections[currentSection].push(raw);
      } else {
        tracks[track][currentSection].push(raw);
      }
    }

    const meta = parseMeta(topSections.meta.join("\n"));
    const words = parseWords(topSections.words.join("\n"));

    function buildTrack(rawMap, trackName) {
      const t = {};
      if (rawMap.easy) t.easy = rawMap.easy.join("\n").trim();
      if (rawMap.core) t.core = rawMap.core.join("\n").trim();
      if (rawMap.flow) t.flow = parseFlow(rawMap.flow.join("\n"));
      if (rawMap.sentences) t.sentences = parseSentences(rawMap.sentences.join("\n"));
      const fullPassage = Array.isArray(t.sentences) ? t.sentences.map(s => s.en).filter(Boolean).join(" ") : "";
      const expandFull = str => (fullPassage && str ? str.replace(/\{\{\s*전체\s*지문\s*\}\}/g, fullPassage) : str);
      if (rawMap.content) {
        t.content = parseQuestions(rawMap.content.join("\n"), false);
        for (const q of t.content) if (q.stem) q.stem = expandFull(q.stem);
      }
      if (rawMap.grammar) t.grammar = parseGrammar(rawMap.grammar.join("\n"));
      if (rawMap.writing) t.writing = parseWriting(rawMap.writing.join("\n"));
      if (rawMap.set1 || rawMap.set2) {
        t.sets = [
          rawMap.set1 ? parseQuestions(rawMap.set1.join("\n"), true) : [],
          rawMap.set2 ? parseQuestions(rawMap.set2.join("\n"), true) : []
        ];
        for (const set of t.sets) {
          for (const q of set) if (q.stem) q.stem = expandFull(q.stem);
        }
      }
      // Warn if STEP 1 literal/natural has no form-picker blocks at all
      if (Array.isArray(t.sentences) && t.sentences.length) {
        const label = trackName === "variant" ? "변형" : "원문";
        const plainLit = t.sentences.filter(s => Array.isArray(s.literal) && s.literal.length && !s.literal.some(tok => typeof tok === "object")).length;
        const plainNat = t.sentences.filter(s => Array.isArray(s.natural) && s.natural.length && !s.natural.some(tok => typeof tok === "object")).length;
        if (plainLit === t.sentences.length) {
          warnings.push(`${label} [문장] 직역에 형태 선택 블록([원형: 보기1 / *정답])이 하나도 없어요. 눌러서 선택지가 나오게 하려면 형태 선택 형식을 사용해 주세요.`);
        }
        if (plainNat === t.sentences.length) {
          warnings.push(`${label} [문장] 의역에 형태 선택 블록([원형: 보기1 / *정답])이 하나도 없어요. 눌러서 선택지가 나오게 하려면 형태 선택 형식을 사용해 주세요.`);
        }
      }
      // Check if any 1세트/2세트 or STEP 2 passage question truncated the full passage
      const label = trackName === "variant" ? "변형" : "원문";
      const fullChars = (fullPassage.match(/[A-Za-z]+/g) || []).join(" ").length;
      if (fullChars >= 120 && Array.isArray(t.content)) {
        t.content.forEach((q, qi) => {
          const enChars = (String(q.stem || "").match(/[A-Za-z]+/g) || []).join(" ").length;
          if (trackName === "variant" && qi < 2 && enChars < 40) {
            warnings.push(`변형 내용 ${qi + 1}번(${q.title})  변형 지문 본문이 비어 있어요.`);
          } else if (qi >= 2 && !q.pairs?.length && enChars > 0 && enChars < fullChars * 0.65) {
            warnings.push(`${label} 내용 ${qi + 1}번(${q.title})  지문이 전체 지문보다 짧아요(일부 발췌 여부 확인).`);
          }
        });
      }
      if (fullChars >= 120 && Array.isArray(t.sets)) {
        t.sets.forEach((set, si) => {
          (set || []).forEach((q, qi) => {
            if (q.pairs?.length) return;
            const enChars = (String(q.stem || "").match(/[A-Za-z]+/g) || []).join(" ").length;
            if (fullChars > 0 && enChars < fullChars * 0.72) {
              warnings.push(`${label} ${si + 1}세트 ${qi + 1}번(${q.title})  지문이 전체 지문보다 짧아요(일부 발췌 여부 확인).`);
            }
          });
        });
      }
      return t;
    }

    const warnings = [];
    const originalBuilt = sawOriginal ? buildTrack(tracks.original, "original") : null;
    const variantBuilt = sawVariant ? buildTrack(tracks.variant, "variant") : null;

    // Collect English tokens from built content and auto-fill from baseDict
    const autoWords = [];
    const seenTexts = [];
    const harvest = obj => {
      if (!obj) return;
      if (Array.isArray(obj.sentences)) {
        for (const s of obj.sentences) if (s.en) seenTexts.push(s.en);
      }
      for (const sec of ["content", "grammar", "writing"]) {
        if (!Array.isArray(obj[sec])) continue;
        for (const q of obj[sec]) {
          if (q.stem) seenTexts.push(q.stem);
          if (Array.isArray(q.tokens)) {
            for (const tok of q.tokens) {
              if (typeof tok === "string") seenTexts.push(tok);
              else if (tok?.options) seenTexts.push(...tok.options);
            }
          }
          if (Array.isArray(q.fields)) {
            for (const f of q.fields) if (Array.isArray(f.options)) seenTexts.push(...f.options);
          }
          if (Array.isArray(q.pairs)) for (const p of q.pairs) if (p[0]) seenTexts.push(p[0]);
        }
      }
      if (Array.isArray(obj.sets)) {
        for (const set of obj.sets) {
          for (const q of set || []) {
            if (q.stem) seenTexts.push(q.stem);
            if (Array.isArray(q.fields)) {
              for (const f of q.fields) if (Array.isArray(f.options)) seenTexts.push(...f.options);
            }
            if (Array.isArray(q.pairs)) for (const p of q.pairs) if (p[0]) seenTexts.push(p[0]);
          }
        }
      }
    };
    harvest(originalBuilt);
    harvest(variantBuilt);

    const lookupDict = key => {
      if (Object.hasOwn(words, key)) return words[key];
      if (Object.hasOwn(baseDict, key)) return baseDict[key];
      if (baseDoc?.words && Object.hasOwn(baseDoc.words, key)) return baseDoc.words[key];
      return "";
    };
    const deriveInflection = key => {
      const candidates = [];
      if (key.endsWith("ies") && key.length > 4) candidates.push(key.slice(0, -3) + "y");
      if (key.endsWith("es") && key.length > 3) candidates.push(key.slice(0, -2));
      if (key.endsWith("s") && !key.endsWith("ss") && key.length > 3) candidates.push(key.slice(0, -1));
      if (key.endsWith("ied") && key.length > 4) candidates.push(key.slice(0, -3) + "y");
      if (key.endsWith("ed") && key.length > 4) {
        candidates.push(key.slice(0, -2), key.slice(0, -1));
        if (key.length > 5 && key[key.length - 3] === key[key.length - 4]) candidates.push(key.slice(0, -3));
      }
      if (key.endsWith("ing") && key.length > 5) {
        candidates.push(key.slice(0, -3), key.slice(0, -3) + "e");
        if (key.length > 6 && key[key.length - 4] === key[key.length - 5]) candidates.push(key.slice(0, -4));
      }
      for (const c of candidates) {
        const hit = lookupDict(c);
        if (hit) return hit;
      }
      return "";
    };

    const existingNorm = new Set(Object.keys(words).map(normWord));
    if (baseDoc?.words) {
      for (const k of Object.keys(baseDoc.words)) existingNorm.add(normWord(k));
    }
    for (const txt of seenTexts) {
      // Remove (A), (B), (C) labels before scanning
      const stripped = String(txt).replace(/\([A-E]\)/g, " ");
      for (const m of stripped.matchAll(WORD_RE)) {
        const key = normWord(m[0]);
        if (!key || existingNorm.has(key) || !VALID_WORD_RE.test(key)) continue;
        const found = (Object.hasOwn(baseDict, key) && baseDict[key]) || deriveInflection(key);
        if (found) {
          words[key] = found;
          existingNorm.add(key);
          autoWords.push(key);
        }
      }
    }

    // Merge slot metadata override if editing inside a specific 단락 slot
    const finalMeta = {
      category: metaOverride?.category ?? meta.category ?? "",
      book: metaOverride?.book ?? meta.book ?? "",
      unit: metaOverride?.unit ?? meta.unit ?? "",
      label: metaOverride?.label ?? meta.label ?? "",
      title: metaOverride?.label || (meta.title && meta.title.trim()) || (metaOverride?.title && metaOverride.title.trim()) || (baseDoc?.title || "")
    };

    // Patch mode when editing an existing document and only partial sections / variant are provided
    const isPartialEdit = !!baseDoc && (
      forceTrack === "variant" ||
      (!originalBuilt && !!variantBuilt) ||
      (originalBuilt && Object.keys(originalBuilt).length < 8 && !meta.category && !meta.book && !metaOverride) ||
      (!originalBuilt && !variantBuilt && Object.keys(words).length > 0)
    );

    if (isPartialEdit) {
      const patch = { format: "FIT-patch-1", title: baseDoc.title };
      if (Object.keys(words).length) patch.words = words;
      if (forceTrack !== "variant" && originalBuilt && Object.keys(originalBuilt).length) patch.original = originalBuilt;
      if (forceTrack !== "original" && variantBuilt && Object.keys(variantBuilt).length) patch.variant = variantBuilt;
      return { doc: patch, autoWords, warnings };
    }

    const doc = {
      format: "FIT-1",
      category: finalMeta.category,
      book: finalMeta.book,
      unit: finalMeta.unit,
      label: finalMeta.label,
      title: finalMeta.title,
      words: baseDoc?.words && forceTrack === "original" ? { ...baseDoc.words, ...words } : words,
      original: originalBuilt || {}
    };
    if (variantBuilt && Object.keys(variantBuilt).length) doc.variant = variantBuilt;
    else if (forceTrack === "original" && baseDoc?.variant) doc.variant = baseDoc.variant;
    return { doc, autoWords, warnings };
  }

  function parseText(src, opts = {}) {
    const cleaned = stripOuterFences(src);
    if (!cleaned) throw Error("비어 있는 내용이에요.");
    // Split multiple passages by === 지문 === / === 새 지문 ===
    const parts = cleaned
      .split(/(?:^|\n)\s*={2,}\s*(?:새\s*지문|지문)\s*(?:\d+\s*)?={2,}\s*(?:\n|$)/)
      .map(p => p.trim())
      .filter(Boolean);
    const docs = [];
    const autoWords = [];
    const warnings = [];
    for (const part of parts) {
      const res = parseSinglePassage(part, opts);
      docs.push(res.doc);
      autoWords.push(...res.autoWords);
      warnings.push(...(res.warnings || []));
    }
    return { docs, autoWords: [...new Set(autoWords)], warnings };
  }

  function originalPrompt(meta = {}) {
    const cat = meta.category || "[교과서 / 부교재 / 모의고사 / 외부지문 / 기타 중 하나]";
    const book = meta.book || "[교재명 또는 시험명]";
    const unit = meta.unit != null ? meta.unit : "[없으면 비워둠]";
    const label = meta.label || "[예: 단락 1 / 31번]";
    const title = meta.label || meta.title || "[예: 단락 1]";
    return `아래 간편 양식에 맞춰 FIT 내신 학습 **원문 과정(=== 원문 ===) 전체**를 작성해 줘.
JSON이나 HTML은 쓰지 말고, 아래 태그와 기호 그대로 텍스트만 출력해 줘. (변형은 별도로 요청할 테니 원문 과정의 완성도를 최고 수준으로 채워 줘.)

[필수 규칙]
1. 원문 보존: 영어 원문의 철자와 문장 순서를 한 글자도 바꾸거나 빼지 말 것.
2. 지문 통째 유지 (매우 중요!):
   - [내용] 3~8번과 [1세트]/[2세트]의 **모든 문항**은 지문을 절대 일부만 자르지 말고 **원문 전체 지문을 통째로** 넣을 것!
   - 지문 수정이 없는 문항([내용] 8번, [1세트]/[2세트] 주제/제목/요지/내용 불일치 등)은 지문 자리에 \`{{전체지문}}\` 한 줄만 쓰면 전체 지문이 자동 삽입됨.
   - 순서 배열, 문장 삽입, 무관한 문장, 빈칸 추론, 어휘, 어법(①~⑤) 문항은 **반드시 원문 전체 문장을 하나도 빠뜨리지 않고 통째로** 넣고 해당 위치만 표시할 것.
3. [내용] 10문항 풀세트 구성:
   - ## 1. 내용 정리 빈칸: 영어 1문장이 아니라 **글 전체 흐름(도입 -> 전개 -> 결론)을 한국어 3~5단계로 요약 정리하면서 핵심어에 빈칸(____)을 채우는 질문 3~5개** (원문은 본문 생략).
   - ## 2. O/X: 글 전체 핵심 내용을 묻는 4~5개 질문 (\`*O / X [고정]\` 또는 \`O / *X [고정]\`, 원문은 본문 생략).
   - ## 3. 순서 배열: 원문 전체 지문을 주어진 글 + (A)/(B)/(C)로 나눠 배열 (\`순서: B / C / A\`).
   - ## 4. 문장 삽입: 원문 전체 지문에서 핵심 문장 1개를 빼고 ( ① )~( ⑤ ) 위치 표시.
   - ## 5. 무관한 문장: 원문 전체 지문에 무관한 문장 1개를 섞어 ①~⑤ 표시.
   - ## 6-1. 단어 빈칸: 원문 전체 지문에서 핵심 단어 1칸 빈칸(________).
   - ## 6-2. 구 빈칸: 원문 전체 지문에서 핵심 구/절 1칸 빈칸(________).
   - ## 7-1. 어휘 선택: 원문 전체 지문에서 3곳에 (A)/(B)/(C) 표시 + 각 2지선다 질문 3개.
   - ## 7-2. 문맥상 어색한 낱말: 원문 전체 지문에서 ①~⑤ 5개 어휘 중 문맥상 틀린 1개 고르기.
   - ## 8. 주제 및 요약문: \`{{전체지문}}\` + 질문 3개 (주제 1개 + 영어 요약문 (A) 빈칸 + (B) 빈칸).
4. [문장] (매우 중요 - 눌러서 고르는 형태 선택 블록 필수!):
   - 원문 모든 문장 순서대로 영문/해석/직역/의역/해설 작성.
   - **직역과 의역 모두 블록 사이를 \` | \`로 구분하고, 모든 핵심 단어/어구(문장당 4~8개 블록)를 \`[원형: 보기1 / *정답 / 보기2 / 보기3]\` 형태 선택 블록으로 작성할 것!** (단순 텍스트 블록 금지! 학생이 \`교과서 단원 ▾\` 같은 원형 블록을 누르면 \`교과서 한 단원의 / 교과서 한 단원이 / 교과서 한 단원을 / 교과서 단원\`처럼 3~4개 조사/어미 선택지가 펼쳐져 직접 고르고 조립함.)
   - 예시: \`직역: [학생들: *학생들이 / 학생들을 / 학생들에게] | [다시 읽다: *다시 읽을 때 / 다시 읽고 / 다시 읽어서] | [교과서 단원: *교과서 한 단원을 / 교과서 한 단원이 / 교과서 한 단원의 / 교과서 단원] | [그 내용: *그 내용은 / 그 내용을 / 그 내용에] | [빠르다: *빠르게 / 빠른 / 빨랐다] | [익숙하다: *익숙하게 / 익숙한 / 익숙해졌다] | [느껴지다: *느껴진다. / 느꼈다. / 느껴질 것이다.]\`
5. [어법]: 원문 각 문장 순서대로 1문항씩. 문장당 핵심 어법 포인트 2~4곳을 \`[오답1 / *정답 / 오답2]\` 3지선다로 표시 (짧은 문장은 1~2곳, 정답 대입 시 원문 문장과 정확히 일치).
6. [서술형]: 주요 문장 4~6개 어순 배열 + **마지막 문항은 글 전체 주제를 요약한 영문장 어순 배열**.
   - **긴 덩어리로 묶지 말고 단어 단위(8~14개 블록)로 \` | \` 구분하고, 문장당 핵심 단어 3~5개를 \`[원형: 오답 / *정답]\` 형태 선택 블록으로 만들 것!**
   - 예시: \`배열: When | students | [reread: *reread / rereads / rereading] | a | textbook | chapter, | the | material | [quick: quick / *quickly] | [feel: feel / *feels / feeling] | [familiar: *familiar / familiarly / familiarity].\`
7. [1세트] 5문항 + [2세트] 5문항 (모두 5지선다, 정답 줄 맨 앞에 * 표시):
   - 1세트: 주제 / 어법(①~⑤) / 어휘(①~⑤ 또는 (A)(B)(C)) / 빈칸 추론 / 내용 불일치
   - 2세트: 제목 또는 요지 / 순서 배열 또는 문장 삽입 / 무관한 문장 / 빈칸 추론(구/절) / 요약문 (A)/(B) 완성
8. [단어]: 숙어(띄어쓰기 포함)는 쓰지 말고 **한 단어씩**, 본문과 문제에 실제 쓰인 **소문자 활용형 그대로** "단어: 품사 | 뜻" 형식으로 작성 (기초 기능어와 단순 활용형은 자동 보완됨).

[출력 양식]
[기본정보]
대분류: ${cat}
교재: ${book}
단원: ${unit}
번호: ${label}
제목: ${title}

[단어]
practice: 명사 | 연습
builds: 동사 | 기르다

=== 원문 ===

[쉬운설명]
초등학생도 이해할 수 있는 쉬운 설명과 구체적 생활 예시

[핵심]
핵심 주장 한 문장

[전개]
- 도입 내용
- 전개 내용
- 결론 내용

[문장]
1.
영문: (원문 1번 문장)
해석: (자연스러운 한국어 해석)
직역: [연습: *연습은 / 연습을 / 연습이] | [기르다: *길러 준다 / 길렀다 / 기르는] | [자신감: *자신감을. / 자신감이. / 자신감에.]
의역: [연습하다: *연습하면 / 연습해서 / 연습하지만] | [자신감: *자신감이 / 자신감을 / 자신감은] | [생기다: *생긴다. / 생겼다. / 생길 것이다.]
해설: 문장 구조와 표현 설명

[내용]
## 1. 내용 정리 빈칸
지시: 글의 흐름에 맞게 빈칸에 알맞은 말을 고르세요.
질문: 도입: ____이 핵심 문제로 제시된다. | *정답 / 오답1 / 오답2
질문: 전개: 그 원인은 ____에 있다. | 오답1 / *정답 / 오답2
질문: 결론: 따라서 ____이 중요하다. | 오답1 / 오답2 / *정답
해설: 글의 도입-전개-결론 흐름 정리

## 2. O/X
지시: 글의 내용과 일치하면 O, 다르면 X를 고르세요.
질문: 진술문 1 | *O / X [고정]
질문: 진술문 2 | O / *X [고정]
질문: 진술문 3 | *O / X [고정]
질문: 진술문 4 | O / *X [고정]
해설: 각 진술의 정답 근거

## 3. 순서 배열
지시: 주어진 글 다음에 이어질 글의 순서를 배열하세요.
본문:
(원문 앞부분 주어진 글)
(A) ...
(B) ...
(C) ...
순서: B / C / A
해설: 전개 순서 근거

## 4. 문장 삽입
지시: 글의 흐름으로 보아 주어진 문장이 들어가기에 가장 적절한 곳을 고르세요.
본문:
주어진 문장: ...
(원문 전체 지문에 ( ① ) ~ ( ⑤ ) 표시)
질문: 삽입 위치 | ① / ② / *③ / ④ / ⑤
해설: 정답 근거

## 5. 무관한 문장
지시: 다음 글에서 전체 흐름과 관계없는 문장을 고르세요.
본문:
(원문 전체 지문에 무관한 문장 1개를 섞어 ① ~ ⑤ 표시)
질문: 무관한 문장 | ① / ② / *③ / ④ / ⑤
해설: 정답 근거

## 6-1. 단어 빈칸
지시: 빈칸에 들어갈 가장 적절한 단어를 고르세요.
본문:
(원문 전체 지문에서 핵심 단어 1칸을 ________ 처리)
질문: 단어 빈칸 | *정답 / 오답1 / 오답2 / 오답3
해설: 정답 근거

## 6-2. 구 빈칸
지시: 빈칸에 들어갈 가장 적절한 표현을 고르세요.
본문:
(원문 전체 지문에서 핵심 구/절 1칸을 ________ 처리)
질문: 구 빈칸 | *정답 / 오답1 / 오답2 / 오답3
해설: 정답 근거

## 7-1. 어휘 선택
지시: (A), (B), (C)의 각 네모 안에서 문맥에 맞는 낱말을 고르세요.
본문:
(원문 전체 지문에 (A) [단어1 / 단어2], (B) [단어1 / 단어2], (C) [단어1 / 단어2] 표시)
질문: (A) | *정답 / 오답
질문: (B) | 오답 / *정답
질문: (C) | *정답 / 오답
해설: 각 어휘의 문맥 근거

## 7-2. 문맥상 어색한 낱말
지시: 밑줄 친 낱말 중 문맥상 쓰임이 적절하지 않은 것을 고르세요.
본문:
(원문 전체 지문에 ①단어 ~ ⑤단어 표시, 1개만 반의어/어색한 단어로 변경)
질문: 어색한 낱말 | ① / ② / *③ / ④ / ⑤
해설: 어색한 단어와 올바른 원래 단어 설명

## 8. 주제 및 요약문
지시: 다음 글을 읽고 주제와 요약문의 빈칸 (A), (B)를 완성하세요.
본문:
{{전체지문}}
질문: 글의 주제 | *정답 주제 / 오답1 / 오답2 / 오답3
질문: 요약문: (A) ____ and (B) ____. -> (A) | *정답A / 오답1 / 오답2
질문: (B) | 오답1 / *정답B / 오답2
해설: 주제 및 요약 근거

[어법]
1.
문장: Practice [build / *builds] confidence.
해설: 단수 주어 Practice에 맞춰 단수 동사 builds를 쓴다.

[서술형]
1.
제목: 문장 1 어순 배열
해석: 연습하면 자신감이 생긴다.
배열: Practice | [build: build / *builds] | confidence.
해설: 주어-동사-목적어 어순

(주요 문장 4~6개 + 마지막 문항: 제목: 주제 영작 어순 배열)

[1세트]
## 1. 주제
문제:
다음 글의 주제로 가장 적절한 것은?
{{전체지문}}
보기:
*정답 보기
오답 보기 2
오답 보기 3
오답 보기 4
오답 보기 5
해설: 정답 근거와 오답 설명

(총 5문항: 주제 / 어법 / 어휘 / 빈칸 추론 / 내용 불일치)

[2세트]
## 1. 제목
문제:
다음 글의 제목으로 가장 적절한 것은?
{{전체지문}}
보기:
*정답 보기
오답 보기 2
오답 보기 3
오답 보기 4
오답 보기 5
해설: 정답 근거와 오답 설명

(총 5문항: 제목 또는 요지 / 순서 배열 또는 문장 삽입 / 무관한 문장 / 빈칸 추론 / 요약문)

---
[여기에 영어 원문 붙여넣기]
원문:
`;
  }

  function variantPrompt(meta = {}, originalPassage = "") {
    const title = meta.title || "(등록된 지문 제목)";
    const origBlock = originalPassage
      ? `\n---\n[참고할 원문 지문]\n${originalPassage.trim()}\n`
      : `\n---\n[여기에 원문 지문 붙여넣기]\n원문:\n`;
    return `아래 원문 지문을 바탕으로 FIT 내신 학습 **변형 과정(=== 변형 ===) 전체**를 작성해 줘.
JSON이나 HTML은 쓰지 말고, 아래 태그와 기호 그대로 텍스트만 출력해 줘.

[변형 핵심 규칙 (매우 중요!)]
1. 핵심 논리 유지 + 다양한 변형:
   - 원문의 핵심 주제와 논리 구조는 유지하되, **패러프레이즈(어휘/구문 교체), 문장 추가 및 제거, 예시 변경, 전개 방식 전환**을 적극 활용해 완전히 새로운 변형 지문을 만들 것 (원문 문장 그대로 복사 금지).
2. **매 문항마다 다른 변형 지문 구성**:
   - [문장]에 넣는 '기준 변형 지문'을 [내용]이나 [1세트]/[2세트]에 그대로 복붙하지 말 것! (\`{{전체지문}}\` 반복 사용 금지!)
   - [내용] 1~8번과 [1세트] 5문항, [2세트] 5문항은 **문항마다 도입 문장, 예시, 어휘/표현, 문장 추가/제거를 다르게 변형한 완성된 지문**을 넣을 것!
   - 특히 **[내용] 1번(내용 정리 빈칸)과 2번(O/X)**에도 반드시 **변형 지문 전체를 \`본문:\`에 포함**할 것!
   - 별도로 변형한 문항마다 학생이 "문장별 해석"을 볼 수 있도록 **\`대조:\` 항목에 \`영문 || 한국어 해석\`을 문장 순서대로 작성**할 것!
3. [내용] 10문항 풀세트:
   - ## 1. 내용 정리 빈칸 (변형 지문 \`본문:\` 포함 + 한국어 내용 흐름 정리 빈칸 3~5개 + \`대조:\`)
   - ## 2. O/X (변형 지문 \`본문:\` 포함 + O/X 4~5개 \`[고정]\` + \`대조:\`)
   - ## 3. 순서 배열 (변형 전체 지문 + \`순서: B / C / A\` + \`대조:\`)
   - ## 4. 문장 삽입 (변형 전체 지문 + ( ① )~( ⑤ ) + \`대조:\`)
   - ## 5. 무관한 문장 (변형 전체 지문 + ①~⑤ + \`대조:\`)
   - ## 6-1. 단어 빈칸 (변형 전체 지문 + ________ + \`대조:\`)
   - ## 6-2. 구 빈칸 (변형 전체 지문 + ________ + \`대조:\`)
   - ## 7-1. 어휘 선택 (변형 전체 지문 + (A)/(B)/(C) 3개 질문 + \`대조:\`)
   - ## 7-2. 문맥상 어색한 낱말 (변형 전체 지문 + ①~⑤ + \`대조:\`)
   - ## 8. 주제 및 요약문 (변형 전체 지문 + 주제 + 요약문 (A)/(B) 3개 질문 + \`대조:\`)
4. [문장] 직역/의역 형태 선택 블록 필수: 기준 변형 지문 각 문장의 직역/의역도 \`|\`로 4~8개 블록으로 나누고, 핵심 단어/어구마다 \`[원형: 보기1 / *정답 / 보기2 / 보기3]\` (3~4개 조사/어미 선택지) 형태 선택 블록으로 작성할 것! (단순 텍스트 블록 금지)
5. [어법]: [문장]의 기준 변형 지문 각 문장 순서대로 1문항씩 (문장당 2~4개 \`[오답1 / *정답 / 오답2]\` 3지선다 포인트, 정답 대입 시 [문장]과 정확히 일치).
6. [서술형]: 기준 변형 지문 주요 문장 4~6개 + **마지막 문항: 변형 지문 주제 영작 어순 배열** (단어 단위 8~14개 블록 \`|\` 구분, 문장당 3~5개 어형 변화 \`[원형: 오답 / *정답]\` 포함).
7. [1세트] 5문항 + [2세트] 5문항 (5지선다, 정답 줄 맨 앞 \`*\`):
   - 각 문항마다 다르게 변형한 **전체 지문(발췌 금지)** + \`대조:\` 포함!
   - 1세트: 주제 / 어법(①~⑤) / 어휘(①~⑤ 또는 (A)(B)(C)) / 빈칸 추론 / 내용 불일치
   - 2세트: 제목 또는 요지 / 순서 배열 또는 문장 삽입 / 무관한 문장 / 빈칸 추론(구/절) / 요약문 (A)/(B) 완성
8. [단어]: 변형 지문과 모든 문제에 새로 등장한 핵심/문맥 단어를 숙어 없이 **한 단어씩 소문자 활용형 그대로** "단어: 품사 | 뜻" 형식으로 작성.

[출력 양식]
[기본정보]
제목: ${title}

[단어]
(변형에 등장한 핵심/문맥 단어들)

=== 변형 ===

[쉬운설명]
(변형 지문에 맞춘 쉬운 설명과 생활 예시)

[핵심]
(변형 지문의 핵심 주장 한 문장)

[전개]
- 도입 내용
- 전개 내용
- 결론 내용

[문장]
1.
영문: (기준 변형 지문 1번 문장)
해석: ...
직역: [원형1: 오답1 / *정답 / 오답2] | [원형2: 오답1 / *정답 / 오답2] | ... (핵심 단어마다 형태 선택 블록 사용!)
의역: [원형1: 오답1 / *정답 / 오답2] | [원형2: 오답1 / *정답 / 오답2] | ...
해설: ...

[내용]
## 1. 내용 정리 빈칸
지시: 다음 글을 읽고 글의 흐름에 맞게 빈칸에 알맞은 말을 고르세요.
본문:
(이 문항용으로 변형한 전체 지문)
질문: 도입: ... ____ ... | *정답 / 오답1 / 오답2
질문: 전개: ... ____ ... | 오답1 / *정답 / 오답2
질문: 결론: ... ____ ... | 오답1 / 오답2 / *정답
대조:
(문장1 영문) || (문장1 한국어 해석)
(문장2 영문) || (문장2 한국어 해석)
해설: 흐름 정리 해설

(## 2. O/X ~ ## 8. 주제 및 요약문까지 총 10문항 동일 형식)

[어법]
(기준 변형 지문 각 문장 순서대로 1문항씩)

[서술형]
(기준 변형 주요 문장 4~6개 + 마지막 문항: 주제 영작 어순 배열)

[1세트]
## 1. 주제
문제:
다음 글의 주제로 가장 적절한 것은?
(이 문항용으로 변형한 전체 지문)
보기:
*정답 보기
오답 보기 2
오답 보기 3
오답 보기 4
오답 보기 5
대조:
(문장1 영문) || (문장1 한국어 해석)
(문장2 영문) || (문장2 한국어 해석)
해설: 정답 근거와 오답 설명

(1세트 총 5문항, 2세트 총 5문항 작성)${origBlock}`;
  }

  function sampleText() {
    return `[기본정보]
대분류: 외부지문
교재: 간편 양식 예시
단원: 1강
번호: 1번
제목: 꾸준한 연습과 자신감

[단어]
practice: 명사 | 연습
builds: 동사 | 기르다
confidence: 명사 | 자신감
regular: 형용사 | 꾸준한, 규칙적인
attempt: 명사 | 시도
task: 명사 | 과제
feels: 동사 | ~하게 느껴지다
frightening: 형용사 | 두려운

=== 원문 ===

[쉬운설명]
처음 자전거를 탈 때는 누구나 무섭지만, 매일 조금씩 타다 보면 어느새 두려움이 사라지고 자신감이 생깁니다. 이 글도 바로 그런 꾸준한 연습의 힘을 설명합니다.

[핵심]
꾸준한 연습을 반복하면 두려움이 줄어들고 자신감이 길러진다.

[전개]
- 도입: 꾸준한 연습이 자신감을 기른다는 주장을 제시한다.
- 전개: 시도할 때마다 과제가 덜 두렵게 느껴지는 변화를 설명한다.

[문장]
1.
영문: Regular practice builds confidence.
해석: 꾸준한 연습은 자신감을 길러 준다.
직역: [꾸준한 연습: *꾸준한 연습은 / 꾸준한 연습을 / 꾸준한 연습에] | [기르다: *길러 준다 / 길렀다 / 기르는] | [자신감: *자신감을. / 자신감이. / 자신감으로.]
의역: [꾸준히 연습하다: *꾸준히 연습하면 / 꾸준히 연습해서 / 꾸준히 연습하지만] | [자신감: *자신감이 / 자신감을 / 자신감은] | [생기다: *생긴다. / 생겼다. / 생길 것이다.]
해설: 단수 주어 Regular practice에 맞춰 단수 동사 builds가 쓰였다.

2.
영문: With each attempt, the task feels less frightening.
해석: 시도할 때마다 그 과제는 덜 두렵게 느껴진다.
직역: [각각의 시도: *각각의 시도와 함께 / 각각의 시도를 / 각각의 시도에서] | [그 과제: *그 과제는 / 그 과제를 / 그 과제에] | [느껴지다: *느껴진다 / 느꼈다 / 느껴질 것이다] | [덜 두렵다: *덜 두렵게. / 덜 두려운. / 덜 두려웠다.]
의역: [시도하다: *시도할 때마다 / 시도한 뒤에 / 시도하기 전에] | [그 과제: *그 과제가 / 그 과제를 / 그 과제에] | [덜 무섭다: *덜 무섭게 / 덜 무서운 / 덜 무서웠다] | [느껴지다: *느껴진다. / 느꼈다. / 느껴질 것이다.]
해설: 감각동사 feels 뒤에 형용사 보어 frightening이 이어진다.

[내용]
## 1. 빈칸 채우기
지시: 빈칸에 알맞은 핵심어를 고르세요.
본문: Regular practice builds (____).
질문: 빈칸 | *confidence / fear / failure
해설: 첫 문장에서 꾸준한 연습이 confidence(자신감)를 기른다고 했다.

## 2. O/X
지시: 글의 내용과 일치하면 O, 다르면 X를 고르세요.
질문: 꾸준히 연습하면 자신감이 길러진다. | *O / X [고정]
질문: 시도를 거듭할수록 과제가 더 두려워진다. | O / *X [고정]
해설: 시도할 때마다 과제가 덜(less) 두렵게 느껴진다고 했다.

## 3. 순서 배열
지시: 글의 논리 흐름에 맞게 순서를 배열하세요.
본문:
Learning a new skill is rarely easy at first.
(A) With each attempt, the task feels less frightening.
(B) Regular practice builds confidence.
순서: B / A
해설: 연습이 자신감을 기른다는 일반 진술(B) 뒤에 구체적 변화(A)가 이어진다.

## 4. 문장 삽입
지시: 다음 문장이 들어가기에 가장 적절한 곳을 고르세요.
본문: [주어진 문장] With each attempt, the task feels less frightening.
( ① ) Regular practice builds confidence. ( ② )
보기:
①
*②
해설: 연습이 자신감을 기른다는 문장 뒤에 시도할수록 덜 두렵다는 설명이 이어져야 한다.

## 5. 무관한 문장
지시: 글의 흐름과 관계없는 문장을 고르세요.
본문: ① Regular practice builds confidence. ② Many people prefer drinking coffee in the morning. ③ With each attempt, the task feels less frightening.
보기:
①
*②
③
해설: ②번은 아침 커피 취향에 관한 내용으로 연습과 자신감의 흐름과 무관하다.

## 6. 영어 빈칸
지시: 문맥상 빈칸에 알맞은 말을 고르세요.
본문: With each (____), the task feels less frightening.
질문: 빈칸 | *attempt / excuse / delay
해설: 시도(attempt)를 거듭할수록 덜 두려워진다는 맥락이다.

## 7. 어휘 선택
지시: 문맥에 알맞은 낱말을 고르세요.
본문: With each attempt, the task feels [less / more] frightening.
질문: 알맞은 어휘 | *less / more
해설: 연습으로 자신감이 생기므로 덜(less) 두렵게 느껴져야 자연스럽다.

## 8. 주제
지시: 이 글의 주제로 가장 적절한 것을 고르세요.
보기:
*반복 연습을 통한 자신감 형성
충분한 수면의 중요성
경쟁이 주는 스트레스
재능과 환경의 차이
해설: 꾸준한 연습과 반복 시도가 두려움을 줄이고 자신감을 기른다는 글이다.

[어법]
1.
문장: Regular practice [build / *builds] confidence.
해설: 단수 주어 Regular practice에 맞춰 현재형 단수 동사 builds를 쓴다.

2.
문장: With each attempt, the task [feel / *feels] less [frightened / *frightening].
해설: 단수 주어 the task에 맞춰 feels를 쓰고, 과제가 두려움을 유발하므로 현재분사 frightening을 쓴다.

[서술형]
1.
제목: 문장 1 어순 배열
해석: 꾸준한 연습은 자신감을 길러 준다.
배열: Regular practice | [build: build / *builds] | confidence.
해설: 주어(Regular practice) + 동사(builds) + 목적어(confidence) 어순이다.

2.
제목: 문장 2 어순 배열
해석: 시도할 때마다 그 과제는 덜 두렵게 느껴진다.
배열: With each attempt, | the task | [feel: feel / *feels] | less | frightening.
해설: 부사구(With each attempt,) 뒤에 주어 + 감각동사 + 보어 순으로 배열한다.

[1세트]
## 1. 주제
문제:
다음 글의 주제로 가장 적절한 것은?
Regular practice builds confidence. With each attempt, the task feels less frightening.
보기:
*꾸준한 연습과 자신감의 관계
과제를 빠르게 끝내는 요령
두려움을 숨기는 대화법
휴식이 기억력에 미치는 영향
해설: 꾸준한 연습과 반복 시도가 두려움을 줄이고 자신감을 기른다는 내용이다.

[2세트]
## 1. 요지
문제:
다음 글의 요지로 가장 적절한 것은?
Regular practice builds confidence. With each attempt, the task feels less frightening.
보기:
*반복해서 연습할수록 두려움이 줄고 자신감이 커진다.
어려운 과제는 처음부터 피하는 것이 현명하다.
자신감은 연습보다 타고난 성격에 달려 있다.
한 번의 실패는 앞으로의 시도를 막는다.
해설: 시도할 때마다 과제가 덜 두렵게 느껴지며 자신감이 쌓인다는 요지이다.`;
  }

  return { parseBaseDict, isTextFormat, parseText, originalPrompt, aiPrompt: originalPrompt, variantPrompt, sampleText, normWord };
})();
if (typeof module !== "undefined") module.exports = SchoolConvert;
