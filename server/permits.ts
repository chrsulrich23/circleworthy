import {
  composeAddress,
  countyLookupLink,
  demoPermitsFor,
  normalizePermitStatus,
  tradeSlugForPermit,
  type PermitLookupQuery,
  type PermitRecord,
  type PermitSource,
} from "../shared/permits.ts";
import { all } from "./db.ts";

export type PermitLookupResult = {
  source: PermitSource;
  sourceLabel: string;
  address: string;
  permits: PermitRecord[];
  countyLookup: { label: string; href: string; department: string };
};

type LivePermit = PermitRecord;

function envKey(name: string) {
  return String(process.env[name] ?? "").trim();
}

export function livePermitProvider(): "shovels" | "attom" | null {
  if (envKey("SHOVELS_API_KEY")) return "shovels";
  if (envKey("ATTOM_API_KEY")) return "attom";
  return null;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function asList(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function text(value: unknown, max = 200) {
  return String(value ?? "").trim().slice(0, max);
}

function dateOnly(value: unknown) {
  const raw = text(value, 32);
  const match = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : null;
}

async function fetchJson(url: string, headers: Record<string, string>) {
  const response = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    throw new Error(`Permit provider returned ${response.status}`);
  }
  return response.json() as Promise<unknown>;
}

function mapLivePermit(input: {
  permitNumber: string;
  permitType: string;
  issuedOn: string | null;
  finaledOn: string | null;
  status: string;
  contractorName: string | null;
  description: string;
}): LivePermit | null {
  if (!input.permitNumber) return null;
  const permitType = input.permitType || "Building";
  return {
    permitNumber: input.permitNumber.slice(0, 40),
    permitType,
    issuedOn: input.issuedOn,
    finaledOn: input.finaledOn,
    happenedOn: input.finaledOn || input.issuedOn,
    status: normalizePermitStatus(input.status),
    contractorName: input.contractorName,
    description: input.description || `${permitType} work on this home.`,
    tradeSlug: tradeSlugForPermit(permitType),
  };
}

async function lookupShovels(query: PermitLookupQuery): Promise<PermitRecord[]> {
  const key = envKey("SHOVELS_API_KEY");
  const address = composeAddress(query);
  const headers = { "X-API-Key": key };
  const search = await fetchJson(
    `https://api.shovels.ai/v2/addresses/search?q=${encodeURIComponent(address)}`,
    headers,
  );
  const items = asList(asRecord(search).items);
  const first = asRecord(items[0]);
  const geoId = text(first.geo_id || first.id, 80);
  if (!geoId) return [];
  const permits = await fetchJson(
    `https://api.shovels.ai/v2/permits/search?geo_id=${encodeURIComponent(geoId)}&permit_from=1990-01-01&permit_to=2035-12-31&size=25`,
    headers,
  );
  const rows = asList(asRecord(permits).items).map(asRecord);
  const contractorIds = [...new Set(rows.map((row) => text(row.contractor_id, 80)).filter(Boolean))].slice(0, 25);
  const names = new Map<string, string>();
  if (contractorIds.length) {
    const params = contractorIds.map((id) => `id=${encodeURIComponent(id)}`).join("&");
    try {
      const contractors = await fetchJson(`https://api.shovels.ai/v2/contractors?${params}`, headers);
      for (const item of asList(asRecord(contractors).items).map(asRecord)) {
        const id = text(item.id, 80);
        const name = text(item.business_name || item.name, 80);
        if (id && name) names.set(id, name);
      }
    } catch {
      /* contractor names are optional */
    }
  }
  return rows
    .map((row) =>
      mapLivePermit({
        permitNumber: text(row.number || row.id, 40),
        permitType: text(row.type || (Array.isArray(row.tags) ? row.tags[0] : "") || "Building", 40),
        issuedOn: dateOnly(row.issue_date || row.file_date),
        finaledOn: dateOnly(row.final_date || row.end_date),
        status: text(row.status, 40),
        contractorName: names.get(text(row.contractor_id, 80)) || null,
        description: text(row.description_derived || row.description, 400),
      }),
    )
    .filter((row): row is PermitRecord => Boolean(row));
}

async function lookupAttom(query: PermitLookupQuery): Promise<PermitRecord[]> {
  const key = envKey("ATTOM_API_KEY");
  const address = composeAddress(query);
  const payload = await fetchJson(
    `https://api.gateway.attomdata.com/propertyapi/v1.0.0/property/buildingpermits?address=${encodeURIComponent(address)}`,
    { apikey: key, Accept: "application/json" },
  );
  const properties = asList(asRecord(payload).property);
  const permits: PermitRecord[] = [];
  for (const property of properties) {
    const buildingPermits = asList(asRecord(property).buildingPermits);
    for (const item of buildingPermits) {
      const row = asRecord(item);
      const mapped = mapLivePermit({
        permitNumber: text(row.permitNumber, 40),
        permitType: text(row.type || row.subType || "Building", 40),
        issuedOn: dateOnly(row.effectiveDate),
        finaledOn: dateOnly(row.finalDate || row.completeDate),
        status: text(row.status, 40),
        contractorName: text(row.businessName, 80) || null,
        description: text(row.description || row.projectName, 400),
      });
      if (mapped) permits.push(mapped);
    }
  }
  return permits;
}

export async function lookupPermits(query: PermitLookupQuery): Promise<PermitLookupResult> {
  const address = composeAddress(query);
  const countyLookup = countyLookupLink(query);
  const provider = livePermitProvider();
  if (provider) {
    const permits = provider === "shovels" ? await lookupShovels(query) : await lookupAttom(query);
    return {
      source: "live",
      sourceLabel: "County records",
      address,
      permits,
      countyLookup,
    };
  }
  return {
    source: "demo",
    sourceLabel: "Sample records",
    address,
    permits: demoPermitsFor(query),
    countyLookup,
  };
}

export type ContractorMatch = {
  id: string;
  name: string;
  companyName: string | null;
};

function normalizeName(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function matchContractor(contractorName: string, tradeSlug: string): ContractorMatch | null {
  const needle = normalizeName(contractorName);
  if (needle.length < 3) return null;
  const rows = all<{ id: string; name: string; company_name: string | null; category: string | null }>(
    `SELECT u.id, u.name, u.company_name, ps.category
     FROM users u
     LEFT JOIN provider_services ps ON ps.user_id = u.id AND ps.active = 1
     WHERE u.role = 'sitter' AND u.deleted_at IS NULL`,
  );
  const scored = rows
    .map((row) => {
      const names = [row.name, row.company_name ?? ""].map(normalizeName).filter(Boolean);
      const hit = names.some((name) => name === needle || name.includes(needle) || needle.includes(name));
      if (!hit) return null;
      const tradeHit = !tradeSlug || row.category === tradeSlug;
      return { row, tradeHit, exact: names.some((name) => name === needle) };
    })
    .filter((item): item is { row: (typeof rows)[number]; tradeHit: boolean; exact: boolean } => Boolean(item));
  scored.sort((a, b) => Number(b.exact) - Number(a.exact) || Number(b.tradeHit) - Number(a.tradeHit));
  const best = scored[0];
  if (!best) return null;
  if (!best.tradeHit && !best.exact) return null;
  return { id: best.row.id, name: best.row.name, companyName: best.row.company_name };
}
