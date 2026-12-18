import { brand } from "../shared/brand.ts";
import { run, uid, now } from "./db.ts";

export type Mail = { to: string; subject: string; text: string; html?: string };

/**
 * Pluggable mailer. With no provider configured, messages are printed and stored
 * in mail_log so magic links and receipts can be read in development.
 * Set RESEND_API_KEY, or SMTP_HOST + SMTP_PORT + SMTP_FROM, before launch.
 */
export async function sendMail(mail: Mail) {
  const from = process.env.MAIL_FROM || `${brand.name} <noreply@${brand.domain}>`;
  let provider = "console";
  try {
    if (process.env.RESEND_API_KEY) {
      provider = "resend";
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ from, to: [mail.to], subject: mail.subject, text: mail.text, ...(mail.html ? { html: mail.html } : {}) }),
      });
      if (!response.ok) {
        provider = "console";
        console.error(`[${brand.name} mail] Resend returned ${response.status}; logged locally instead.`);
      }
    } else if (process.env.SMTP_HOST) {
      provider = "smtp";
      const nodemailer = await import("nodemailer");
      const transport = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT || 587),
        secure: process.env.SMTP_SECURE === "true",
        auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS || "" } : undefined,
      });
      await transport.sendMail({ from, to: mail.to, subject: mail.subject, text: mail.text, ...(mail.html ? { html: mail.html } : {}) });
    }
  } catch (error) {
    provider = "console";
    console.error(`[${brand.name} mail] delivery failed; logged locally.`, error instanceof Error ? error.message : error);
  }
  if (provider === "console" || process.env.MAIL_LOG === "true") {
    console.log(`\n----- ${brand.name} email (${provider}) -----\nTo: ${mail.to}\nSubject: ${mail.subject}\n\n${mail.text}\n------------------------------------\n`);
  }
  run("INSERT INTO mail_log (id, recipient, subject, body, provider, created_at) VALUES (?, ?, ?, ?, ?, ?)", [
    uid("mail"),
    mail.to,
    mail.subject,
    mail.text,
    provider,
    now(),
  ]);
  return { provider };
}

export function mailerMode() {
  if (process.env.RESEND_API_KEY) return "resend";
  if (process.env.SMTP_HOST) return "smtp";
  return "console";
}
