// National business registers that publish their data openly, read where the company is registered:
// Norway (Brønnøysund Register Centre, NLOD 2.0), France (Sirene via recherche-entreprises.api.gouv.fr,
// Licence Ouverte 2.0) and Finland (PRH / YTJ, CC BY 4.0).
import { getJson } from "./net.js";

const HOUR = 3600 * 1000;

export interface NationalRecord {
  register: string;
  id: string;
  idKind: string;
  legalName: string;
  active: boolean;
  statusDetail: string;
  address: string | null;
  incorporated: string | null;
  url: string;
}

export const REGISTERS: Record<string, { name: string; idKind: string; idPattern: RegExp }> = {
  NO: { name: "Brønnøysund Register Centre (Enhetsregisteret)", idKind: "organisasjonsnummer", idPattern: /^\d{9}$/ },
  FR: { name: "INSEE Sirene (recherche-entreprises.api.gouv.fr)", idKind: "SIREN", idPattern: /^\d{9}$/ },
  FI: { name: "Finnish Patent and Registration Office (YTJ)", idKind: "Business ID", idPattern: /^\d{7}-\d$/ },
};

// ---- Norway ----
interface Brreg {
  organisasjonsnummer: string;
  navn: string;
  organisasjonsform?: { kode: string; beskrivelse: string };
  konkurs?: boolean;
  underAvvikling?: boolean;
  underTvangsavviklingEllerTvangsopplosning?: boolean;
  slettedato?: string | null;
  stiftelsesdato?: string | null;
  registreringsdatoEnhetsregisteret?: string | null;
  forretningsadresse?: { adresse?: string[]; postnummer?: string; poststed?: string; land?: string } | null;
}

export function fromBrreg(b: Brreg): NationalRecord {
  const flags = [
    b.slettedato ? `deleted from the register on ${b.slettedato}` : null,
    b.konkurs ? "bankrupt (konkurs)" : null,
    b.underAvvikling ? "being wound up (under avvikling)" : null,
    b.underTvangsavviklingEllerTvangsopplosning ? "under compulsory dissolution" : null,
  ].filter((x): x is string => !!x);
  const a = b.forretningsadresse;
  return {
    register: REGISTERS.NO.name,
    id: b.organisasjonsnummer,
    idKind: REGISTERS.NO.idKind,
    legalName: b.navn,
    active: flags.length === 0,
    statusDetail: flags.length ? flags.join("; ") : "registered, not bankrupt, not being wound up",
    address: a ? [...(a.adresse ?? []), [a.postnummer, a.poststed].filter(Boolean).join(" "), a.land].filter(Boolean).join(", ") : null,
    incorporated: b.stiftelsesdato ?? b.registreringsdatoEnhetsregisteret ?? null,
    url: `https://data.brreg.no/enhetsregisteret/oppslag/enheter/${b.organisasjonsnummer}`,
  };
}

async function brregById(id: string): Promise<NationalRecord[]> {
  // A deleted unit answers 410 with its record, deletion date included.
  try {
    return [fromBrreg(await getJson<Brreg>(`https://data.brreg.no/enhetsregisteret/api/enheter/${id}`, HOUR))];
  } catch (error) {
    const m = String((error as Error).message);
    if (/HTTP 404/.test(m)) return [];
    if (/HTTP 410/.test(m)) return [{ ...fromBrreg({ organisasjonsnummer: id, navn: "", slettedato: "an unknown date" }), legalName: `organisation ${id}` }];
    throw error;
  }
}

async function brregByName(name: string): Promise<NationalRecord[]> {
  const body = await getJson<{ _embedded?: { enheter: Brreg[] } }>(
    `https://data.brreg.no/enhetsregisteret/api/enheter?navn=${encodeURIComponent(name)}&size=20`,
    HOUR,
  );
  return (body._embedded?.enheter ?? []).map(fromBrreg);
}

