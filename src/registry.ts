// Is a company registered and active? The national register decides where one is read (Norway, France, Finland);
// elsewhere GLEIF does. A name that fits several entities with different standing is refused, not guessed.
import { byLei, byName, byRegisteredAs, type GleifRecord } from "./gleif.js";
import { countryName, type Jurisdiction, parseJurisdiction } from "./jurisdiction.js";
import { nameKey, nameScore } from "./names.js";
import { national, type NationalRecord, REGISTERS } from "./national.js";
import { RegistryError } from "./net.js";
import { type Dissolution, dissolvedByLei, dissolvedByName, leiByName } from "./wikidata.js";

export interface Answer {
  legal_name: string;
  registration_id: string;
  registration_id_kind: string;
  active: boolean;
  status_detail: string;
  jurisdiction: string;
  registered_address: string | null;
  incorporated: string | null;
  lei: string | null;
  lei_status: string | null;
  source: string;
  source_url: string;
  other_matches: number;
  answer: string;
  checked_at: string;
}

const LEI = /^[A-Z0-9]{18}[0-9]{2}$/;

/** A registry number rather than a name: digits, or letters with digits and no spaces beyond a prefix (HRB 6684). */
export function looksLikeId(s: string): boolean {
  const t = s.trim();
  return /\d/.test(t) && /^[A-Z]{0,4}[\s-]?[A-Z0-9\-/.]+$/i.test(t) && !/[a-z]{4,}/i.test(t.replace(/^[A-Z]{1,4}\s/i, ""));
}

interface Candidate<T> {
  rec: T;
  score: number;
}

/** The best candidates by name: the highest score, then the most likely in each tier. */
function pick<T>(query: string, recs: T[], names: (r: T) => string[]): Candidate<T>[] {
  const q = nameKey(query);
  const noForm = q.full === q.core;
  return recs
    .map((rec) => {
      let score = Math.max(0, ...names(rec).map((n) => nameScore(query, n)));
      if (noForm && score > 0) score = 2; // "Tesla" fits "TESLA" and "Tesla, Inc." equally
      return { rec, score };
    })
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score);
}

function gleifRank(r: GleifRecord, j: Jurisdiction | null): number {
  return (
    (r.status === "ACTIVE" ? 8 : 0) +
    (r.registrationStatus === "ISSUED" ? 4 : 0) +
    (r.category !== "BRANCH" && r.category !== "FUND" ? 2 : 0) +
    (j?.country && (r.jurisdiction === j.subdivision || r.country === j.country) ? 1 : 0)
  );
}

/** Wikidata's dissolution date for this LEI, if it records one; a failure is treated as no record. */
const dissolution = (lei: string) => dissolvedByLei(lei).catch(() => null);

function gleifAnswer(r: GleifRecord, others: number, j: Jurisdiction | null, now: Date, wd: Dissolution | null = null): Answer {
  // GLEIF keeps the status an entity last reported. With its LEI no longer renewed and Wikidata recording it
  // dissolved, the entity is not taken as active.
  const lapsedAndDissolved = r.status === "ACTIVE" && r.registrationStatus !== "ISSUED" && !!wd;
  const active = r.status === "ACTIVE" && !lapsedAndDissolved;
  const where = r.jurisdiction.includes("-") ? `${r.jurisdiction} (${countryName(r.country)})` : countryName(r.jurisdiction);
  const regNo = r.registeredAs ? `, registered there as ${r.registeredAs}` : "";
  const lapsed = r.registrationStatus === "LAPSED" && !lapsedAndDissolved ? " Its LEI has lapsed (not renewed), which by itself says nothing about the company's standing; the status is as last reported to GLEIF." : "";
  const head = lapsedAndDissolved
    ? `No: ${r.legalName} (LEI ${r.lei}, ${where}${regNo}) is not active. GLEIF still shows the status it last reported (ACTIVE), but its LEI is ${r.registrationStatus} and Wikidata records it dissolved on ${wd!.dissolved} (${wd!.item}).`
    : `${active ? "Yes" : "No"}: ${r.legalName} (LEI ${r.lei}) is ${active ? "an active" : "an inactive"} legal entity in ${where}${regNo}, according to GLEIF.`;
  const parts = [
    head,
    r.creationDate ? `Created ${r.creationDate}; legal address ${r.address}.` : `Legal address ${r.address}.`,
    `LEI registration ${r.registrationStatus}${r.lastUpdate ? `, last updated ${r.lastUpdate}` : ""}.${lapsed}`,
  ];
  if (!active && r.successor) parts.push(`Its successor entity is LEI ${r.successor}.`);
  if (wd && !lapsedAndDissolved && r.status === "ACTIVE") parts.push(`Wikidata records a dissolution on ${wd.dissolved} (${wd.item}), but the LEI is current, so GLEIF's status stands.`);
  if (others) parts.push(`${others} other registered ${others === 1 ? "entity has" : "entities have"} the same name with the same standing${j ? "" : "; give a jurisdiction to narrow it"}.`);
  return {
    legal_name: r.legalName,
    registration_id: r.lei,
    registration_id_kind: "LEI",
    active,
    status_detail: lapsedAndDissolved ? `GLEIF entity status ACTIVE as last reported, LEI ${r.registrationStatus}; Wikidata: dissolved ${wd!.dissolved}` : `GLEIF entity status ${r.status}`,
    jurisdiction: r.jurisdiction,
    registered_address: r.address,
    incorporated: r.creationDate,
    lei: r.lei,
    lei_status: r.registrationStatus,
    source: wd ? "GLEIF (Global Legal Entity Identifier Foundation), CC0; Wikidata, CC0" : "GLEIF (Global Legal Entity Identifier Foundation), CC0",
    source_url: `https://search.gleif.org/#/record/${r.lei}`,
    other_matches: others,
    answer: parts.join(" "),
    checked_at: now.toISOString(),
  };
}

