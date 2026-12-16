// Same normalization in the browser and the audio build. Never include glosses,
// examples, student identifiers, book titles or assignment metadata.
function spokenForm(value) {
  let s = String(value || "").normalize("NFKC").trim().replace(/[’‘]/g, "'").replace(/[‐‑–—]/g, "-");
  if (s.length > 120 || !/[a-z]/i.test(s) || /@|https?:|www\./i.test(s)) return "";
  s = s.replace(/\bV-?ing\b/gi, " ing ").replace(/~\s*ing\b/gi," ing ")
    .replace(/\bA\b(?=.*\bB\b)/g, "ay")
    .replace(/\bp\.p\./gi,"pee pee")
    .replace(/[^a-zA-Z0-9À-ÿ' -]+/gu, " ")
    .replace(/(^| )-+|-+( |$)/g," ")
    .trim().replace(/\s+/g, " ");
  return /[a-z]/i.test(s) && s.split(" ").length <= 16 ? s.toLowerCase() : "";
}

async function pronunciationId(text) {
  const data = new TextEncoder().encode(text);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hash, 0, 10), n => n.toString(16).padStart(2, "0")).join("");
}

if (typeof module !== "undefined") module.exports = { spokenForm, pronunciationId };
