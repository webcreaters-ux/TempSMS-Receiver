import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import crypto from "node:crypto";
import twilio from "twilio";
import { extractOtp } from "./otp.js";
import { addMessage, listMessages } from "./store.js";
import type { ProviderWebhookPayload } from "./types.js";

const app = express();
app.use(helmet());
app.use(cors());
// Twilio sends application/x-www-form-urlencoded for standard inbound SMS webhooks.
app.use(express.urlencoded({ extended: false, limit: "64kb" }));
app.use(express.json({ limit: "64kb" }));

const PORT = Number(process.env.PORT ?? 8080);
const APP_TOKEN = process.env.APP_TOKEN ?? "";
const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET ?? "";
const TWILIO_AUTH_TOKEN = process.env.TWILIO_AUTH_TOKEN ?? "";
const TWILIO_WEBHOOK_URL = process.env.TWILIO_WEBHOOK_URL ?? "";

function requireAppToken(req: express.Request, res: express.Response, next: express.NextFunction) {
  if (!APP_TOKEN || req.header("authorization") !== `Bearer ${APP_TOKEN}`) {
    return res.status(401).json({error:"unauthorized"});
  }
  next();
}

function validSignature(raw: string, signature: string | undefined) {
  if (!WEBHOOK_SECRET || !signature) return false;
  const expected = crypto.createHmac("sha256", WEBHOOK_SECRET).update(raw).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

app.get("/health", (_req,res) => res.json({ok:true, service:"tempsms-receiver"}));

app.get("/api/messages", requireAppToken, (req,res) => {
  const number = typeof req.query.number === "string" ? req.query.number : undefined;
  res.json(listMessages(number));
});

// Generic adapter webhook: signed normalized JSON from another authorized provider.
app.post("/webhooks/provider", (req,res,next) => {
  express.text({type:"application/json"})(req,res,() => {
    const raw = typeof req.body === "string" ? req.body : JSON.stringify(req.body ?? {});
    if (!validSignature(raw, req.header("x-webhook-signature"))) {
      return res.status(401).json({error:"invalid signature"});
    }
    let payload: ProviderWebhookPayload;
    try { payload = JSON.parse(raw) as ProviderWebhookPayload; }
    catch { return res.status(400).json({error:"invalid json"}); }
    if (!payload.id || !payload.number || !payload.text || !payload.receivedAt) {
      return res.status(400).json({error:"missing required fields"});
    }
    addMessage({...payload, otp: extractOtp(payload.text)});
    return res.status(202).json({accepted:true});
  });
});

// Twilio adapter: configure your Twilio-owned/assigned number to POST to this URL.
// Validate X-Twilio-Signature with Twilio's SDK before accepting the message.
app.post("/webhooks/twilio", (req,res) => {
  const signature = req.header("x-twilio-signature") ?? "";
  if (!TWILIO_AUTH_TOKEN || !TWILIO_WEBHOOK_URL ||
      !twilio.validateRequest(TWILIO_AUTH_TOKEN, signature, TWILIO_WEBHOOK_URL, req.body ?? {})) {
    return res.status(403).send("Invalid Twilio signature");
  }

  const body = req.body as Record<string,string>;
  const messageSid = body.MessageSid;
  const from = body.From;
  const to = body.To;
  const messageText = body.Body;
  if (!messageSid || !from || !to || typeof messageText !== "string") {
    return res.status(400).send("Missing Twilio message fields");
  }

  addMessage({
    id: messageSid,
    number: to,
    sender: from,
    text: messageText,
    receivedAt: new Date().toISOString(),
    otp: extractOtp(messageText)
  });

  // Acknowledge without sending an SMS reply.
  res.type("text/xml").send('<?xml version="1.0" encoding="UTF-8"?><Response></Response>');
});

app.listen(PORT, () => console.log(`TempSMS Receiver API listening on :${PORT}`));