// ---- France ----
interface Sirene {
  siren: string;
  nom_complet: string;
  nom_raison_sociale: string | null;
  etat_administratif: string; // A active, C ceased
  date_creation: string | null;
  date_fermeture: string | null;
  siege?: { adresse?: string | null };
}

export function fromSirene(s: Sirene): NationalRecord {
  const ceased = s.etat_administratif !== "A";
  return {
    register: REGISTERS.FR.name,
    id: s.siren,
    idKind: REGISTERS.FR.idKind,
    legalName: s.nom_raison_sociale ?? s.nom_complet,
    active: !ceased,
    statusDetail: ceased ? `ceased (état administratif C${s.date_fermeture ? `, ${s.date_fermeture}` : ""})` : "active (état administratif A)",
    address: s.siege?.adresse ?? null,
    incorporated: s.date_creation,
    url: `https://annuaire-entreprises.data.gouv.fr/entreprise/${s.siren}`,
  };
}

async function sirene(q: string): Promise<NationalRecord[]> {
  const body = await getJson<{ results: Sirene[] }>(
    `https://recherche-entreprises.api.gouv.fr/search?q=${encodeURIComponent(q)}&per_page=20`,
    HOUR,
  );
  return body.results.map(fromSirene);
}

// ---- Finland ----
interface Prh {
  businessId: { value: string };
  names: { name: string; type: string; endDate: string | null }[];
  tradeRegisterStatus: string;
  registrationDate: string | null;
  endDate: string | null;
  companySituations?: { type: string; registrationDate?: string }[];
  addresses?: { type: number; street: string; buildingNumber: string; postCode: string; postOffices?: { city: string; languageCode: string }[] }[];
}

const SITUATIONS: Record<string, string> = { KONK: "bankrupt", SELTILA: "in liquidation", SANE: "in corporate restructuring" };

export function fromPrh(p: Prh): NationalRecord {
  const name = p.names.find((n) => n.type === "1" && !n.endDate)?.name ?? p.names[0]?.name ?? p.businessId.value;
  const situations = (p.companySituations ?? []).map((s) => SITUATIONS[s.type] ?? `situation ${s.type}`);
  const ended = !!p.endDate || p.tradeRegisterStatus === "4";
  const blocking = situations.filter((s) => s === "bankrupt" || s === "in liquidation");
  const visit = p.addresses?.find((a) => a.type === 1);
  const city = visit?.postOffices?.find((o) => o.languageCode === "1")?.city;
  return {
    register: REGISTERS.FI.name,
    id: p.businessId.value,
    idKind: REGISTERS.FI.idKind,
    legalName: name,
    active: !ended && blocking.length === 0,
    statusDetail: ended ? `deregistered${p.endDate ? ` on ${p.endDate}` : ""}` : situations.length ? situations.join("; ") : "registered",
    address: visit ? [`${visit.street} ${visit.buildingNumber}`.trim(), [visit.postCode, city].filter(Boolean).join(" "), "Finland"].filter(Boolean).join(", ") : null,
    incorporated: p.registrationDate,
    url: `https://tietopalvelu.ytj.fi/yritys/${p.businessId.value}`,
  };
}

async function prh(query: string): Promise<NationalRecord[]> {
  const body = await getJson<{ companies?: Prh[] }>(`https://avoindata.prh.fi/opendata-ytj-api/v3/companies?${query}`, HOUR);
  return (body.companies ?? []).map(fromPrh);
}

/** Records from the national register of a country, by its own identifier or by name; null if not covered. */
export async function national(country: string, company: string): Promise<NationalRecord[] | null> {
  const reg = REGISTERS[country];
  if (!reg) return null;
  const id = company.replace(/\s/g, "");
  const isId = reg.idPattern.test(id);
  if (country === "NO") return isId ? brregById(id) : brregByName(company);
  if (country === "FR") return sirene(isId ? id : company);
  return prh(isId ? `businessId=${id}` : `name=${encodeURIComponent(company)}`);
}

