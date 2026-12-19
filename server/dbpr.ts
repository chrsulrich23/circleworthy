import { LICENSE_TYPES, normalizeLicenseNumber, normalizeLicenseType } from "../shared/credentials.ts";
import { demoModeEnabled } from "./demo-mode.ts";

export type DbprLookup = {
  licenseNumber: string;
  licenseType: string;
  status: "active" | "inactive" | "not_found";
  holderName: string | null;
  source: "live" | "demo";
  verified: boolean;
};

type DemoRecord = {
  licenseNumber: string;
  licenseType: string;
  holderName: string;
  status: "active" | "inactive";
};

/** Deterministic Florida contractor records used when live DBPR lookup is off or unreachable. */
export const DEMO_DBPR: DemoRecord[] = [
  { licenseNumber: "CFC1429384", licenseType: "CFC", holderName: "Helen Cho", status: "active" },
  { licenseNumber: "HI481", licenseType: "HI", holderName: "Dale Brennan", status: "active" },
  { licenseNumber: "CCC1330891", licenseType: "CCC", holderName: "Rita Navarro", status: "active" },
  { licenseNumber: "SCC131150442", licenseType: "SCC", holderName: "Wes Calder", status: "active" },
  { licenseNumber: "CPC1456721", licenseType: "CPC", holderName: "Lila Nguyen", status: "active" },
  { licenseNumber: "CRC1815520", licenseType: "CRC", holderName: "Owen Blake", status: "active" },
  { licenseNumber: "QB51220", licenseType: "QB", holderName: "Diego Ramos", status: "active" },
  { licenseNumber: "CFC0000000", licenseType: "CFC", holderName: "Inactive Demo", status: "inactive" },
];

const demoByNumber = new Map(DEMO_DBPR.map((row) => [row.licenseNumber, row]));
const DBPR_ORIGIN = "https://www.myfloridalicense.com";
const DBPR_SEARCH_URL = `${DBPR_ORIGIN}/portalsearches/VerifyLicensee/Results`;
const DBPR_DETAIL_URL = `${DBPR_ORIGIN}/portalsearches/VerifyLicensee/LicenseDetail`;
const LIVE_TIMEOUT_MS = 4000;
const LIVE_HEADERS = {
  Accept: "text/html",
  "User-Agent": "CircleWorthy-staging-license-check",
};

export function registerDemoLicense(record: DemoRecord) {
  demoByNumber.set(normalizeLicenseNumber(record.licenseNumber), {
    ...record,
    licenseNumber: normalizeLicenseNumber(record.licenseNumber),
    licenseType: normalizeLicenseType(record.licenseType) || record.licenseType,
  });
}

export function demoLicenseFor(licenseNumber: string) {
  return demoByNumber.get(normalizeLicenseNumber(licenseNumber)) ?? null;
}

export function liveLookupEnabled() {
  return process.env.DBPR_LIVE_LOOKUP?.trim() !== "false";
}

function stripTags(html: string) {
  return html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
}

function licenseTypeFromText(label: string, licenseNumber: string) {
  const text = label.toLowerCase();
  const byLabel = LICENSE_TYPES.find((item) => text.includes(item.label.toLowerCase()));
  if (byLabel) return byLabel.code;
  const prefix = LICENSE_TYPES.find((item) => licenseNumber.startsWith(item.code));
  return prefix?.code ?? "";
}

function statusFromText(text: string): "active" | "inactive" | "not_found" {
  const inactive = /null and void|inactive|revoked|suspended|delinquent/i.test(text);
  const active = /current,\s*active|license status[:\s]+active|\bactive\b/i.test(text) && !inactive;
  if (active) return "active";
  if (inactive) return "inactive";
  return "not_found";
}

function lookupResult(
  licenseNumber: string,
  licenseType: string,
  holderName: string | null,
  status: "active" | "inactive" | "not_found",
  source: "live" | "demo",
): DbprLookup {
  const verified = status === "active";
  return {
    licenseNumber,
    licenseType,
    status,
    holderName,
    source,
    verified,
  };
}

