// Delivery channels. Email uses SMTP (nodemailer). SMS and WhatsApp go through a small provider
// interface so a gateway (Hubtel, Twilio, Arkesel, mNotify, ...) can be added in one file.
import nodemailer, { type Transporter } from "nodemailer";
import { env } from "../env";

export type DeliveryResult = { status: "SENT" | "SKIPPED" | "FAILED"; error?: string };

export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
  html?: string;
  attachments?: { filename: string; content: Buffer; contentType?: string }[];
};

let transporter: Transporter | null = null;
let transporterKey = "";

function getTransporter(): Transporter | null {
  const host = env.smtp.host;
  if (!host) return null;
  const key = [host, env.smtp.port, env.smtp.user].join("|");
  if (transporter && key === transporterKey) return transporter;
  transporterKey = key;
  transporter =
    host === "console"
      ? nodemailer.createTransport({ jsonTransport: true }) // development: print instead of sending
      : nodemailer.createTransport({
          host,
          port: env.smtp.port,
          secure: env.smtp.secure,
          auth: env.smtp.user ? { user: env.smtp.user, pass: env.smtp.password } : undefined,
          connectionTimeout: 15_000,
        });
  return transporter;
}

export function emailConfigured() {
  return Boolean(env.smtp.host);
}

export async function sendEmail(msg: EmailMessage): Promise<DeliveryResult> {
  const t = getTransporter();
  if (!t) return { status: "SKIPPED", error: "Email is not set up (SMTP_HOST is empty)." };
  try {
    const info = await t.sendMail({ from: env.smtp.from, ...msg });
    if (env.smtp.host === "console") console.log("[email:console]", msg.to, "|", msg.subject, info.messageId ?? "");
    return { status: "SENT" };
  } catch (e) {
    return { status: "FAILED", error: e instanceof Error ? e.message.slice(0, 500) : "Unknown email error" };
  }
}

// ---- SMS / WhatsApp ----

export interface TextProvider {
  name: string;
  send(to: string, text: string, channel: "SMS" | "WHATSAPP"): Promise<void>;
}

const consoleProvider: TextProvider = {
  name: "console",
  async send(to, text, channel) {
    console.log(`[${channel.toLowerCase()}:console] to ${to}: ${text}`);
  },
};

/**
 * Generic webhook provider: POSTs {channel, to, text} as JSON to TEXT_WEBHOOK_URL with an optional
 * bearer token. Lets the IT team bridge any SMS/WhatsApp gateway without changing the app.
 */
const webhookProvider: TextProvider = {
  name: "webhook",
  async send(to, text, channel) {
    const url = process.env.TEXT_WEBHOOK_URL;
    if (!url) throw new Error("TEXT_WEBHOOK_URL is not set.");
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...(process.env.TEXT_WEBHOOK_TOKEN ? { authorization: `Bearer ${process.env.TEXT_WEBHOOK_TOKEN}` } : {}) },
      body: JSON.stringify({ channel, to, text }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`Gateway answered ${res.status}`);
  },
};

/** Register new providers here (e.g. hubtel: hubtelProvider). */
export const TEXT_PROVIDERS: Record<string, TextProvider> = { console: consoleProvider, webhook: webhookProvider };

export function textProvider(channel: "SMS" | "WHATSAPP"): TextProvider | null {
  const name = channel === "SMS" ? env.smsProvider : env.whatsappProvider;
  return TEXT_PROVIDERS[name] ?? null;
}

export async function sendText(channel: "SMS" | "WHATSAPP", to: string, text: string): Promise<DeliveryResult> {
  const p = textProvider(channel);
  if (!p) return { status: "SKIPPED", error: `${channel === "SMS" ? "SMS" : "WhatsApp"} is not set up (${channel === "SMS" ? "SMS_PROVIDER" : "WHATSAPP_PROVIDER"}=none).` };
  try {
    await p.send(to, text, channel);
    return { status: "SENT" };
  } catch (e) {
    return { status: "FAILED", error: e instanceof Error ? e.message.slice(0, 500) : "Unknown error" };
  }
}
