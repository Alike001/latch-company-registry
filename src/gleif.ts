// GLEIF: the Global Legal Entity Identifier index (CC0). Every entity with an LEI, in every jurisdiction.
import type { Jurisdiction } from "./jurisdiction.js";
import { getJson } from "./net.js";

const API = "https://api.gleif.org/api/v1";
const HOUR = 3600 * 1000;

export interface GleifRecord {
  lei: string;
  legalName: string;
  otherNames: string[];
  jurisdiction: string;
  country: string;
  category: string;
  status: "ACTIVE" | "INACTIVE" | string;
  registrationStatus: string;
  registeredAs: string | null;
  creationDate: string | null;
  address: string;
  lastUpdate: string | null;
  successor: string | null;
}

interface Raw {
  id: string;
  attributes: {
    entity: {
      legalName: { name: string };
      otherNames?: { name: string }[];
      transliteratedOtherNames?: { name: string }[];
      legalAddress: { addressLines: string[]; city: string; region: string | null; country: string; postalCode: string | null };
      jurisdiction: string | null;
      category: string | null;
      status: string;
      registeredAs: string | null;
      creationDate: string | null;
      successorEntity?: { lei: string | null; name: string | null };
    };
    registration: { status: string; lastUpdateDate: string | null };
  };
}

export function toRecord(r: Raw): GleifRecord {
  const e = r.attributes.entity;
  const a = e.legalAddress;
  return {
    lei: r.id,
    legalName: e.legalName.name,
    otherNames: [...(e.otherNames ?? []), ...(e.transliteratedOtherNames ?? [])].map((n) => n.name),
    jurisdiction: e.jurisdiction ?? a.country,
    country: a.country,
    category: e.category ?? "GENERAL",
    status: e.status,
    registrationStatus: r.attributes.registration.status,
    registeredAs: e.registeredAs,
    creationDate: e.creationDate ? e.creationDate.slice(0, 10) : null,
    address: [...a.addressLines, [a.postalCode, a.city].filter(Boolean).join(" "), a.country].filter(Boolean).join(", "),
    lastUpdate: r.attributes.registration.lastUpdateDate?.slice(0, 10) ?? null,
    successor: e.successorEntity?.lei ?? null,
  };
}

function where(j: Jurisdiction | null): string {
  if (!j?.country) return "";
  return j.subdivision ? `&filter[entity.jurisdiction]=${j.subdivision}` : `&filter[entity.legalAddress.country]=${j.country}`;
}

async function list(query: string): Promise<GleifRecord[]> {
  const body = await getJson<{ data: Raw[] }>(`${API}/lei-records?${query}&page[size]=50`, HOUR, 9000);
  return body.data.map(toRecord);
}

export async function byLei(lei: string): Promise<GleifRecord | null> {
  try {
    const body = await getJson<{ data: Raw }>(`${API}/lei-records/${lei}`, HOUR, 9000);
    return toRecord(body.data);
  } catch (error) {
    if (/HTTP 404/.test(String((error as Error).message))) return null;
    throw error;
  }
}

/** Entities registered under a national company number, in the given country. */
export function byRegisteredAs(id: string, j: Jurisdiction | null): Promise<GleifRecord[]> {
  return list(`filter[entity.registeredAs]=${encodeURIComponent(id)}${where(j)}`);
}

/** Candidates for a name: by any of its names as written, and by its legal name starting with the core name. */
export async function byName(name: string, core: string, j: Jurisdiction | null): Promise<GleifRecord[]> {
  const queries = [`filter[entity.names]=${encodeURIComponent(name)}${where(j)}`];
  if (core && core !== name.toLowerCase()) queries.push(`filter[entity.legalName]=${encodeURIComponent(core)}${where(j)}`);
  const results = await Promise.all(queries.map(list));
  const seen = new Map<string, GleifRecord>();
  for (const r of results.flat()) seen.set(r.lei, r);
  return [...seen.values()];
}
