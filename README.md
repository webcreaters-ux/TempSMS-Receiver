# TempSMS Receiver

A personal Android SMS inbox for **temporary/virtual numbers legitimately assigned to your account by an SMS provider**.

## Scope
The app receives messages only through provider-authorized APIs and webhooks. It does not intercept SMS sent to other people's numbers or automate/bypass social-platform verification or anti-abuse controls.

## Architecture
- **Android:** Kotlin + Jetpack Compose inbox client
- **Server:** Node.js + TypeScript + Express
- **Twilio adapter:** inbound SMS webhook with Twilio signature validation
- **Generic adapter:** signed normalized webhook for other authorized providers
- **OTP extraction:** convenience detection for 4–8 digit codes
- **CI:** GitHub Actions server tests/build and Android debug APK

## Run the server
Copy `server/.env.example` to `.env`, fill the secrets, then:
```bash
cd server
npm install
npm run dev
```

## Configure Twilio
1. Use a Twilio phone number that is assigned to your account and supports inbound SMS in the relevant country.
2. Deploy the server to a public HTTPS endpoint. Twilio requires a publicly reachable secure webhook URL.
3. Set `TWILIO_AUTH_TOKEN` to your Twilio Auth Token on the server only.
4. Set `TWILIO_WEBHOOK_URL` to the exact full HTTPS URL configured in Twilio, for example `https://your-domain.example/webhooks/twilio`.
5. In Twilio Console, open the phone number's Messaging configuration and set **A Message Comes In** to the webhook URL above using **HTTP POST**.
6. Send a test SMS to that number. The server validates `X-Twilio-Signature`, stores the inbound message and detects a possible OTP.

Twilio's standard inbound webhook fields include `MessageSid`, `From`, `To`, and `Body`. The handler responds with empty TwiML so it does not send an automatic reply.

**Important:** Twilio number availability, inbound SMS support, short-code reception, and delivery from individual social platforms vary by country and sender. Do not assume every service's verification messages will be delivered to a Twilio number.

## Android
Open the `android` directory in Android Studio. In Settings, enter the deployed server URL and `APP_TOKEN`. Tap **Refresh messages** to load the inbox. No Android SMS permission is required.

## Generic provider webhook
Other providers can POST normalized JSON to `/webhooks/provider` with an HMAC-SHA256 hex signature in `X-Webhook-Signature`, computed using `WEBHOOK_SECRET`. Payload:
```json
{"id":"provider-message-id","number":"+10000000000","sender":"Example","text":"Your code is 123456","receivedAt":"2026-12-31T00:00:00Z"}
```

## Security
Never commit Twilio Auth Tokens, provider API keys, webhook secrets, or app tokens. Keep them in server environment variables. Use HTTPS in production and restrict access to your private inbox.
