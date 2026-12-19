import type { Express, NextFunction, Request, Response } from "express";
import { HttpError, type UserRow } from "./lib.ts";
import {
  coiReminderFor,
  createInspectbidRequest,
  inspectbidKeyOk,
  inspectbidRequestById,
  optedInTradePros,
  privateDocFor,
  repairQuoteByToken,
  pendingCoiReviews,
  repairQuotesFor,
  reviewCoi,
  runCoiReminders,
  saveCoi,
  saveLicenseDocument,
  setInspectbidOptIn,
  submitRepairQuote,
  verifyLicense,
} from "./credentials.ts";
import { userById, userDto } from "./lib.ts";

type Authed = Request & { user: UserRow; token: string };

function me(req: Request) {
  return (req as Authed).user;
}

function bodyOf(req: Request): Record<string, unknown> {
  if (req.body && typeof req.body === "object" && !Array.isArray(req.body)) {
    return req.body as Record<string, unknown>;
  }
  return {};
}

function h(fn: (req: Request, res: Response) => Promise<unknown> | unknown) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res)).catch(next);
  };
}

function requireInspectbid(req: Request) {
  const key = req.header("x-inspectbid-key") || "";
  if (!inspectbidKeyOk(key)) throw new HttpError(401, "InspectBid API key required.");
}

function sendPrivateDoc(req: Request, res: Response, ownerId: string, kind: "license" | "coi") {
  const doc = privateDocFor(me(req), ownerId, kind);
  res.setHeader("Content-Type", doc.mime);
  res.setHeader("Content-Disposition", `inline; filename="${doc.name}"`);
  res.setHeader("Cache-Control", "private, no-store");
  res.sendFile(doc.file);
}

export function mountCredentialRoutes(app: Express, requireAuth: (req: Request, res: Response, next: NextFunction) => void) {
  app.post("/api/me/license/verify", requireAuth, h(async (req, res) => {
    const result = await verifyLicense(me(req), bodyOf(req));
    res.json({ lookup: result.lookup, user: userDto(result.user, "self") });
  }));

  app.post("/api/me/license/document", requireAuth, h((req, res) => {
    saveLicenseDocument(me(req), bodyOf(req).dataUrl);
    res.json({ user: userDto(userById(me(req).id)!, "self") });
  }));

  app.get("/api/me/license/document", requireAuth, (req, res, next) => {
    try {
      sendPrivateDoc(req, res, me(req).id, "license");
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/me/coi", requireAuth, h((req, res) => {
    const user = saveCoi(me(req), bodyOf(req));
    res.json({ user: userDto(user, "self"), reminder: coiReminderFor(user) });
  }));

  app.get("/api/me/coi/document", requireAuth, (req, res, next) => {
    try {
      sendPrivateDoc(req, res, me(req).id, "coi");
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/admin/pros/:id/license/document", requireAuth, (req, res, next) => {
    try {
      if (me(req).role !== "admin") throw new HttpError(403, "Admins only.");
      sendPrivateDoc(req, res, req.params.id, "license");
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/admin/pros/:id/coi/document", requireAuth, (req, res, next) => {
    try {
      if (me(req).role !== "admin") throw new HttpError(403, "Admins only.");
      sendPrivateDoc(req, res, req.params.id, "coi");
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/pros/:id/license/document", requireAuth, (_req, _res) => {
    throw new HttpError(403, "License files stay private to the pro and admin.");
  });

  app.get("/api/pros/:id/coi/document", requireAuth, (_req, _res) => {
    throw new HttpError(403, "Insurance files stay private to the pro and admin.");
  });

  app.get("/api/me/coi-reminder", requireAuth, (req, res) => {
    res.json(coiReminderFor(me(req)));
  });

  app.post("/api/jobs/coi-reminders", h((req, res) => {
    const header = req.header("authorization") || "";
    const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
    const cron = process.env.COI_REMINDER_TOKEN?.trim();
    const inspectbid = inspectbidKeyOk(req.header("x-inspectbid-key") || undefined);
    if (!(cron && token === cron) && !inspectbid) throw new HttpError(401, "Reminder token required.");
    res.json(runCoiReminders());
  }));

  app.post("/api/admin/coi-reminders", requireAuth, h((req, res) => {
    if (me(req).role !== "admin") throw new HttpError(403, "Admins only.");
    res.json(runCoiReminders());
  }));

  app.get("/api/admin/cois/pending", requireAuth, h((req, res) => {
    if (me(req).role !== "admin") throw new HttpError(403, "Admins only.");
    res.json({ items: pendingCoiReviews() });
  }));

  app.post("/api/admin/pros/:id/coi-review", requireAuth, h((req, res) => {
    if (me(req).role !== "admin") throw new HttpError(403, "Admins only.");
    const user = reviewCoi(req.params.id, bodyOf(req).decision);
    res.json({ user: userDto(user, "self") });
  }));

  app.patch("/api/me/inspectbid", requireAuth, h((req, res) => {
    const on = bodyOf(req).optIn === true || bodyOf(req).optIn === 1 || bodyOf(req).inspectbidOptIn === true;
    const user = setInspectbidOptIn(me(req), on);
    res.json({ user: userDto(user, "self") });
  }));

  app.get("/api/me/repair-quotes", requireAuth, h((req, res) => {
    res.json({ items: repairQuotesFor(me(req)) });
  }));

  app.post("/api/me/repair-quotes/:id", requireAuth, h((req, res) => {
    const body = bodyOf(req);
    const quote = submitRepairQuote({
      user: me(req),
      recipientId: req.params.id,
      amountCents: body.amountCents,
      message: body.message,
    });
    res.json({ quote });
  }));

  app.get("/api/inspectbid/respond/:token", h((req, res) => {
    res.json({ quote: repairQuoteByToken(req.params.token) });
  }));

  app.post("/api/inspectbid/respond/:token", h((req, res) => {
    const body = bodyOf(req);
    const quote = submitRepairQuote({
      token: req.params.token,
      amountCents: body.amountCents,
      message: body.message,
    });
    res.json({ quote });
  }));

  app.get("/api/inspectbid/pros", h((req, res) => {
    requireInspectbid(req);
    const category = String(req.query.category ?? "");
    const zip = String(req.query.zip ?? "");
    res.json({ pros: optedInTradePros({ category, zip }) });
  }));

  app.post("/api/inspectbid/quote-requests", h((req, res) => {
    requireInspectbid(req);
    res.status(201).json({ request: createInspectbidRequest(bodyOf(req)) });
  }));

  app.get("/api/inspectbid/quote-requests/:id", h((req, res) => {
    requireInspectbid(req);
    res.json({ request: inspectbidRequestById(req.params.id) });
  }));
}
