import type { IncomingMessage, ServerResponse } from "node:http";

import { lookup } from "./registry.js";
import { RegistryError } from "./net.js";

export const ABOUT = {
  name: "Latch Company Registry",
  intent: "CORPORATE_REGISTRY_LOOKUP_GENERAL",
  description:
    "Is a company registered and active? Where a national register publishes its data openly it decides: Norway " +
    "(Brønnøysund), France (INSEE Sirene) and Finland (PRH). Everywhere else, GLEIF, which covers every entity holding an " +
    "LEI, with the LEI's own registration status kept apart from the company's. By name, LEI or registry number; a name " +
    "that fits several entities with different standing is refused, not guessed.",
  endpoint: "GET /company?company=<name, LEI or registry number>&jurisdiction=<country, US state or province, optional>",
  examples: ["/company?company=Equinor ASA&jurisdiction=Norway", "/company?company=Apple Inc.&jurisdiction=US", "/company?company=HWUPKR0MPOU8FGXBT394", "/company?company=00445790&jurisdiction=GB"],
  source_code: "https://github.com/Alike001/latch-company-registry",
};

function send(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "no-store");
  res.end(JSON.stringify(body));
}

export async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, { error: "method_not_allowed" });
  if (url.pathname === "/health") return send(res, 200, { ok: true, node: process.version });
  const isCompany = url.pathname === "/company" || url.pathname === "/api/company";
  const isRoot = url.pathname === "/" || url.pathname === "/api" || url.pathname === "/api/index";
  if (!isCompany && !isRoot) return send(res, 404, { error: "not_found", see: "/" });
  const p = url.searchParams;
  const company = (p.get("company") ?? p.get("name") ?? p.get("lei") ?? "").trim();
  const jurisdiction = (p.get("jurisdiction") ?? p.get("country") ?? "").trim();
  if (isRoot && !company) return send(res, 200, ABOUT);
  if (company.length > 200 || jurisdiction.length > 80) return send(res, 400, { error: "input_too_long" });
  try {
    const answer = await lookup({ company, jurisdiction });
    // The question as received and the answer sent, so a validation run can be checked afterwards.
    console.log(JSON.stringify({ query: url.search, answer }));
    send(res, 200, answer);
  } catch (error) {
    if (error instanceof RegistryError) {
      console.log(JSON.stringify({ query: url.search, status: error.status, error: error.code }));
      return send(res, error.status, { error: error.code, message: error.message, company, jurisdiction });
    }
    console.error(error);
    console.log(JSON.stringify({ query: url.search, status: 502, error: String((error as Error).message) }));
    send(res, 502, { error: "upstream_error", message: String((error as Error).message), company, jurisdiction });
  }
}
