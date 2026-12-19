/**
 * CHATSETH WhatsApp bot — Vercel Node.js serverless webhook.
 *
 * Endpoint: /api/webhook  (https://chatseth.com/api/webhook)
 *   GET  Meta webhook verification (hub.mode / hub.verify_token / hub.challenge)
 *   POST incoming WhatsApp messages -> auto replies via Graph API
 *
 * Environment variables (set in Vercel dashboard, NEVER in chat/code):
 *   VERIFY_TOKEN       token you invent; same value entered in Meta dashboard
 *   WHATSAPP_TOKEN     Meta access token (test token first, permanent later)
 *   PHONE_NUMBER_ID    Phone Number ID from Meta WhatsApp setup page
 *   OPENAI_API_KEY     optional; AI replies for unknown questions
 *   OPENAI_MODEL       optional; default gpt-4o-mini
 *   GRAPH_API_VERSION  optional; default v25.0
 * Legacy aliases WHATSAPP_VERIFY_TOKEN / WHATSAPP_PHONE_NUMBER_ID also accepted.
 *
 * No dependencies (global fetch, Node 18+). If WHATSAPP_TOKEN /
 * PHONE_NUMBER_ID are missing, replies are logged (dry-run) instead of
 * sent, so the webhook still answers Meta 200.
 *
 * Privacy: display name is CHATSETH. No personal phone number is stored
 * or shown anywhere in this code or the website.
 */
'use strict';

const crypto = require('crypto');

const CONFIG = {
  "answers": {
    "agent": "Samajh gaya 👍 Main aapko human agent se connect kar raha hoon. Hamari team {support_hours} mein jawab degi.\n\nTab tak apna naam, business aur sawal yahin likh dein taaki agent turant madad kar sake. Menu par wapas jaane ke liye 'menu' likhein.",
    "agent_waiting": "Aapki request human agent ko bhej di gayi hai ✅ Team {support_hours} mein yahin reply karegi. Kuch aur add karna ho toh likh dein, ya 'menu' likh kar bot par wapas aayein.",
    "bye": "Alvida! 👋 CHATSETH mein interest ke liye shukriya. Kabhi bhi 'hi' likh kar wapas aa sakte hain.",
    "contact": "CHATSETH se sampark karein:\n\n🌐 Website: {website}\n📧 Email: {contact_email}\n🕙 Support: {support_hours}\n\nYahin WhatsApp par bhi sawal pooch sakte hain — 'menu' likhein.",
    "demo": "Demo ke liye {website} par 'Try Interactive Demo' kholein — wahan aap live chat mein sawal pooch kar dekh sakte hain ki CHATSETH kaise jawab deta hai. 🎯\n\nYahin WhatsApp par bhi try karein: pricing, features ya apne business ke baare mein kuch bhi poochein!",
    "fallback": "Maaf kijiye, ye main theek se samajh nahi paya 🙏 Main in cheezon mein madad kar sakta hoon:\n\n{menu}\n\nNumber bhejein, ya 'agent' likh kar human se baat karein.",
    "features": "CHATSETH kya-kya karta hai:\n\n🤖 *24/7 AI Customer Support* — aapke catalog, FAQ aur documents se trained jawab, kai languages mein\n📱 *Multi-Channel* — WhatsApp Business API + website chat widget\n🎯 *Lead & Order Flows* — lead qualify, appointment, order status\n🔒 *Secure Cloud* — encrypted webhooks, alag tenant data\n\nPricing ke liye '1' ya demo ke liye '2' bhejein.",
    "greeting": "Namaste! 🙏 Main CHATSETH ka AI assistant hoon. Hum businesses ke liye WhatsApp aur website par AI customer support automate karte hain.\n\nKya janna chahenge?\n{menu}\n\nNumber ya apna sawal type kar dein.",
    "how_it_works": "CHATSETH setup 3 steps mein hota hai:\n\n1️⃣ *Connect* — WhatsApp Business number ya website par chat script jodein\n2️⃣ *Configure* — apne products, policies aur rules dein\n3️⃣ *Automate* — AI 24/7 jawab deta hai, mushkil case mein human ko handoff\n\nDemo: {website}",
    "non_text": "Maine aapka message dekha, lekin abhi main sirf text padh sakta hoon 🙏 Kripya apna sawal text mein likhein, ya 'menu' bhejein.",
    "order_status": "Order status ke liye apna *Order ID* bhejein (jaise ORD12345). Note: ye demo flow hai — asli order lookup aapke system/CRM se connect hone par live hoga. Madad ke liye 'agent' likhein.",
    "pricing": "CHATSETH ke plans:\n\n🆓 *Starter Beta — $0/month*\n• 1,000 AI messages/month\n• Web Chat Widget + Sandbox\n• Custom FAQ & Knowledge Base\n• Email support\n\n🚀 *Growth Business — $49/month*\n• 25,000+ AI messages/month\n• Official WhatsApp Cloud API\n• REST API + CRM Webhooks\n• Priority engineering support\n\nShuru karne ke liye 'demo' likhein ya {website} par jayein.",
    "thanks": "Dhanyavaad! 🙏 Kuch aur madad chahiye toh 'menu' likhein, ya seedha apna sawal bhejein."
  },
  "business_name": "CHATSETH",
  "contact_email": "support@chatseth.com",
  "menu": [
    "1. Pricing / Plans",
    "2. Demo dekho",
    "3. Features",
    "4. Human agent se baat",
    "5. Contact"
  ],
  "support_hours": "Mon-Sat, 10 AM - 7 PM IST",
  "tagline": "AI-Powered Conversational Automation for Businesses",
  "website": "https://chatseth.com"
};

