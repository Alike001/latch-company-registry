// Wikidata (CC0), read by LEI (property P1278): whether the entity is recorded as dissolved (P576), and when.
// Used to check GLEIF where an LEI has lapsed, since GLEIF keeps the status the entity last reported.
import { getJson } from "./net.js";

const HOUR = 3600 * 1000;

export interface Dissolution {
  item: string;
  label: string;
  dissolved: string; // YYYY-MM-DD
}

export function parseDissolution(body: { results: { bindings: Record<string, { value: string }>[] } }): Dissolution | null {
  for (const b of body.results.bindings) {
    if (b.dissolved?.value) {
      return { item: b.item.value.replace("http://www.wikidata.org/entity/", ""), label: b.itemLabel?.value ?? "", dissolved: b.dissolved.value.slice(0, 10) };
    }
  }
  return null;
}

export async function dissolvedByLei(lei: string): Promise<Dissolution | null> {
  const query = `SELECT ?item ?itemLabel ?dissolved WHERE { ?item wdt:P1278 "${lei}" . OPTIONAL { ?item wdt:P576 ?dissolved } SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }`;
  const url = `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(query)}`;
  return parseDissolution(await getJson(url, HOUR, 6000));
}

export interface DissolvedCompany extends Dissolution {
  country: string | null;
}

/** "Enron Corp" → ["Enron Corp", "Enron"]: the name as written and without its legal form, case kept. */
export function labelVariants(name: string): string[] {
  const core = name
    .replace(/[,.]?\s+(inc|incorporated|corp|corporation|co|company|ltd|limited|llc|plc|ag|gmbh|sa|nv|bv|se|holdings?)\.?$/i, "")
    .trim();
  return [...new Set([name.trim(), core].filter(Boolean))];
}

/**
 * A business that Wikidata records as dissolved, by its English label. Used only for a name GLEIF does not hold:
 * a dissolution is evidence the company is not active; no record proves nothing, so it gives no answer.
 */
export async function dissolvedByName(name: string, country: string | null): Promise<DissolvedCompany | null> {
  const values = labelVariants(name)
    .map((v) => `${JSON.stringify(v)}@en`)
    .join(" ");
  const query =
    `SELECT ?item ?itemLabel ?dissolved ?country WHERE { VALUES ?name { ${values} } ?item rdfs:label ?name ; wdt:P576 ?dissolved . ` +
    `?item wdt:P31/wdt:P279* wd:Q4830453 . OPTIONAL { ?item wdt:P17 ?c . ?c wdt:P297 ?country } ` +
    `SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } } LIMIT 10`;
  const body = await getJson<{ results: { bindings: Record<string, { value: string }>[] } }>(
    `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(query)}`,
    HOUR,
    8000,
  );
  const rows = body.results.bindings.filter((b) => !country || !b.country || b.country.value === country);
  const ids = new Set(rows.map((b) => b.item.value));
  if (ids.size !== 1) return null; // none, or several different businesses: not one company
  const b = rows[0];
  return {
    item: b.item.value.replace("http://www.wikidata.org/entity/", ""),
    label: b.itemLabel?.value ?? name,
    dissolved: b.dissolved.value.slice(0, 10),
    country: rows.find((r) => r.country)?.country.value ?? null,
  };
}

/**
 * The LEI Wikidata gives for a company known by a short or common name (BMW, Meta Platforms), by English label or
 * alias. Only one distinct LEI counts; several mean the name is not one company.
 */
export async function leiByName(name: string, country: string | null): Promise<string | null> {
  const values = labelVariants(name)
    .map((v) => `${JSON.stringify(v)}@en`)
    .join(" ");
  const query =
    `SELECT DISTINCT ?lei ?country WHERE { VALUES ?name { ${values} } ?item rdfs:label|skos:altLabel ?name ; wdt:P1278 ?lei . ` +
    `OPTIONAL { ?item wdt:P17 ?c . ?c wdt:P297 ?country } } LIMIT 10`;
  const body = await getJson<{ results: { bindings: Record<string, { value: string }>[] } }>(
    `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(query)}`,
    HOUR,
    8000,
  );
  const rows = body.results.bindings.filter((b) => !country || !b.country || b.country.value === country);
  const leis = new Set(rows.map((b) => b.lei.value));
  return leis.size === 1 ? [...leis][0] : null;
}
