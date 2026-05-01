# Bolna → Slack Call Completion Alerts

A production-ready Node.js integration that sends a Slack alert whenever a Bolna call ends.

When a call is completed, this service posts a message to Slack containing:

- Call ID
- Agent ID
- Duration
- Transcript

---

# Architecture

```text
Bolna Call Ends
      ↓
Bolna Webhook POST
      ↓
Node.js Webhook Server
      ↓
Validate + Normalize Payload
      ↓
Slack Alert Sent
```

---

# Project Structure

```text
.
├── server.js
├── .env
├── package.json
└── README.md
```

---

# Prerequisites

* Node.js 18+
* npm
* Slack Workspace Admin / App access
* Bolna account

---

# Installation

## 1. Clone project

```bash
git clone https://github.com/sutej-kulkarni/bolna-slack-notifier
cd bolna-slack-notifier
```

## 2. Install dependencies

```bash
npm install express axios helmet morgan dotenv
```

---

# Environment Variables

Create a `.env` file:

```env
PORT=3000

SLACK_BOT_TOKEN=xoxb-your-token
SLACK_CHANNEL_ID=C0123456789

WEBHOOK_SECRET=your-random-secret
```

---

# Slack Setup

## 1. Create Slack App

Go to Slack API dashboard and create a new app.

## 2. Add Bot Permissions

Under **OAuth & Permissions**, add:

* chat:write

## 3. Install App to Workspace

Copy the Bot Token:

```text
xoxb-...
```

## 4. Get Channel ID

Open Slack channel URL:

```text
https://app.slack.com/client/.../C0123456789
```

Use:

```env
SLACK_CHANNEL_ID=C0123456789
```

---

# Bolna Setup

Create or reuse an agent.

Example template agent:

```text
d311e737-70e6-4075-bef6-c0ef3a7026b4
```

Configure Bolna webhook URL:

```text
POST https://your-domain.com/webhooks/bolna
```

Add secret header:

```text
x-webhook-secret: your-random-secret
```

---

# Run Locally

```bash
node server.js
```

Expected output:

```text
Server listening on port 3000
```

---

# Local Testing with ngrok

Expose localhost publicly:

```bash
ngrok http 3000
```

Example:

```text
https://abc123.ngrok.io
```

Use webhook URL:

```text
https://abc123.ngrok.io/webhooks/bolna
```

---

# Example Webhook Payload

```json
{
  "id": "call_123",
  "agent_id": "agent_456",
  "status": "completed",
  "duration": 124,
  "transcript": "Hello, how may I help you?"
}
```

---

# Example Slack Alert

```text
Bolna Call Completed

Call ID: call_123
Agent ID: agent_456
Duration: 124s

Transcript:
Hello, how may I help you?
```

---

# API Endpoints

## Webhook

```http
POST /webhooks/bolna
```

Receives Bolna call updates.

---

## Health Check

```http
GET /health
```

Response:

```json
{
  "ok": true,
  "uptime": 123.45
}