const INTENTS = {
  "agent": [
    "agent",
    "human",
    "insaan",
    "insan",
    "real person",
    "baat karni hai",
    "baat karao",
    "customer care",
    "support team",
    "executive",
    "aadmi se baat"
  ],
  "pricing": [
    "price",
    "pricing",
    "cost",
    "kitna",
    "kitne",
    "charge",
    "charges",
    "plan",
    "plans",
    "paisa",
    "paise",
    "fees",
    "rate",
    "subscription",
    "free hai",
    "mahina"
  ],
  "demo": [
    "demo",
    "try",
    "test karna",
    "example",
    "dikhao",
    "dekhna hai",
    "trial",
    "sample"
  ],
  "features": [
    "feature",
    "features",
    "kya karta",
    "kya karta hai",
    "kya kar sakta",
    "services",
    "service",
    "kaam kya",
    "benefit",
    "fayda",
    "whatsapp bot",
    "chatbot"
  ],
  "how_it_works": [
    "kaise kaam",
    "how it works",
    "setup",
    "shuru kaise",
    "start kaise",
    "lagana hai",
    "install",
    "connect kaise"
  ],
  "order_status": [
    "order",
    "status",
    "delivery",
    "track",
    "tracking",
    "parcel",
    "shipment",
    "mera order"
  ],
  "contact": [
    "contact",
    "email",
    "phone number",
    "address",
    "sampark",
    "call karo",
    "number do"
  ],
  "thanks": [
    "thank",
    "thanks",
    "dhanyavaad",
    "dhanyavad",
    "shukriya",
    "bahut badhiya",
    "great"
  ],
  "bye": [
    "bye",
    "alvida",
    "goodbye",
    "band karo"
  ],
  "greeting": [
    "hi",
    "hello",
    "hey",
    "namaste",
    "namaskar",
    "ram ram",
    "hii",
    "hlo",
    "menu",
    "start",
    "shuru"
  ]
};

const MENU_NUMBERS = {
  "1": "pricing",
  "2": "demo",
  "3": "features",
  "4": "agent",
  "5": "contact"
};

// Best-effort in-memory state. Serverless instances are ephemeral, so
// sessions/dedupe reset on cold start — acceptable for FAQ bot; Meta
// retries are rare and a duplicate greeting is harmless.
const SESSIONS = new Map();
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const seenMessageIds = new Set();

function env(...names) {
  for (const name of names) {
    const value = process.env[name];
    if (value) return value;
  }
  return '';
}

function session(userId) {
  const now = Date.now();
  let s = SESSIONS.get(userId);
  if (!s || now - s.updated > SESSION_TTL_MS) {
    s = { greeted: false, handoff: false, count: 0, updated: now };
    SESSIONS.set(userId, s);
  }
  s.updated = now;
  s.count += 1;
  return s;
}

