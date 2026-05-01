/**
 * ASSUMPTIONS
 * -----------
 * Bolna sends webhook POST updates to your endpoint.
 * Bolna docs indicate webhook payload mirrors execution/call data and sends updates
 * as status changes. We trigger only when status = completed. :contentReference[oaicite:0]{index=0}
 *
 * SETUP
 * -----
 * npm init -y
 * npm install express axios helmet morgan dotenv
 *
 * .env
 * ----
 * PORT=3000
 * SLACK_BOT_TOKEN=xoxb-xxxxxxxx
 * SLACK_CHANNEL_ID=C0123456789
 * WEBHOOK_SECRET=my-secret-token
 *
 * RUN
 * ---
 * node server.js
 */

require("dotenv").config();

const express = require("express");
const axios = require("axios");
const helmet = require("helmet");
const morgan = require("morgan");

const app = express();

/* -------------------------------------------------------------------------- */
/* CONFIG                                                                     */
/* -------------------------------------------------------------------------- */

const PORT = process.env.PORT || 3000;
const SLACK_BOT_TOKEN = process.env.SLACK_BOT_TOKEN;
const SLACK_CHANNEL_ID = process.env.SLACK_CHANNEL_ID;
const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET;

if (!SLACK_BOT_TOKEN || !SLACK_CHANNEL_ID) {
  console.error("Missing Slack environment variables.");
  process.exit(1);
}

/* -------------------------------------------------------------------------- */
/* MIDDLEWARE                                                                 */
/* -------------------------------------------------------------------------- */

app.use(helmet());
app.use(express.json({ limit: "2mb" }));
app.use(morgan("combined"));

/* -------------------------------------------------------------------------- */
/* SIMPLE IN-MEMORY DEDUPE CACHE                                              */
/* -------------------------------------------------------------------------- */

const processedCalls = new Map();

//Store processed IDs for 24h
function markProcessed(callId) {
  processedCalls.set(callId, Date.now());
}

//Check duplicate
function alreadyProcessed(callId) {
  const ts = processedCalls.get(callId);
  if (!ts) return false;

  const DAY = 24 * 60 * 60 * 1000;
  if (Date.now() - ts > DAY) {
    processedCalls.delete(callId);
    return false;
  }

  return true;
}

/* -------------------------------------------------------------------------- */
/* HELPERS                                                                    */
/* -------------------------------------------------------------------------- */

//Retry wrapper with exponential backoff
async function retry(fn, attempts = 3, delayMs = 1000) {
  let lastError;

  for (let i = 1; i <= attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (i < attempts) {
        await new Promise((r) => setTimeout(r, delayMs * i));
      }
    }
  }

  throw lastError;
}

//Truncate large transcripts for Slack limits/readability
function truncate(text = "", max = 3000) {
  if (!text) return "No transcript available";
  return text.length > max ? text.slice(0, max) + "..." : text;
}

//Extract Bolna fields safely
function normalizeBolnaPayload(body) {
  return {
    id: body.id,
    agent_id: body.agent_id,
    status: body.status,
    duration: body.duration,
    transcript: body.transcript,
  };
}

//Send Slack message via chat.postMessage API
async function sendSlackAlert(call) {
  const message = {
    channel: SLACK_CHANNEL_ID,
    text: `Bolna call completed: ${call.id}`,
    blocks: [
      {
        type: "header",
        text: {
          type: "plain_text",
          text: "Bolna Call Completed",
        },
      },
      {
        type: "section",
        fields: [
          {
            type: "mrkdwn",
            text: `*Call ID:*\n${call.id}`,
          },
          {
            type: "mrkdwn",
            text: `*Agent ID:*\n${call.agent_id}`,
          },
          {
            type: "mrkdwn",
            text: `*Duration:*\n${call.duration}s`,
          },
        ],
      },
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `*Transcript:*\n\`\`\`${truncate(call.transcript)}\`\`\``,
        },
      },
    ],
  };

  await retry(async () => {
    const res = await axios.post(
      "https://slack.com/api/chat.postMessage",
      message,
      {
        headers: {
          Authorization: `Bearer ${SLACK_BOT_TOKEN}`,
          "Content-Type": "application/json",
        },
        timeout: 10000,
      }
    );

    if (!res.data.ok) {
      throw new Error(`Slack API error: ${JSON.stringify(res.data)}`);
    }

    return res.data;
  });
}

/* -------------------------------------------------------------------------- */
/* WEBHOOK ENDPOINT                                                           */
/* -------------------------------------------------------------------------- */

app.post("/webhooks/bolna", async (req, res) => {
  try {
    /**
     * This header should be added to webhook sender config:
     * x-webhook-secret: my-secret-token
     */
    if (WEBHOOK_SECRET) {
      const incomingSecret = req.headers["x-webhook-secret"];

      if (incomingSecret !== WEBHOOK_SECRET) {
        return res.status(401).json({ error: "Unauthorized webhook" });
      }
    }

    const call = normalizeBolnaPayload(req.body);

    if (!call.id) {
      return res.status(400).json({ error: "Missing call id" });
    }

    //Only process completed calls
    if (call.status !== "completed") {
      return res.status(200).json({
        message: `Ignored status: ${call.status}`,
      });
    }

    //Prevent duplicate deliveries
    if (alreadyProcessed(call.id)) {
      return res.status(200).json({
        message: "Duplicate ignored",
      });
    }

    await sendSlackAlert(call);
    markProcessed(call.id);

    console.log("Slack alert sent:", call.id);

    return res.status(200).json({
      success: true,
      call_id: call.id,
    });
  } catch (error) {
    console.error("Webhook processing failed:", error.message);

    return res.status(500).json({
      error: "Internal server error",
    });
  }
});

/* -------------------------------------------------------------------------- */
/* HEALTH CHECK                                                               */
/* -------------------------------------------------------------------------- */

app.get("/health", (_, res) => {
  res.status(200).json({
    ok: true,
    uptime: process.uptime(),
  });
});

/* -------------------------------------------------------------------------- */
/* START SERVER                                                               */
/* -------------------------------------------------------------------------- */

const server = app.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
});

/* -------------------------------------------------------------------------- */
/* GRACEFUL SHUTDOWN                                                          */
/* -------------------------------------------------------------------------- */

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

function shutdown() {
  console.log("Shutting down...");
  server.close(() => process.exit(0));
}