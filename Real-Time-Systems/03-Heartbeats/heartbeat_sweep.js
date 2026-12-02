/**
 * 03-Heartbeats: Zombie Connections Pakadne ka `isAlive` Pattern (Easy `ws` Version)
 *
 * Problem:
 *  Agar user ka Wi-Fi band ho jaye ya phone tunnel me chala jaye,
 *  toh TCP close packet nahi aata — server ko lagta hai user abhi bhi online hai!
 *
 * Solution (30s sweep pattern):
 *  1. Sabhi sockets pe `ws.isAlive = true` rakho.
 *  2. Har interval pe check karo:
 *     - Agar `isAlive === false` -> pichle ping ka jawab nahi aaya -> `ws.terminate()`!
 *     - Warna `ws.isAlive = false` karke `ws.ping()` bhej do.
 *  3. Jab client `pong` bheje -> `ws.isAlive = true` wapas set kar do.
 *
 * Run: node 03-Heartbeats/heartbeat_sweep.js
 */

import { WebSocketServer, WebSocket } from "ws";

const wss = new WebSocketServer({ port: 0 });

wss.on("connection", (ws, req) => {
  ws.name = req.url.replace("/?name=", "") || "client";
  ws.isAlive = true;

  console.log(`[Server] ${ws.name} connected`);

  // Jab client PING ka PONG reply kare (browser/ws ye automatically karta hai)
  ws.on("pong", () => {
    if (ws.name === "zombie-client") return; // Demo: pretend zombie ka network dead hai
    ws.isAlive = true;
    console.log(`[Server] PONG mila from ${ws.name} -> isAlive = true`);
  });

  ws.on("close", () => {
    console.log(`[Server] ${ws.name} removed (active=${wss.clients.size})`);
  });
});

// Ek hi global timer sabhi 10,000+ clients ko check kar lega
const heartbeatTimer = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) {
      console.log(`[Server] ${ws.name} ne PONG nahi bheja -> terminate()!`);
      ws.terminate(); // Force close (wait nahi karega)
      continue;
    }

    ws.isAlive = false;
    ws.ping(); // RFC 6455 Ping bhejo
  }
}, 250); // Demo ke liye 250ms; production me 25_000 - 30_000 ms rakhte hain

// --- Demo Run ---
wss.on("listening", () => {
  const { port } = wss.address();

  const healthy = new WebSocket(`ws://127.0.0.1:${port}/?name=healthy-client`);
  const zombie = new WebSocket(`ws://127.0.0.1:${port}/?name=zombie-client`);

  zombie.on("close", (code) => {
    console.log(`[Client:zombie] Server ne kick kar diya (code=${code})`);
  });

  setTimeout(() => {
    console.log("\n[Demo] Healthy client zinda raha, zombie pakda gaya! Closing...");
    clearInterval(heartbeatTimer);
    healthy.close(1000);
    wss.close();
  }, 900);
});
