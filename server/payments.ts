import Stripe from "stripe";
import { brand } from "../shared/brand.ts";
import { get, run, uid, now } from "./db.ts";

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function feePercent(): number {
  const n = Number(process.env.PLATFORM_FEE_PERCENT ?? 10);
  if (!Number.isFinite(n) || n < 0 || n > 50) return 10;
  return n;
}

export function feePercentFor(category: string | null | undefined) {
  if (category) {
    const row = get<{ fee_percent: number }>("SELECT fee_percent FROM service_categories WHERE slug = ?", [category]);
    const n = Number(row?.fee_percent);
    if (Number.isFinite(n) && n >= 0 && n <= 50) return n;
  }
  return feePercent();
}

export function splitAmount(totalCents: number, percent = feePercent()) {
  const feeCents = Math.round((totalCents * percent) / 100);
  return { percent, feeCents, payoutCents: totalCents - feeCents };
}

export function recordPayment(input: {
  bookingId: string;
  kind: "authorize" | "capture" | "void" | "refund" | "tip" | "payout";
  amountCents: number;
  feeCents?: number;
  provider: string;
  externalId?: string | null;
  note?: string | null;
}) {
  run(
    `INSERT INTO payment_events (id, booking_id, kind, amount_cents, fee_cents, provider, external_id, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      uid("pay"),
      input.bookingId,
      input.kind,
      input.amountCents,
      input.feeCents ?? 0,
      input.provider,
      input.externalId ?? null,
      input.note ?? null,
      now(),
    ],
  );
}

const cardError = "That test card was declined. Use 4242 4242 4242 4242.";

function cardDigits(cardNumber: string) {
  return cardNumber.replace(/\s+/g, "");
}

function assertMockCard(card: string) {
  if (!card.startsWith("4242") || card.length < 12) throw new HttpError(402, cardError);
}

export function paymentsMode(): "stripe" | "mock" {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  return key ? "stripe" : "mock";
}

let stripeClient: Stripe | null | undefined;

export function getStripe(): Stripe | null {
  if (stripeClient !== undefined) return stripeClient;
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) {
    stripeClient = null;
    return null;
  }
  if (key.startsWith("sk_live")) {
    throw new HttpError(500, "Live Stripe keys are refused. Use a test key (sk_test_...).");
  }
  stripeClient = new Stripe(key);
  return stripeClient;
}

export type ChargeResult = {
  provider: "stripe" | "mock";
  paymentIntentId: string | null;
  feeCents: number;
  payoutCents: number;
  warning?: string;
  held?: boolean;
};

export async function chargeBooking(input: {
  bookingId: string;
  totalCents: number;
  cardNumber: string;
  destinationAccount: string | null;
  category?: string | null;
}): Promise<ChargeResult> {
  const card = input.cardNumber.replace(/\s+/g, "");
  const { feeCents, payoutCents } = splitAmount(input.totalCents, feePercentFor(input.category));
  const stripe = getStripe();

  if (!stripe) {
    if (!card.startsWith("4242") || card.length < 12) {
      throw new HttpError(402, "That test card was declined. Use 4242 4242 4242 4242.");
    }
    const paymentIntentId = `mock_${input.bookingId.slice(0, 8)}`;
    recordPayment({
      bookingId: input.bookingId,
      kind: "capture",
      amountCents: input.totalCents,
      feeCents,
      provider: "mock",
      externalId: paymentIntentId,
    });
    recordPayment({
      bookingId: input.bookingId,
      kind: "payout",
      amountCents: payoutCents,
      feeCents,
      provider: "mock",
      externalId: `po_mock_${input.bookingId.slice(0, 8)}`,
      note: input.destinationAccount ? `Connect ${input.destinationAccount}` : "Platform balance",
    });
    return { provider: "mock", paymentIntentId, feeCents, payoutCents };
  }

  const declined = card.startsWith("4000");
  if (!card.startsWith("4242") && !declined) {
    throw new HttpError(
      400,
      "Stripe test mode accepts 4242 4242 4242 4242, or 4000 0000 0000 0002 to simulate a decline.",
    );
  }

  const base: Stripe.PaymentIntentCreateParams = {
    amount: input.totalCents,
    currency: "usd",
    confirm: true,
    payment_method: declined ? "pm_card_chargeDeclined" : "pm_card_visa",
    automatic_payment_methods: { enabled: true, allow_redirects: "never" },
    description: `${brand.name} booking`,
    metadata: {
      bookingId: input.bookingId,
      platformFeeCents: String(feeCents),
      providerPayoutCents: String(payoutCents),
      category: input.category || brand.firstCategory,
      connectReady: input.destinationAccount ? "destination" : "platform_only",
    },
  };

  const destination =
    input.destinationAccount?.startsWith("acct_") && !input.destinationAccount.startsWith("acct_mock")
      ? input.destinationAccount
      : null;

  const recorded = (intentId: string, warning?: string): ChargeResult => {
    recordPayment({
      bookingId: input.bookingId,
      kind: "capture",
      amountCents: input.totalCents,
      feeCents,
      provider: "stripe",
      externalId: intentId,
    });
    recordPayment({
      bookingId: input.bookingId,
      kind: "payout",
      amountCents: payoutCents,
      feeCents,
      provider: "stripe",
      externalId: intentId,
      note: warning ?? null,
    });
    return { provider: "stripe", paymentIntentId: intentId, feeCents, payoutCents, warning };
  };

  try {
    const params: Stripe.PaymentIntentCreateParams = { ...base };
    if (destination) {
      params.application_fee_amount = feeCents;
      params.transfer_data = { destination };
    }
    const intent = await stripe.paymentIntents.create(params);
    if (intent.status !== "succeeded") {
      throw new HttpError(402, "Stripe did not complete the test payment.");
    }
    return recorded(intent.id);
  } catch (error) {
    if (destination && !(error instanceof HttpError)) {
      const intent = await stripe.paymentIntents.create(base);
      if (intent.status !== "succeeded") {
        throw new HttpError(402, "Stripe did not complete the test payment.");
      }
      return recorded(
        intent.id,
        "The provider's payout account could not be reached. The payment is recorded on the booking.",
      );
    }
    if (error instanceof HttpError) throw error;
    const message = error instanceof Error ? error.message : "Stripe rejected the test payment.";
    throw new HttpError(402, message);
  }
}

/** Hold funds until the job is finished. Mock holds are ids starting with hold_. */
export async function authorizeBooking(input: {
  bookingId: string;
  totalCents: number;
  cardNumber: string;
  destinationAccount: string | null;
  category: string;
}): Promise<ChargeResult> {
  const card = cardDigits(input.cardNumber);
  const { feeCents, payoutCents } = splitAmount(input.totalCents, feePercentFor(input.category));
  const stripe = getStripe();
  if (!stripe) {
    assertMockCard(card);
    const paymentIntentId = `hold_${input.bookingId.slice(0, 12)}`;
    recordPayment({
      bookingId: input.bookingId,
      kind: "authorize",
      amountCents: input.totalCents,
      feeCents,
      provider: "mock",
      externalId: paymentIntentId,
      note: "Held until the job is finished",
    });
    return { provider: "mock", paymentIntentId, feeCents, payoutCents, held: true };
  }
  const declined = card.startsWith("4000");
  if (!card.startsWith("4242") && !declined) {
    throw new HttpError(400, "Stripe test mode accepts 4242 4242 4242 4242, or 4000 0000 0000 0002 to simulate a decline.");
  }
  const params: Stripe.PaymentIntentCreateParams = {
    amount: input.totalCents,
    currency: "usd",
    capture_method: "manual",
    confirm: true,
    payment_method: declined ? "pm_card_chargeDeclined" : "pm_card_visa",
    automatic_payment_methods: { enabled: true, allow_redirects: "never" },
    description: `${brand.name} hold`,
    metadata: { bookingId: input.bookingId, category: input.category },
  };
  if (input.destinationAccount?.startsWith("acct_") && !input.destinationAccount.startsWith("acct_mock")) {
    params.application_fee_amount = feeCents;
    params.transfer_data = { destination: input.destinationAccount };
  }
  try {
    const intent = await stripe.paymentIntents.create(params);
    if (intent.status !== "requires_capture") throw new HttpError(402, "Stripe did not place the test hold.");
    recordPayment({
      bookingId: input.bookingId,
      kind: "authorize",
      amountCents: input.totalCents,
      feeCents,
      provider: "stripe",
      externalId: intent.id,
    });
    return { provider: "stripe", paymentIntentId: intent.id, feeCents, payoutCents, held: true };
  } catch (error) {
    if (error instanceof HttpError) throw error;
    const message = error instanceof Error ? error.message : "Stripe rejected the test hold.";
    throw new HttpError(402, message);
  }
}

export async function captureHold(input: {
  bookingId: string;
  paymentIntentId: string | null;
  totalCents: number;
  feeCents: number;
  payoutCents: number;
  provider: string | null;
  destinationAccount: string | null;
}): Promise<ChargeResult> {
  const stripe = getStripe();
  const id = input.paymentIntentId || "";
  if (!stripe || id.startsWith("hold_") || id.startsWith("mock_") || input.provider === "mock") {
    const payoutId = `po_mock_${input.bookingId.slice(0, 8)}`;
    recordPayment({
      bookingId: input.bookingId,
      kind: "capture",
      amountCents: input.totalCents,
      feeCents: input.feeCents,
      provider: "mock",
      externalId: id || payoutId,
    });
    recordPayment({
      bookingId: input.bookingId,
      kind: "payout",
      amountCents: input.payoutCents,
      feeCents: input.feeCents,
      provider: "mock",
      externalId: payoutId,
      note: input.destinationAccount ? `Connect ${input.destinationAccount}` : "Platform balance",
    });
    return { provider: "mock", paymentIntentId: id || payoutId, feeCents: input.feeCents, payoutCents: input.payoutCents };
  }
  const intent = await stripe.paymentIntents.capture(id);
  if (intent.status !== "succeeded") throw new HttpError(402, "Stripe did not capture the test hold.");
  let warning: string | undefined;
  let payoutId: string | null = intent.id;
  const destination = input.destinationAccount;
  if (destination?.startsWith("acct_") && !destination.startsWith("acct_mock") && !intent.transfer_data) {
    try {
      const transfer = await stripe.transfers.create({
        amount: input.payoutCents,
        currency: "usd",
        destination,
        transfer_group: input.bookingId,
      });
      payoutId = transfer.id;
    } catch (error) {
      warning = error instanceof Error ? error.message : "The payout transfer did not complete. The payment is recorded on the booking.";
    }
  }
  recordPayment({
    bookingId: input.bookingId,
    kind: "capture",
    amountCents: input.totalCents,
    feeCents: input.feeCents,
    provider: "stripe",
    externalId: intent.id,
  });
  recordPayment({
    bookingId: input.bookingId,
    kind: "payout",
    amountCents: input.payoutCents,
    feeCents: input.feeCents,
    provider: "stripe",
    externalId: payoutId,
    note: warning ?? null,
  });
  return { provider: "stripe", paymentIntentId: intent.id, feeCents: input.feeCents, payoutCents: input.payoutCents, warning };
}

export async function voidOrRefund(input: {
  bookingId: string;
  paymentIntentId: string | null;
  paymentStatus: string;
  amountCents: number;
  provider: string | null;
}): Promise<{ provider: string; refundedCents: number }> {
  const held = input.paymentStatus === "authorized";
  const stripe = getStripe();
  const id = input.paymentIntentId || "";
  if (!stripe || input.provider === "mock" || id.startsWith("hold_") || id.startsWith("mock_")) {
    recordPayment({
      bookingId: input.bookingId,
      kind: held ? "void" : "refund",
      amountCents: input.amountCents,
      provider: "mock",
      externalId: id,
    });
    return { provider: "mock", refundedCents: input.amountCents };
  }
  if (held) {
    await stripe.paymentIntents.cancel(id);
    recordPayment({ bookingId: input.bookingId, kind: "void", amountCents: input.amountCents, provider: "stripe", externalId: id });
    return { provider: "stripe", refundedCents: input.amountCents };
  }
  const refund = await stripe.refunds.create({ payment_intent: id, amount: input.amountCents });
  recordPayment({
    bookingId: input.bookingId,
    kind: "refund",
    amountCents: input.amountCents,
    provider: "stripe",
    externalId: refund.id,
  });
  return { provider: "stripe", refundedCents: input.amountCents };
}

export async function chargeTip(input: {
  bookingId: string;
  amountCents: number;
  cardNumber: string;
  destinationAccount: string | null;
}): Promise<ChargeResult> {
  const card = cardDigits(input.cardNumber);
  const stripe = getStripe();
  if (!stripe) {
    assertMockCard(card);
    const paymentIntentId = `tip_${input.bookingId.slice(0, 8)}`;
    recordPayment({
      bookingId: input.bookingId,
      kind: "tip",
      amountCents: input.amountCents,
      feeCents: 0,
      provider: "mock",
      externalId: paymentIntentId,
      note: "Tips are not charged a platform fee",
    });
    recordPayment({
      bookingId: input.bookingId,
      kind: "payout",
      amountCents: input.amountCents,
      provider: "mock",
      externalId: `po_tip_${input.bookingId.slice(0, 8)}`,
      note: "Tip",
    });
    return { provider: "mock", paymentIntentId, feeCents: 0, payoutCents: input.amountCents };
  }
  if (!card.startsWith("4242")) throw new HttpError(400, "Tips in test mode use 4242 4242 4242 4242.");
  const params: Stripe.PaymentIntentCreateParams = {
    amount: input.amountCents,
    currency: "usd",
    confirm: true,
    payment_method: "pm_card_visa",
    automatic_payment_methods: { enabled: true, allow_redirects: "never" },
    description: `${brand.name} tip`,
    metadata: { bookingId: input.bookingId, kind: "tip" },
  };
  const destination = input.destinationAccount;
  if (destination?.startsWith("acct_") && !destination.startsWith("acct_mock")) {
    params.transfer_data = { destination };
  }
  const intent = await stripe.paymentIntents.create(params);
  if (intent.status !== "succeeded") throw new HttpError(402, "Stripe did not take the test tip.");
  recordPayment({ bookingId: input.bookingId, kind: "tip", amountCents: input.amountCents, provider: "stripe", externalId: intent.id });
  return { provider: "stripe", paymentIntentId: intent.id, feeCents: 0, payoutCents: input.amountCents };
}

export async function startConnectOnboarding(user: { id: string; email: string; stripe_account_id: string | null }) {
  const stripe = getStripe();
  const refresh = `${process.env.PUBLIC_URL || "http://localhost:5173"}/profile?connect=refresh`;
  const ret = `${process.env.PUBLIC_URL || "http://localhost:5173"}/profile?connect=done`;
  if (!stripe) {
    const accountId = user.stripe_account_id?.startsWith("acct_") ? user.stripe_account_id : `acct_mock_${user.id.replace(/^usr_/, "")}`;
    return { mock: true, accountId, url: ret };
  }
  let accountId = user.stripe_account_id;
  if (!accountId || accountId.startsWith("acct_mock")) {
    const account = await stripe.accounts.create({
      type: "express",
      country: "US",
      email: user.email,
      capabilities: { card_payments: { requested: true }, transfers: { requested: true } },
      business_type: "individual",
    });
    accountId = account.id;
  }
  const link = await stripe.accountLinks.create({
    account: accountId,
    refresh_url: refresh,
    return_url: ret,
    type: "account_onboarding",
  });
  return { mock: false, accountId, url: link.url };
}

/** Hours from now until the job starts. Negative means it already started. */
export function hoursUntilStart(serviceDate: string, startTime: string) {
  const [year, month, day] = serviceDate.split("-").map(Number);
  const [hour, minute] = startTime.split(":").map(Number);
  const when = new Date(year, (month || 1) - 1, day || 1, hour || 0, minute || 0).getTime();
  return (when - Date.now()) / 36e5;
}

export type CancelEffect = { effect: "free" | "void" | "partial" | "blocked"; reason: string; keepCents: number; refundCents: number };

export function cancellationEffect(input: {
  status: string;
  paymentStatus: string;
  totalCents: number;
  serviceDate: string;
  startTime: string;
}): CancelEffect {
  if (input.status === "in_progress" || input.status === "completed" || input.status === "paid" || input.status === "reviewed") {
    return {
      effect: "blocked",
      reason: "After a job starts, cancel from the dispute form. An admin can refund a captured payment.",
      keepCents: 0,
      refundCents: 0,
    };
  }
  if (input.status !== "requested" && input.status !== "confirmed") {
    return { effect: "blocked", reason: "This job can no longer be cancelled.", keepCents: 0, refundCents: 0 };
  }
  if (input.paymentStatus !== "authorized" && input.paymentStatus !== "paid") {
    return { effect: "free", reason: "No payment has been held, so cancelling is free.", keepCents: 0, refundCents: 0 };
  }
  const hours = hoursUntilStart(input.serviceDate, input.startTime);
  if (hours > 24) {
    return { effect: "void", reason: "More than 24 hours before the start, the hold is released in full.", keepCents: 0, refundCents: input.totalCents };
  }
  const keep = Math.round(input.totalCents / 2);
  return {
    effect: "partial",
    reason: "Inside 24 hours, half the hold is kept as a cancellation fee and half is released.",
    keepCents: keep,
    refundCents: input.totalCents - keep,
  };
}
