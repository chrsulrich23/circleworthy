import type { Express, NextFunction, Request, Response } from "express";
import {
  composeAddress,
  permitHistoryBody,
  permitTitle,
  type PermitLookupQuery,
  type PermitRecord,
} from "../shared/permits.ts";
import { all, get, now, run, uid } from "./db.ts";
import { HttpError, optionalText, requiredText, userById, type UserRow } from "./lib.ts";
import { lookupPermits, matchContractor } from "./permits.ts";

type Authed = Request & { user: UserRow };

function h(fn: (req: Request, res: Response) => Promise<unknown> | unknown) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res)).catch(next);
  };
}

function requireHomeowner(req: Request, res: Response, next: NextFunction) {
  const header = req.header("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  const session = token
    ? get<{ user_id: string; expires_at: string }>("SELECT user_id, expires_at FROM sessions WHERE token = ?", [token])
    : undefined;
  const user = session && session.expires_at >= now() ? userById(session.user_id) : undefined;
  if (!user || user.deleted_at || user.role !== "parent") {
    res.status(403).json({ error: "Permit lookup is for homeowners." });
    return;
  }
  (req as Authed).user = user;
  next();
}

function me(req: Request) {
  return (req as Authed).user;
}

function bodyOf(req: Request): Record<string, unknown> {
  if (req.body && typeof req.body === "object" && !Array.isArray(req.body)) {
    return req.body as Record<string, unknown>;
  }
  return {};
}

function queryFrom(req: Request): PermitLookupQuery {
  const body = bodyOf(req);
  const source = req.method === "GET" ? (req.query as Record<string, unknown>) : body;
  return {
    address: optionalText(source.address, 120) || optionalText(source.street, 120) || "",
    city: optionalText(source.city, 80) || "",
    state: optionalText(source.state, 20) || "",
    zip: optionalText(source.zip, 12) || "",
  };
}

function savedPermitNumbers(userId: string) {
  return new Set(
    all<{ permit_number: string }>(
      "SELECT permit_number FROM home_history WHERE user_id = ? AND kind = 'permit' AND permit_number IS NOT NULL",
      [userId],
    ).map((row) => row.permit_number),
  );
}

function decorate(userId: string, permits: PermitRecord[]) {
  const saved = savedPermitNumbers(userId);
  return permits.map((permit) => ({
    ...permit,
    saved: saved.has(permit.permitNumber),
    contractorMatch: permit.contractorName ? matchContractor(permit.contractorName, permit.tradeSlug) : null,
  }));
}

function savePermit(userId: string, permit: Record<string, unknown>) {
  const permitNumber = requiredText(permit.permitNumber, "Permit number", 40);
  const existing = get<{ id: string }>(
    "SELECT id FROM home_history WHERE user_id = ? AND kind = 'permit' AND permit_number = ?",
    [userId, permitNumber],
  );
  if (existing) return { id: existing.id, permitNumber, duplicate: true };
  const permitType = optionalText(permit.permitType, 40) || "Building";
  const contractorName = optionalText(permit.contractorName, 80) || null;
  const permitStatus = optionalText(permit.status ?? permit.permitStatus, 20) || null;
  const description = optionalText(permit.description ?? permit.body, 400) || "";
  const happenedOn = optionalText(permit.happenedOn ?? permit.finaledOn ?? permit.issuedOn, 20) || null;
  const id = uid("hist");
  run(
    `INSERT INTO home_history (id, user_id, title, body, kind, permit_number, permit_type, contractor_name, permit_status, happened_on, created_at)
     VALUES (?, ?, ?, ?, 'permit', ?, ?, ?, ?, ?, ?)`,
    [
      id,
      userId,
      permitTitle({ permitType, permitNumber }),
      permitHistoryBody({ contractorName, description, status: permitStatus || "" }) || null,
      permitNumber,
      permitType,
      contractorName,
      permitStatus,
      happenedOn,
      now(),
    ],
  );
  return { id, permitNumber, duplicate: false };
}

async function handleLookup(req: Request, res: Response) {
  const user = me(req);
  const query = queryFrom(req);
  if (!composeAddress(query) || String(query.address ?? "").trim().length < 3) {
    throw new HttpError(400, "Enter a street address to look up permits.");
  }
  const result = await lookupPermits(query);
  res.json({
    ...result,
    permits: decorate(user.id, result.permits),
  });
}

export function mountPermitRoutes(app: Express) {
  app.post("/api/home-history/permit-lookup", requireHomeowner, h(handleLookup));
  app.get("/api/permits/lookup", requireHomeowner, h(handleLookup));
  app.get("/api/home-history/permit-lookup", requireHomeowner, h(handleLookup));

  app.post("/api/home-history/permits", requireHomeowner, h((req, res) => {
    const user = me(req);
    const body = bodyOf(req);
    const list = Array.isArray(body.permits) ? body.permits : [body];
    if (!list.length) throw new HttpError(400, "Pick at least one permit to save.");
    const saved = list.map((item) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        throw new HttpError(400, "Each permit needs a permit number.");
      }
      return savePermit(user.id, item as Record<string, unknown>);
    });
    res.status(saved.every((item) => item.duplicate) ? 200 : 201).json({
      saved: saved.length,
      duplicates: saved.filter((item) => item.duplicate).length,
      items: saved,
    });
  }));
}