function detectIntent(text) {
  let t = ' ' + String(text || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ') + ' ';
  t = t.replace(/\s+/g, ' ');
  const stripped = t.trim();
  if (Object.prototype.hasOwnProperty.call(MENU_NUMBERS, stripped)) {
    return MENU_NUMBERS[stripped];
  }
  for (const [intent, keywords] of Object.entries(INTENTS)) {
    for (const kw of keywords) {
      if (t.includes(' ' + kw + ' ')) return intent;
      if (kw.includes(' ') && stripped.includes(kw)) return intent;
    }
  }
  return null;
}

function render(template) {
  return template
    .replaceAll('{menu}', CONFIG.menu.join('\n'))
    .replaceAll('{website}', CONFIG.website)
    .replaceAll('{contact_email}', CONFIG.contact_email)
    .replaceAll('{support_hours}', CONFIG.support_hours);
}

/** Return { reply, intent }. Never empty — bot always replies. */
function getReply(userId, text) {
  const s = session(userId);
  const answers = CONFIG.answers;
  const intent = detectIntent(text || '');
  if (s.handoff) {
    if (intent === 'greeting' || ['menu', 'bot'].includes(String(text || '').trim().toLowerCase())) {
      s.handoff = false;
      s.greeted = true;
      return { reply: render(answers.greeting), intent: 'greeting' };
    }
    return { reply: render(answers.agent_waiting), intent: 'agent_waiting' };
  }
  if (!intent) {
    if (!s.greeted) {
      s.greeted = true;
      return { reply: render(answers.greeting), intent: 'greeting' };
    }
    return { reply: render(answers.fallback), intent: 'fallback' };
  }
  if (intent === 'greeting') s.greeted = true;
  if (intent === 'agent') s.handoff = true;
  return { reply: render(answers[intent]), intent };
}

function knowledgeSummary() {
  const lines = [
    `${CONFIG.business_name} — ${CONFIG.tagline}`,
    `Website: ${CONFIG.website}`,
    `Contact: ${CONFIG.contact_email}`,
    `Support hours: ${CONFIG.support_hours}`,
  ];
  for (const key of ['pricing', 'features', 'how_it_works', 'demo']) {
    lines.push(render(CONFIG.answers[key]));
  }
  return lines.join('\n\n');
}

/** Send via WhatsApp Cloud API; dry-run log if env vars missing. */
async function sendWhatsAppText(to, body) {
  const token = env('WHATSAPP_TOKEN');
  const phoneId = env('PHONE_NUMBER_ID', 'WHATSAPP_PHONE_NUMBER_ID');
  if (!token || !phoneId) {
    console.log(`[dry-run] would send to ${to}: ${body.slice(0, 80)}...`);
    return false;
  }
  const version = process.env.GRAPH_API_VERSION || 'v25.0';
  const url = `https://graph.facebook.com/${version}/${phoneId}/messages`;
  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to,
        type: 'text',
        text: { preview_url: true, body },
      }),
      signal: AbortSignal.timeout(15000),
    });
    console.log(`[send] status=${resp.status}`);
    if (!resp.ok) {
      const detail = await resp.text().catch(() => '');
      console.log(`[send-error] ${resp.status} ${detail.slice(0, 300)}`);
    }
    return resp.status === 200;
  } catch (err) { // never crash the webhook
    console.log(`[send-error] ${err && err.message ? err.message : err}`);
    return false;
  }
}

async function aiReply(userText) {
  const key = process.env.OPENAI_API_KEY || '';
  if (!key) return null;
  const system =
    'You are the WhatsApp assistant for CHATSETH. Answer briefly ' +
    "(max 4 short lines), friendly, in the user's language " +
    "(Hindi/Hinglish/English). Only use facts below; if unsure, " +
    "suggest typing 'agent' for a human. Never invent prices, " +
    'customers or features.\n\n' + knowledgeSummary();
  try {
    const resp = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: userText },
        ],
        max_tokens: 220,
        temperature: 0.4,
      }),
      signal: AbortSignal.timeout(20000),
    });
    if (!resp.ok) throw new Error(`OpenAI status ${resp.status}`);
    const data = await resp.json();
    const text = data.choices[0].message.content.trim();
    return text || null;
  } catch (err) {
    console.log(`[ai-error] ${err && err.message ? err.message : err}`);
    return null;
  }
}

