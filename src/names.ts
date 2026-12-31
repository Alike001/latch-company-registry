// Company name comparison: the same company is written "Siemens AG", "SIEMENS AKTIENGESELLSCHAFT" or "Siemens A.G.".
// Legal forms are reduced to one token each, so names compare by their core and their form separately.
import { norm } from "./jurisdiction.js";

// Longer phrases first: each is replaced by its short form.
const FORMS: [RegExp, string][] = [
  [/\bpublic limited company\b/g, "plc"],
  [/\bprivate limited company\b/g, "ltd"],
  [/\blimited liability company\b/g, "llc"],
  [/\bl l c\b/g, "llc"],
  [/\blimited partnership\b/g, "lp"],
  [/\bincorporated\b/g, "inc"],
  [/\bcorporation\b/g, "corp"],
  [/\bcompany\b/g, "co"],
  [/\blimited\b/g, "ltd"],
  [/\baktiengesellschaft\b/g, "ag"],
  [/\ba g\b/g, "ag"],
  [/\bgesellschaft mit beschrankter haftung\b/g, "gmbh"],
  [/\bsocietas europaea\b/g, "se"],
  [/\bsociete anonyme\b/g, "sa"],
  [/\bs a\b/g, "sa"],
  [/\bsociedad anonima\b/g, "sa"],
  [/\bsocieta per azioni\b/g, "spa"],
  [/\bs p a\b/g, "spa"],
  [/\bnaamloze vennootschap\b/g, "nv"],
  [/\bn v\b/g, "nv"],
  [/\bbesloten vennootschap\b/g, "bv"],
  [/\bb v\b/g, "bv"],
  [/\baksjeselskap\b/g, "as"],
  [/\ballmennaksjeselskap\b/g, "asa"],
  [/\bjulkinen osakeyhtio\b/g, "oyj"],
  [/\bosakeyhtio\b/g, "oy"],
  [/\baktiebolag\b/g, "ab"],
  [/\baktieselskab\b/g, "as"],
  [/\bkabushiki kaisha\b/g, "kk"],
  [/\bproprietary\b/g, "pty"],
];

const FORM_TOKENS = new Set([
  "plc", "ltd", "llc", "lp", "llp", "inc", "corp", "co", "ag", "gmbh", "se", "sa", "sas", "sarl", "spa", "srl", "nv", "bv", "as",
  "asa", "oy", "oyj", "ab", "publ", "kk", "pty", "kgaa", "kg", "aps", "sl", "lda", "pte", "bhd", "sdn",
]);

export interface NameKey {
  full: string; // normalized, forms shortened
  core: string; // without legal-form tokens
}

export function nameKey(name: string): NameKey {
  let s = ` ${norm(name)} `;
  for (const [re, short] of FORMS) s = s.replace(re, short);
  const full = s.replace(/\s+/g, " ").trim();
  const core = full
    .split(" ")
    .filter((t) => !FORM_TOKENS.has(t))
    .join(" ");
  return { full, core: core || full };
}

/** 3: same name and form; 2: same core name, the query gave no form; 1: same core, different form; 0: different. */
export function nameScore(query: string, candidate: string): number {
  const q = nameKey(query);
  const c = nameKey(candidate);
  if (q.full === c.full) return 3;
  if (q.core !== c.core) return 0;
  return q.full === q.core ? 2 : 1;
}
