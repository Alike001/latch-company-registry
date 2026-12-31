// Jurisdiction of registration: an ISO 3166 country, or a US state / Canadian province as GLEIF records it (US-DE).

export interface Jurisdiction {
  country: string; // ISO 3166-1 alpha-2
  subdivision: string | null; // ISO 3166-2, e.g. US-DE
  name: string;
}

const display = new Intl.DisplayNames(["en"], { type: "region" });

export function norm(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/^the /, "");
}

// Codes Intl names that are not current ISO 3166-1 countries; DD is also called "Germany", FX "France", UK "United Kingdom".
const LEGACY = new Set(["DD", "FX", "UK", "SU", "YU", "CS", "ZR", "TP", "BU", "YD", "NT", "EU", "EZ", "UN", "QO", "XA", "XB", "AN"]);
const COUNTRY_BY_NAME = new Map<string, string>();
for (let a = 65; a < 91; a++) {
  for (let b = 65; b < 91; b++) {
    const code = String.fromCharCode(a, b);
    const name = display.of(code);
    if (!name || name === code || LEGACY.has(code)) continue;
    // "Myanmar (Burma)" is also "Myanmar".
    for (const n of [name, name.replace(/\s*\(.*\)$/, "")]) if (!COUNTRY_BY_NAME.has(norm(n))) COUNTRY_BY_NAME.set(norm(n), code);
  }
}
const COUNTRY_ALIASES: Record<string, string> = {
  uk: "GB", "great britain": "GB", britain: "GB", england: "GB", "england and wales": "GB", scotland: "GB", wales: "GB",
  "northern ireland": "GB", usa: "US", "united states of america": "US", america: "US", "south korea": "KR", korea: "KR",
  "republic of korea": "KR", russia: "RU", "czech republic": "CZ", holland: "NL", "the netherlands": "NL", uae: "AE",
  "ivory coast": "CI", turkey: "TR", vietnam: "VN", "hong kong": "HK", macau: "MO", taiwan: "TW", swaziland: "SZ",
};

const US_STATES: Record<string, string> = {
  alabama: "AL", alaska: "AK", arizona: "AZ", arkansas: "AR", california: "CA", colorado: "CO", connecticut: "CT", delaware: "DE",
  florida: "FL", georgia: "GA", hawaii: "HI", idaho: "ID", illinois: "IL", indiana: "IN", iowa: "IA", kansas: "KS", kentucky: "KY",
  louisiana: "LA", maine: "ME", maryland: "MD", massachusetts: "MA", michigan: "MI", minnesota: "MN", mississippi: "MS",
  missouri: "MO", montana: "MT", nebraska: "NE", nevada: "NV", "new hampshire": "NH", "new jersey": "NJ", "new mexico": "NM",
  "new york": "NY", "north carolina": "NC", "north dakota": "ND", ohio: "OH", oklahoma: "OK", oregon: "OR", pennsylvania: "PA",
  "rhode island": "RI", "south carolina": "SC", "south dakota": "SD", tennessee: "TN", texas: "TX", utah: "UT", vermont: "VT",
  virginia: "VA", washington: "WA", "west virginia": "WV", wisconsin: "WI", wyoming: "WY", "district of columbia": "DC",
};

const CA_PROVINCES: Record<string, string> = {
  ontario: "ON", quebec: "QC", "british columbia": "BC", alberta: "AB", manitoba: "MB", saskatchewan: "SK", "nova scotia": "NS",
  "new brunswick": "NB", "newfoundland and labrador": "NL", "prince edward island": "PE", yukon: "YT", nunavut: "NU",
  "northwest territories": "NT",
};

function country(code: string): Jurisdiction {
  return { country: code, subdivision: null, name: display.of(code) ?? code };
}

/** "Germany", "DE", "DEU"-style names, "Delaware", "US-DE", "Ontario"; null when none was given. */
export function parseJurisdiction(input: string | undefined): Jurisdiction | null {
  const raw = (input ?? "").trim();
  if (!raw) return null;
  const upper = raw.toUpperCase();
  const sub = /^([A-Z]{2})-([A-Z0-9]{1,3})$/.exec(upper);
  if (sub && display.of(sub[1]) !== sub[1]) return { country: sub[1], subdivision: upper, name: `${upper} (${display.of(sub[1])})` };
  if (/^[A-Z]{2}$/.test(upper) && !LEGACY.has(upper) && display.of(upper) !== upper) return country(upper);
  const key = norm(raw).replace(/^(state of|province of|commonwealth of) /, "").replace(/ (usa|us|united states)$/, "").trim();
  if (US_STATES[key]) return { country: "US", subdivision: `US-${US_STATES[key]}`, name: `${raw.trim()} (United States)` };
  if (CA_PROVINCES[key]) return { country: "CA", subdivision: `CA-${CA_PROVINCES[key]}`, name: `${raw.trim()} (Canada)` };
  const code = COUNTRY_ALIASES[norm(raw)] ?? COUNTRY_BY_NAME.get(norm(raw));
  if (code) return country(code);
  return { country: "", subdivision: null, name: raw };
}

export const countryName = (code: string) => display.of(code) ?? code;
