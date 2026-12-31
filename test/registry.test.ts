// Offline tests: GLEIF, Brønnøysund, Sirene, PRH and Wikidata answers recorded on 2026-12-31
// (scripts/record-fixtures.mts), replayed by URL.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { parseJurisdiction } from "../src/jurisdiction.js";
import { nameKey, nameScore } from "../src/names.js";
import { fromBrreg, fromPrh, fromSirene } from "../src/national.js";
import { looksLikeId } from "../src/registry.js";
import { labelVariants } from "../src/wikidata.js";

const recorded = JSON.parse(readFileSync(new URL("./fixtures/recorded.json", import.meta.url), "utf8")) as Record<string, string>;
const NOW = new Date("2026-12-31T07:00:00Z");

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL) => {
      const body = recorded[String(input)];
      if (body === undefined) return new Response("not found", { status: 404 });
      return new Response(body, { status: 200 });
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

async function ask(company: string, jurisdiction = "") {
  const { lookup } = await import("../src/registry.js");
  return lookup({ company, jurisdiction }, NOW);
}

describe("national registers decide where they are read", () => {
  it("Norway by name and by organisation number", async () => {
    for (const [c, j] of [["Equinor ASA", "Norway"], ["923609016", "NO"]]) {
      const a = await ask(c, j);
      expect(a).toMatchObject({ legal_name: "EQUINOR ASA", registration_id: "923609016", registration_id_kind: "organisasjonsnummer", active: true, jurisdiction: "NO", incorporated: "1972-09-18" });
      expect(a.answer).toMatch(/^Yes: EQUINOR ASA \(organisasjonsnummer 923609016\) is registered in Norway and active/);
    }
  });
  it("France, with the LEI GLEIF holds for the same SIREN", async () => {
    const a = await ask("Danone", "France");
    expect(a).toMatchObject({ legal_name: "DANONE", registration_id: "552032534", active: true, lei_status: "ISSUED" });
    expect(a.lei).toBe("969500KMUQ2B6CBAF162");
  });
  it("Finland", async () => {
    const a = await ask("Nokia Oyj", "Finland");
    expect(a).toMatchObject({ registration_id: "0112038-9", registration_id_kind: "Business ID", active: true, incorporated: "1896-12-19" });
  });
});

describe("GLEIF everywhere else", () => {
  it("finds a company by name, LEI or national number", async () => {
    expect(await ask("Apple Inc.", "US")).toMatchObject({ registration_id: "HWUPKR0MPOU8FGXBT394", active: true, jurisdiction: "US-CA" });
    expect((await ask("HWUPKR0MPOU8FGXBT394")).legal_name).toBe("Apple Inc.");
    expect(await ask("00445790", "GB")).toMatchObject({ legal_name: "TESCO PLC", active: true });
  });
  it("matches a short legal form to the long one (AG = Aktiengesellschaft)", async () => {
    expect((await ask("Siemens AG", "Germany")).legal_name).toBe("Siemens Aktiengesellschaft");
  });
  it("reports an inactive entity and its successor", async () => {
    const a = await ask("Credit Suisse Group AG");
    expect(a).toMatchObject({ active: false, lei_status: "RETIRED" });
    expect(a.answer).toContain("Its successor entity is LEI 549300SZJ9VS8SGXAN81.");
  });
  it("does not take a lapsed LEI's last-reported ACTIVE as active when Wikidata records a dissolution", async () => {
    const a = await ask("Wirecard AG", "Germany");
    expect(a).toMatchObject({ active: false, lei_status: "LAPSED" });
    expect(a.answer).toContain("GLEIF still shows the status it last reported (ACTIVE), but its LEI is LAPSED and Wikidata records it dissolved on 2020-09-03");
  });
});

describe("not in GLEIF", () => {
  it("answers No for a business Wikidata records as dissolved, and says the source", async () => {
    const a = await ask("Theranos", "US");
    expect(a).toMatchObject({ active: false, registration_id_kind: "Wikidata item", source: "Wikidata, CC0 (not in GLEIF)" });
    expect(a.answer).toContain("dissolved on 2018-09-01");
  });
  it("refuses a name it cannot find instead of guessing", async () => {
    await expect(ask("Zzyzx Nonexistent Widgets Ltd")).rejects.toMatchObject({ status: 404, code: "company_not_found" });
  });
  it("refuses an unknown jurisdiction and an empty company", async () => {
    await expect(ask("Apple Inc.", "Atlantis")).rejects.toMatchObject({ status: 422, code: "jurisdiction_not_recognised" });
    await expect(ask("  ")).rejects.toMatchObject({ status: 400, code: "company_required" });
  });
});

describe("parsing", () => {
  it("normalizes legal forms", () => {
    expect(nameKey("SIEMENS AKTIENGESELLSCHAFT")).toEqual({ full: "siemens ag", core: "siemens" });
    expect(nameKey("Apple Inc.")).toEqual(nameKey("APPLE INCORPORATED"));
    expect(nameKey("Nokia Julkinen Osakeyhtiö").full).toBe("nokia oyj");
    expect(nameScore("Siemens AG", "Siemens Aktiengesellschaft")).toBe(3);
    expect(nameScore("Tesla", "Tesla, Inc.")).toBe(2);
    expect(nameScore("Siemens AG", "Siemens Energy AG")).toBe(0);
  });
  it("reads jurisdictions, including names Intl gives to old codes", () => {
    expect(parseJurisdiction("Germany")?.country).toBe("DE"); // not DD
    expect(parseJurisdiction("France")?.country).toBe("FR"); // not FX
    expect(parseJurisdiction("United Kingdom")?.country).toBe("GB"); // not UK
    expect(parseJurisdiction("England and Wales")?.country).toBe("GB");
    expect(parseJurisdiction("Delaware")).toMatchObject({ country: "US", subdivision: "US-DE" });
    expect(parseJurisdiction("Myanmar")?.country).toBe("MM");
    expect(parseJurisdiction("")).toBeNull();
  });
  it("tells registry numbers from names", () => {
    expect(looksLikeId("00445790")).toBe(true);
    expect(looksLikeId("HRB 6684")).toBe(true);
    expect(looksLikeId("Apple Inc.")).toBe(false);
    expect(looksLikeId("3M Company")).toBe(false);
  });
  it("reads national status flags", () => {
    expect(fromBrreg({ organisasjonsnummer: "1", navn: "X AS", konkurs: true }).active).toBe(false);
    expect(fromSirene({ siren: "1", nom_complet: "X", nom_raison_sociale: "X", etat_administratif: "C", date_creation: null, date_fermeture: "2020-01-01" })).toMatchObject({ active: false, statusDetail: "ceased (état administratif C, 2020-01-01)" });
    const prh = { businessId: { value: "1-1" }, names: [{ name: "X Oy", type: "1", endDate: null }], tradeRegisterStatus: "1", registrationDate: null, endDate: null };
    expect(fromPrh(prh).active).toBe(true);
    expect(fromPrh({ ...prh, companySituations: [{ type: "KONK" }] }).active).toBe(false);
    expect(fromPrh({ ...prh, tradeRegisterStatus: "4", endDate: "2022-08-31" }).statusDetail).toBe("deregistered on 2022-08-31");
  });
  it("tries a name with and without its legal form in Wikidata", () => {
    expect(labelVariants("Enron Corp")).toEqual(["Enron Corp", "Enron"]);
  });
});
