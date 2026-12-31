// Records the upstream answers for the test cases into test/fixtures/recorded.json (URL → body).
import { writeFileSync } from "node:fs";

import { lookup } from "../src/registry.js";

const recorded: Record<string, string> = {};
const real = globalThis.fetch;
globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
  const res = await real(input, init);
  const body = await res.text();
  if (res.ok) recorded[String(input)] = body;
  return new Response(body, { status: res.status });
}) as typeof fetch;

export const CASES: [string, string][] = [
  ["Equinor ASA", "Norway"], ["923609016", "NO"], ["Danone", "France"], ["Nokia Oyj", "Finland"],
  ["Apple Inc.", "US"], ["HWUPKR0MPOU8FGXBT394", ""], ["00445790", "GB"], ["Siemens AG", "Germany"],
  ["Wirecard AG", "Germany"], ["Credit Suisse Group AG", ""], ["Theranos", "US"], ["Zzyzx Nonexistent Widgets Ltd", ""],
];
for (const [company, jurisdiction] of CASES) {
  const a = await lookup({ company, jurisdiction }).catch((e: Error) => ({ error: e.message }));
  console.log(company, "→", "active" in a ? a.active : a.error);
}
writeFileSync(new URL("../test/fixtures/recorded.json", import.meta.url), JSON.stringify(recorded));
console.log(Object.keys(recorded).length, "responses recorded");