function nationalAnswer(r: NationalRecord, country: string, others: number, lei: GleifRecord | null, now: Date): Answer {
  const parts = [
    `${r.active ? "Yes" : "No"}: ${r.legalName} (${r.idKind} ${r.id}) is registered in ${countryName(country)} and ${r.active ? "active" : "not active"}: ${r.statusDetail}, according to the ${r.register}.`,
  ];
  const facts = [r.incorporated ? `Founded ${r.incorporated}` : null, r.address ? `registered address ${r.address}` : null].filter(Boolean);
  if (facts.length) parts.push(`${facts.join("; ")}.`);
  if (lei) parts.push(`GLEIF has its LEI ${lei.lei} as ${lei.status}, registration ${lei.registrationStatus}.`);
  if (others) parts.push(`${others} other registered ${others === 1 ? "entity has" : "entities have"} the same name with the same standing.`);
  return {
    legal_name: r.legalName,
    registration_id: r.id,
    registration_id_kind: r.idKind,
    active: r.active,
    status_detail: r.statusDetail,
    jurisdiction: country,
    registered_address: r.address,
    incorporated: r.incorporated,
    lei: lei?.lei ?? null,
    lei_status: lei ? lei.registrationStatus : null,
    source: r.register,
    source_url: r.url,
    other_matches: others,
    answer: parts.join(" "),
    checked_at: now.toISOString(),
  };
}

function wikidataAnswer(company: string, w: { item: string; label: string; dissolved: string; country: string | null }, now: Date): Answer {
  const where = w.country ? ` in ${countryName(w.country)}` : "";
  return {
    legal_name: w.label,
    registration_id: w.item,
    registration_id_kind: "Wikidata item",
    active: false,
    status_detail: `dissolved ${w.dissolved} (Wikidata)`,
    jurisdiction: w.country ?? "",
    registered_address: null,
    incorporated: null,
    lei: null,
    lei_status: null,
    source: "Wikidata, CC0 (not in GLEIF)",
    source_url: `https://www.wikidata.org/wiki/${w.item}`,
    other_matches: 0,
    answer:
      `No: ${w.label}${where} is not active. Wikidata records the business as dissolved on ${w.dissolved} (${w.item}), ` +
      `and GLEIF holds no LEI for "${company}". This is from Wikidata, not from a company register.`,
    checked_at: now.toISOString(),
  };
}

/** Of the tied best candidates: refuse when their standing differs, otherwise the first and a count of the rest. */
function settle<T>(company: string, best: Candidate<T>[], active: (r: T) => boolean, label: (r: T) => string): { rec: T; others: number } {
  const top = best.filter((c) => c.score === best[0].score);
  const states = new Set(top.map((c) => active(c.rec)));
  if (states.size > 1) {
    const list = top.slice(0, 4).map((c) => label(c.rec)).join("; ");
    throw new RegistryError(422, "ambiguous_company", `"${company}" fits ${top.length} registered entities that are not all active: ${list}. Give the jurisdiction or the registry number.`);
  }
  return { rec: top[0].rec, others: top.length - 1 };
}

