/**
 * 04-Reconnection: Exponential Backoff + Jitter + Missed Message Replay (Easy `ws` Version)
 *
 * Problem:
 *  Agar server restart ho aur 1,00,000 clients ek hi second me reconnect karein -> Server fir crash! (Thundering Herd)
 *
 * Solution:
 *  1. Exponential Backoff: har fail pe wait double karo (100ms -> 200ms -> 400ms -> max 2000ms)
 *  2. Full Jitter: random(0, expDelay) taaki sab clients alag-alag time pe aayein
 *  3. Resync: reconnect hote waqt `?lastSeq=2` bhejo taaki offline missed messages wapas mil jayein
 *  4. Clean close (code 1000) pe reconnect MAT karo!
 *
 * Run: node 04-Reconnection/resilient_reconnect_client.js
 */

import { WebSocketServer, WebSocket } from "ws";

// --- Server with simple missed-message replay log ---
const messageHistory = []; // [{ seq, text }]
let seq = 0;
let currentServerSocket = null;

const wss = new WebSocketServer({ port: 0 });

wss.on("connection", (ws, req) => {
  currentServerSocket = ws;
  const url = new URL(req.url, "http://localhost");
  const lastSeq = Number(url.searchParams.get("lastSeq") || 0);

  // Jo messages client ke offline rehte time aaye the, wo turant replay karo
  const missed = messageHistory.filter((m) => m.seq > lastSeq);
  if (missed.length > 0) {
    console.log(`[Server] Client missed ${missed.length} msgs -> replaying after seq=${lastSeq}`);
    missed.forEach((m) => ws.send(JSON.stringify(m)));
  }
});

function broadcastNewMessage(text) {
  seq++;
  const msg = { seq, text };
  messageHistory.push(msg);
  if (currentServerSocket?.readyState === WebSocket.OPEN) {
    currentServerSocket.send(JSON.stringify(msg));
  }
}

// --- Client with Exponential Backoff + Jitter ---
class SmartWSClient {
  constructor(baseUrl) {
    this.baseUrl = baseUrl;
    this.attempt = 0;
    this.lastSeq = 0;
    this.manualClose = false;
    this.ws = null;
  }

  connect() {
    if (this.manualClose) return;

    console.log(`[Client] Connecting (attempt=${this.attempt}, lastSeq=${this.lastSeq})...`);
    this.ws = new WebSocket(`${this.baseUrl}?lastSeq=${this.lastSeq}`);

    this.ws.on("open", () => {
      console.log("[Client] Connected!");
      // Production tip: attempt = 0 tab reset karo jab connection thodi der stable rahe
      setTimeout(() => {
        if (this.ws?.readyState === WebSocket.OPEN) this.attempt = 0;
      }, 200);
    });

    this.ws.on("message", (raw) => {
      const msg = JSON.parse(raw.toString());
      this.lastSeq = Math.max(this.lastSeq, msg.seq);
      console.log(`[Client] Got seq=${msg.seq}: "${msg.text}"`);
    });

    this.ws.on("close", (code) => {
      if (this.manualClose || code === 1000) {
        console.log("[Client] Clean logout (1000) -> no reconnect.");
        return;
      }

      // Exponential Backoff + Full Jitter formula
      const expDelay = Math.min(2000, 100 * 2 ** this.attempt);
      const jitterDelay = Math.floor(Math.random() * expDelay);
      this.attempt++;

      console.log(`[Client] Dropped (code=${code}). Reconnecting in ${jitterDelay}ms...`);
      setTimeout(() => this.connect(), jitterDelay);
    });
  }

  disconnect() {
    this.manualClose = true;
    this.ws?.close(1000, "User logged out");
  }
}

// --- Simulation ---
wss.on("listening", () => {
  const { port } = wss.address();
  const client = new SmartWSClient(`ws://127.0.0.1:${port}`);
  client.connect();

  setTimeout(() => broadcastNewMessage("Hi (live)"), 80);

  // Network drop simulate karo!
  setTimeout(() => {
    console.log("\n[Chaos] Network toot gaya! Socket terminated.");
    currentServerSocket.terminate();

    // Jab client offline tha tab 2 messages aaye:
    broadcastNewMessage("Missed msg 1");
    broadcastNewMessage("Missed msg 2");
  }, 180);

  setTimeout(() => {
    console.log("\n[Demo] Ab clean disconnect karte hain...");
    client.disconnect();
    setTimeout(() => wss.close(), 100);
  }, 750);
});
