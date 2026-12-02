/**
 * 08-Backpressure: `ws.bufferedAmount` se Slow Clients ko Handle Karna (Easy `ws` Version)
 *
 * Problem:
 *  Server fast messages bhej raha hai, par ek client ka 2G network slow hai.
 *  Agar server bina soche `ws.send()` karta rahega -> saara data RAM me jama hoke server crash (OOM)!
 *
 * Solution:
 *  `ws.bufferedAmount` check karo (kitne bytes abhi OS socket me jaane baaki hain):
 *   - Agar `ws.bufferedAmount > MAX_BUFFERED_BYTES` -> slow client ko `ws.terminate()` kar do!
 *   - Stock price jaisi cheezon me naya data bhejne ki bajaye purane unsent update ko overwrite (coalesce) kar dete hain.
 *
 * Run: node 08-Backpressure/backpressure_policies.js
 */

import { WebSocketServer, WebSocket } from "ws";

const MAX_BUFFERED_BYTES = 128 * 1024; // 128 KB limit
const CHUNK_256KB = "X".repeat(256 * 1024);

const wss = new WebSocketServer({ port: 0 });

wss.on("connection", (ws) => {
  ws.on("message", (msg) => {
    if (msg.toString() !== "start_burst") return;

    // Har 10ms me 256 KB bhejne ki koshish karo
    const burst = setInterval(() => {
      if (ws.readyState !== WebSocket.OPEN) {
        clearInterval(burst);
        return;
      }

      console.log(`[Server] bufferedAmount = ${Math.round(ws.bufferedAmount / 1024)} KB`);

      // Backpressure Guard!
      if (ws.bufferedAmount > MAX_BUFFERED_BYTES) {
        console.log(
          `[Backpressure] Limit (${MAX_BUFFERED_BYTES / 1024} KB) cross! Slow client ko terminate() kar rahe hain.`
        );
        clearInterval(burst);
        ws.terminate(); // Server ki RAM bachane ke liye slow consumer ko kick karo
        wss.close();
        return;
      }

      ws.send(CHUNK_256KB);
    }, 10);
  });
});

// --- Demo: Slow client jo data read karna band kar deta hai ---
wss.on("listening", () => {
  const { port } = wss.address();
  const client = new WebSocket(`ws://127.0.0.1:${port}`);

  client.on("open", () => {
    // 1. Pehle network slow/pause karo (simulating 2G / frozen browser tab)
    client._socket.pause();
    console.log("[Client] Network paused (slow 2G consumer) -> asking server to start burst...");
    // 2. Server ko bolo data bhejna shuru kare
    client.send("start_burst");
    // 3. Thodi der baad socket resume karo taaki TCP disconnect event read ho sake
    setTimeout(() => client._socket.resume(), 150);
  });

  client.on("close", (code) => {
    console.log(`[Client] Disconnected due to backpressure protection (code=${code})`);
  });
});