function timingSafeEqualStr(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/** Meta GET verification; query = req.query object. Challenge or null. */
function verifyWebhook(query) {
  const mode = query['hub.mode'] || '';
  const token = query['hub.verify_token'] || '';
  const challenge = query['hub.challenge'] || '';
  const expected = env('VERIFY_TOKEN', 'WHATSAPP_VERIFY_TOKEN');
  if (mode === 'subscribe' && expected && timingSafeEqualStr(token, expected)) {
    return challenge;
  }
  return null;
}

/**
 * Handle one Meta payload; returns [{ to, reply, intent }, ...].
 * Ignores status callbacks and duplicate message IDs.
 */
async function processWebhook(payload, sendFunc = sendWhatsAppText) {
  const results = [];
  for (const entry of (payload && payload.entry) || []) {
    for (const change of entry.changes || []) {
      const value = change.value || {};
      for (const msg of value.messages || []) {
        const msgId = msg.id || '';
        if (msgId && seenMessageIds.has(msgId)) continue;
        if (msgId) {
          seenMessageIds.add(msgId);
          if (seenMessageIds.size > 5000) seenMessageIds.clear();
        }
        const sender = msg.from || '';
        if (!sender) continue;
        let reply;
        let intent;
        if (msg.type === 'text') {
          const text = (msg.text && msg.text.body) || '';
          ({ reply, intent } = getReply(sender, text));
          if (intent === 'fallback') {
            const ai = await aiReply(text);
            if (ai) {
              reply = ai;
              intent = 'ai';
            }
          }
        } else {
          reply = render(CONFIG.answers.non_text);
          intent = 'non_text';
        }
        await sendFunc(sender, reply);
        results.push({ to: sender, reply, intent });
      }
    }
  }
  return results;
}

function parseQuery(req) {
  if (req.query && typeof req.query === 'object' && Object.keys(req.query).length) {
    return req.query;
  }
  try {
    const url = new URL(req.url || '/', 'http://localhost');
    return Object.fromEntries(url.searchParams.entries());
  } catch {
    return {};
  }
}

async function readBody(req) {
  if (req.body !== undefined && req.body !== null && req.body !== '') {
    if (typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
    const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : String(req.body);
    return JSON.parse(raw || '{}');
  }
  // Raw stream fallback (when body parsing is disabled / plain Node).
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8');
  return JSON.parse(raw || '{}');
}

function send(res, code, body, contentType = 'text/plain') {
  if (typeof res.status === 'function') {
    if (typeof res.setHeader === 'function') res.setHeader('Content-Type', contentType);
    const r = res.status(code);
    if (contentType === 'application/json' && typeof r.json === 'function' && typeof body === 'object') {
      return r.json(body);
    }
    return r.send(typeof body === 'object' ? JSON.stringify(body) : body);
  }
  const data = typeof body === 'object' ? JSON.stringify(body) : String(body);
  res.writeHead(code, { 'Content-Type': contentType, 'Content-Length': Buffer.byteLength(data) });
  res.end(data);
  return undefined;
}

/** Vercel Node.js serverless entry point. */
module.exports = async (req, res) => {
  console.log(`[${req.method}] ${(req.url || '').split('?')[0]}`);
  if (req.method === 'GET') {
    const query = parseQuery(req);
    if ('hub.mode' in query || 'hub.challenge' in query) {
      const challenge = verifyWebhook(query);
      if (challenge !== null) return send(res, 200, challenge);
      return send(res, 403, 'Verification failed');
    }
    // Plain GET = health check (no secrets, no personal number).
    return send(res, 200, {
      service: 'CHATSETH WhatsApp Bot',
      status: 'ok',
      whatsapp_configured: Boolean(
        env('WHATSAPP_TOKEN') && env('PHONE_NUMBER_ID', 'WHATSAPP_PHONE_NUMBER_ID')
      ),
      verify_token_set: Boolean(env('VERIFY_TOKEN', 'WHATSAPP_VERIFY_TOKEN')),
      ai_enabled: Boolean(process.env.OPENAI_API_KEY),
    }, 'application/json');
  }
  if (req.method === 'POST') {
    // Process BEFORE responding: serverless may freeze after response.
    // Always answer 200 so Meta does not retry/disable the webhook.
    try {
      const payload = await readBody(req);
      await processWebhook(payload);
    } catch (err) {
      console.log(`[webhook-error] ${err && err.message ? err.message : err}`);
    }
    return send(res, 200, 'EVENT_RECEIVED');
  }
  return send(res, 405, 'Method Not Allowed');
};

// Exported for local tests only; Vercel uses the default export above.
module.exports._test = { detectIntent, getReply, verifyWebhook, processWebhook, CONFIG };