export async function lookup(params: { company: string; jurisdiction?: string }, now = new Date()): Promise<Answer> {
  const company = params.company.trim().replace(/\s+/g, " ");
  if (!company) throw new RegistryError(400, "company_required", "Give company=, a name or a registry identifier.");
  const j = parseJurisdiction(params.jurisdiction);
  if (j && !j.country) throw new RegistryError(422, "jurisdiction_not_recognised", `"${params.jurisdiction}" is not a country, US state or Canadian province.`);

  // An LEI names one entity anywhere.
  const compact = company.replace(/\s/g, "").toUpperCase();
  if (LEI.test(compact)) {
    const r = await byLei(compact);
    if (!r) throw new RegistryError(404, "lei_not_found", `GLEIF has no record for LEI ${compact}.`);
    const nat = REGISTERS[r.country] && r.registeredAs ? await national(r.country, r.registeredAs).catch(() => null) : null;
    if (nat && nat.length === 1) return nationalAnswer(nat[0], r.country, 0, r, now);
    return gleifAnswer(r, 0, j, now, await dissolution(r.lei));
  }

  // The national register, where one is read.
  if (j && REGISTERS[j.country]) {
    const recs = await national(j.country, company);
    if (recs) {
      const reg = REGISTERS[j.country];
      const byId = reg.idPattern.test(company.replace(/\s/g, ""));
      const best = byId ? recs.map((rec) => ({ rec, score: 3 })) : pick(company, recs, (r) => [r.legalName]);
      if (!best.length) throw new RegistryError(404, "company_not_found", `The ${reg.name} has no company named "${company}".`);
      const { rec, others } = settle(company, best, (r) => r.active, (r) => `${r.legalName} (${r.idKind} ${r.id}, ${r.active ? "active" : r.statusDetail})`);
      const lei = await byRegisteredAs(rec.id, j)
        .then((l) => l.find((x) => x.registeredAs?.replace(/\s/g, "") === rec.id) ?? null)
        .catch(() => null);
      return nationalAnswer(rec, j.country, others, lei, now);
    }
  }

  // GLEIF, by registry number in a jurisdiction, or by name.
  if (j && looksLikeId(company)) {
    const recs = (await byRegisteredAs(company, j)).filter((r) => r.registrationStatus !== "DUPLICATE" && r.registrationStatus !== "ANNULLED");
    if (recs.length) {
      recs.sort((a, b) => gleifRank(b, j) - gleifRank(a, j));
      return gleifAnswer(recs[0], 0, j, now, await dissolution(recs[0].lei));
    }
  }
  // A DUPLICATE or ANNULLED LEI is a second or mistaken record of an entity, not another entity.
  const recs = (await byName(company, nameKey(company).core, j)).filter((r) => r.registrationStatus !== "DUPLICATE" && r.registrationStatus !== "ANNULLED");
  const best = pick(company, recs, (r) => [r.legalName, ...r.otherNames]);
  if (!best.length) {
    const where = j ? ` in ${j.name}` : "";
    // Known by a short or common name (BMW): Wikidata may give its LEI, which GLEIF then answers for.
    const lei = await leiByName(company, j?.country ?? null).catch(() => null);
    const viaWikidata = lei ? await byLei(lei).catch(() => null) : null;
    if (viaWikidata && (!j?.country || viaWikidata.country === j.country)) {
      const a = gleifAnswer(viaWikidata, 0, j, now, await dissolution(viaWikidata.lei));
      return { ...a, answer: `${a.answer} Found by the name "${company}" through Wikidata, which gives this LEI.` };
    }
    // Not in GLEIF: a well-known company may be recorded as dissolved in Wikidata. Only that is an answer.
    const gone = await dissolvedByName(company, j?.country ?? null).catch(() => null);
    if (gone) return wikidataAnswer(company, gone, now);
    throw new RegistryError(404, "company_not_found", `No legal entity named "${company}"${where} is in GLEIF, which covers entities that hold an LEI, and Wikidata records no dissolved business by that name.`);
  }
  best.sort((a, b) => b.score - a.score || gleifRank(b.rec, j) - gleifRank(a.rec, j));
  const { rec, others } = settle(company, best, (r) => r.status === "ACTIVE", (r) => `${r.legalName} (LEI ${r.lei}, ${r.jurisdiction}, ${r.status})`);
  return gleifAnswer(rec, others, j, now, await dissolution(rec.lei));
}
