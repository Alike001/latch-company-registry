# Latch Company Registry

A Telegraph Miner for `CORPORATE_REGISTRY_LOOKUP_GENERAL`. It answers whether a company is registered and active, and names the register that decided.

```
GET https://latch-company-registry.vercel.app/company?company=Wirecard%20AG&jurisdiction=Germany
```

```json
{
  "legal_name": "Wirecard AG",
  "registration_id": "529900A8LX4KL0YUTH71",
  "registration_id_kind": "LEI",
  "active": false,
  "status_detail": "GLEIF entity status ACTIVE as last reported, LEI LAPSED; Wikidata: dissolved 2020-09-03",
  "jurisdiction": "DE",
  "registered_address": "Einsteinring 35, 85609 Aschheim, DE",
  "lei_status": "LAPSED",
  "answer": "No: Wirecard AG (LEI 529900A8LX4KL0YUTH71, Germany, registered there as HRB 169227) is not active. GLEIF still shows the status it last reported (ACTIVE), but its LEI is LAPSED and Wikidata records it dissolved on 2020-09-03 (Q587325). …"
}
```

## Who decides

1. **A national register, where one publishes its data openly and the company is registered there:**

   | Country | Register | "Active" means | Licence |
   | --- | --- | --- | --- |
   | Norway | Brønnøysund Register Centre (Enhetsregisteret) | not deleted, not bankrupt, not being wound up or compulsorily dissolved | NLOD 2.0 |
   | France | INSEE Sirene, through recherche-entreprises.api.gouv.fr | état administratif A (not ceased) | Licence Ouverte 2.0 |
   | Finland | Finnish Patent and Registration Office (YTJ) | not deregistered, not bankrupt, not in liquidation | CC BY 4.0 |

   The LEI that GLEIF holds for the same registry number is added beside it.
2. **GLEIF** ([CC0](https://www.gleif.org/en/meta/lei-data-terms-of-use)) everywhere else. It covers every legal entity that holds an LEI, in every jurisdiction. `active` is GLEIF's entity status. The LEI's registration status (ISSUED, LAPSED, RETIRED) is reported separately, because a lapsed LEI means the entity stopped paying for it, not that it closed.
3. **Wikidata ([CC0](https://www.wikidata.org/wiki/Wikidata:Licensing)) checks a lapsed LEI.** GLEIF keeps the status an entity last reported, so Wirecard, Lehman Brothers Holdings and FTX Trading all still show as ACTIVE there. Where the LEI is no longer renewed and Wikidata records the entity as dissolved (P576, matched by LEI through P1278), the answer is `active: false` and names both sources. When the LEI is current, GLEIF's status stands, and any Wikidata dissolution is only mentioned.
4. **Short and common names through Wikidata.** `BMW AG` is legally `Bayerische Motoren Werke Aktiengesellschaft`. If GLEIF finds no match by name, Wikidata's labels and aliases may give exactly one LEI, which GLEIF then answers for. The answer says the company was found this way. DUPLICATE and ANNULLED LEIs are second or mistaken records of an entity, so they are never counted as a separate company.
5. **Wikidata for well-known companies without an LEI** (Theranos, Enron, Arthur Andersen). If Wikidata records exactly one business by that name as dissolved, the answer is `active: false`, labelled as coming from Wikidata rather than a company register. No record proves nothing, so a name found nowhere gets `404`.

## Finding the company

- **By LEI** (20 characters), **by national number** (organisasjonsnummer, SIREN, Finnish Business ID, or the number GLEIF records with a jurisdiction, such as UK `00445790`), or **by name**.
- **Names** are compared by their core name and their legal form separately. `Siemens AG` matches `Siemens Aktiengesellschaft`, and `Apple Inc.` matches `APPLE INCORPORATED`. Transliterated and former names count, so `Toyota Motor Corporation` finds トヨタ自動車株式会社.
- **Several entities with the best match:** if they all have the same standing, the most likely one is answered and `other_matches` says how many others share the name. If their standing differs, the request is refused with `422` and the candidates are listed, so you can give a jurisdiction or a number.
- **Jurisdiction:** a country name or ISO code, a US state or a Canadian province (`Delaware` becomes `US-DE`). Intl also names old codes (DD "Germany", FX "France", UK "United Kingdom"); these are excluded so they don't swallow the real ones.

## Run it

```
npm ci
npm test                          # offline, on answers recorded 2026-12-31
npx tsx scripts/record-fixtures.mts   # re-record them
npm run serve                     # http://localhost:3000/company?company=Equinor%20ASA&jurisdiction=NO
```

Each request and answer is logged as one JSON line, so a validation run can be checked afterwards.

MIT licence.

## On Telegraph

- **Miner 7887** on the Telegraph network (Ethereum Sepolia testnet), floor price $0.01 test USDC.
- Live endpoint: [https://latch-company-registry.vercel.app/company](https://latch-company-registry.vercel.app/company), hosted on Vercel.
- Validation by Telegraph's own validator:
  - `CORPORATE_REGISTRY_LOOKUP_GENERAL`: **Approved**, passed 3 of 4 graded questions; needed 3 (2026-12-31 06:15 UTC).
  Check it yourself: `curl https://devnode.telegraphprotocol.com/api/miners/7887/validation`
- Bought through Telegraph MCP: receipt `0xec2a6aae…af246f`, recorded in [`evidence/part2-mcp/2026-12-31T07-15-45-260Z-miners-paid.json`](https://github.com/Alike001/latch/blob/main/evidence/part2-mcp/2026-12-31T07-15-45-260Z-miners-paid.json).
- Part of [Latch](https://github.com/Alike001/latch), Telegraph Season II Part 2. The demo video and every Miner's results are in [`docs/PART2_SUBMISSION.md`](https://github.com/Alike001/latch/blob/main/docs/PART2_SUBMISSION.md).