function applyRequestedType(result: DbprLookup, requestedType: string): DbprLookup {
  if (!requestedType || !result.licenseType || result.licenseType === requestedType) {
    return { ...result, licenseType: requestedType || result.licenseType };
  }
  return {
    ...result,
    licenseType: requestedType,
    status: "not_found",
    verified: false,
  };
}

export function parseLiveSearchHtml(html: string, licenseNumber: string, licenseType: string): DbprLookup | null {
  if (/there were no records found|search results\s*-\s*0 records/i.test(html)) {
    return lookupResult(licenseNumber, licenseType, null, "not_found", "live");
  }
  const rows = [...html.matchAll(/<tr class="no-border-row">([\s\S]*?)<\/tr>/gi)];
  const matches: { name: string; nameType: string; typeLabel: string; statusText: string; detailId: string | null }[] = [];
  for (const row of rows) {
    const cells = [...row[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((cell) => cell[1]);
    if (cells.length < 5) continue;
    const numberText = normalizeLicenseNumber(stripTags(cells[3]).split(" ")[0] ?? "");
    if (numberText !== licenseNumber) continue;
    const name = stripTags(cells[1]);
    const detailId = cells[1].match(/name="ID"[^>]*value="([A-Fa-f0-9]{32})"/i)?.[1] ?? null;
    matches.push({
      name,
      nameType: stripTags(cells[2]),
      typeLabel: stripTags(cells[0]),
      statusText: stripTags(cells[4]),
      detailId,
    });
  }
  if (!matches.length) {
    if (html.toUpperCase().includes(licenseNumber)) return null;
    return lookupResult(licenseNumber, licenseType, null, "not_found", "live");
  }
  const preferred =
    matches.find((row) => /primary/i.test(row.nameType) && (!licenseType || licenseTypeFromText(row.typeLabel, licenseNumber) === licenseType)) ??
    matches.find((row) => /primary/i.test(row.nameType)) ??
    matches[0];
  const mappedType = licenseTypeFromText(preferred.typeLabel, licenseNumber);
  const status = statusFromText(preferred.statusText);
  return applyRequestedType(
    lookupResult(licenseNumber, mappedType || licenseType, preferred.name || null, status === "not_found" ? "inactive" : status, "live"),
    licenseType,
  );
}

export function parseLiveDetailHtml(html: string, licenseNumber: string, licenseType: string): DbprLookup | null {
  const text = stripTags(html);
  if (!text.toUpperCase().includes(licenseNumber)) return null;
  const nameMatch = html.match(/for="FullName">Name<\/label>\s*<div[^>]*>\s*([^<]+)/i) ?? text.match(/Name\s+([A-Z][A-Za-z0-9 .,'-]{2,80})/);
  const typeMatch = html.match(/for="ProfessionName">License Type<\/label>\s*<div[^>]*>\s*([^<]+)/i);
  const statusMatch = html.match(/for="LicStatus">Status<\/label>\s*<div[^>]*>\s*([^<]+)/i);
  const numberMatch = html.match(/for="LicenseNumber">License Number<\/label>\s*<div[^>]*>\s*([^<]+)/i);
  const foundNumber = normalizeLicenseNumber(numberMatch?.[1] ?? licenseNumber);
  if (foundNumber !== licenseNumber) return null;
  const holderName = nameMatch?.[1]?.replace(/\s*\(.*\)\s*$/, "").trim() || null;
  const mappedType = licenseTypeFromText(typeMatch?.[1] ?? "", licenseNumber);
  const status = statusFromText(statusMatch?.[1] ?? text);
  if (status === "not_found") return null;
  return applyRequestedType(lookupResult(licenseNumber, mappedType || licenseType, holderName, status, "live"), licenseType);
}

function detailIdFromSearch(html: string, licenseNumber: string) {
  const rows = [...html.matchAll(/<tr class="no-border-row">([\s\S]*?)<\/tr>/gi)];
  for (const row of rows) {
    if (!normalizeLicenseNumber(stripTags(row[1])).includes(licenseNumber)) continue;
    const id = row[1].match(/name="ID"[^>]*value="([A-Fa-f0-9]{32})"/i)?.[1];
    if (id) return id;
  }
  return html.match(/name="ID"[^>]*value="([A-Fa-f0-9]{32})"/i)?.[1] ?? null;
}

async function fetchLive(url: string, init: RequestInit, signal: AbortSignal) {
  const res = await fetch(url, { ...init, signal, headers: { ...LIVE_HEADERS, ...(init.headers ?? {}) } });
  if (!res.ok) return null;
  return res.text();
}

async function liveLookup(licenseNumber: string, licenseType: string): Promise<DbprLookup | null> {
  if (!liveLookupEnabled()) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LIVE_TIMEOUT_MS);
  try {
    const body = new URLSearchParams({
      SearchType: "SearchByLicenseNumber",
      LicNbr: licenseNumber,
      SearchPartName: "False",
      TotalRecords: "0",
    });
    const searchHtml = await fetchLive(
      DBPR_SEARCH_URL,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
      },
      controller.signal,
    );
    if (!searchHtml) return null;
    const searchResult = parseLiveSearchHtml(searchHtml, licenseNumber, licenseType);
    if (!searchResult || searchResult.status === "not_found") return searchResult;
    const detailId = detailIdFromSearch(searchHtml, licenseNumber);
    if (!detailId) return searchResult;
    const detailHtml = await fetchLive(`${DBPR_DETAIL_URL}?ID=${encodeURIComponent(detailId)}`, { method: "GET" }, controller.signal);
    if (!detailHtml) return searchResult;
    return parseLiveDetailHtml(detailHtml, licenseNumber, licenseType) ?? searchResult;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function demoLookup(licenseNumber: string, licenseType: string): DbprLookup {
  const record = demoLicenseFor(licenseNumber);
  if (!record) {
    return {
      licenseNumber,
      licenseType,
      status: "not_found",
      holderName: null,
      source: "demo",
      verified: false,
    };
  }
  const typeOk = !licenseType || record.licenseType === licenseType;
  const active = record.status === "active" && typeOk;
  return {
    licenseNumber: record.licenseNumber,
    licenseType: record.licenseType,
    status: active ? "active" : record.status === "inactive" ? "inactive" : "not_found",
    holderName: record.holderName,
    source: "demo",
    verified: active,
  };
}

export async function lookupFloridaLicense(licenseNumberRaw: unknown, licenseTypeRaw: unknown): Promise<DbprLookup> {
  const licenseNumber = normalizeLicenseNumber(licenseNumberRaw);
  const licenseType = normalizeLicenseType(licenseTypeRaw);
  if (!licenseNumber || licenseNumber.length < 3 || licenseNumber.length > 20) {
    throw new Error("Enter a Florida DBPR license number.");
  }
  if (licenseTypeRaw && !licenseType) {
    throw new Error("Pick a Florida license type.");
  }
  if (!LICENSE_TYPES.length) {
    throw new Error("License types are unavailable.");
  }
  if (demoModeEnabled() && demoLicenseFor(licenseNumber)) return demoLookup(licenseNumber, licenseType);
  if (liveLookupEnabled()) {
    try {
      const live = await liveLookup(licenseNumber, licenseType);
      if (live && live.status !== "not_found") return live;
      if (live && !demoModeEnabled()) return live;
    } catch {
      /* timeout or network errors fall through to not_found */
    }
  }
  if (demoModeEnabled()) return demoLookup(licenseNumber, licenseType);
  return lookupResult(licenseNumber, licenseType, null, "not_found", "live");
}