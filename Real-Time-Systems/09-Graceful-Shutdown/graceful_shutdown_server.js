/**
 * 09-Graceful-Shutdown: Bina Data Khoye Server Band Karna (Easy `ws` Version)
 *
 * Problem:
 *  Deploy karte waqt agar server turant band ho jaye (`kill -9`), toh:
 *   - Chalte hue DB writes adhure reh jate hain
 *   - Saare clients ek sath error (1006) se toot kar ek saath reconnect karte hain!
 *
 * Solution (5 Simple Steps):
 *  1. `isShuttingDown = true` set karo aur `/readyz` ko `503` kar do (taaki Load Balancer naye users na bheje)
 *  2. Naye WebSocket connections ko `503` se mana kar do
 *  3. Purane clients ko `1001 Going Away` ("Server restarting") bol kar cleanly close karo
 *  4. Adhure DB/Redis kaam khatam hone ka wait karo
 *  5. Safety timer lagao `.unref()` ke saath taaki server kabhi atke nahi!
 *
 * Run: node 09-Graceful-Shutdown/graceful_shutdown_server.js
 */

import http from "node:http";
import { WebSocketServer, WebSocket } from "ws";

let isShuttingDown = false;

// Step 1: HTTP server jo Kubernetes/LB ka `/readyz` health check handle karega
const httpServer = http.createServer((req, res) => {
  if (req.url === "/readyz") {
    res.writeHead(isShuttingDown ? 503 : 200);
    return res.end(isShuttingDown ? "draining" : "ready");
  }
  res.writeHead(200);
  res.end("ok");
});

const wss = new WebSocketServer({ noServer: true });

// Step 2: Upgrade request pe check karo server band toh nahi ho raha
httpServer.on("upgrade", (req, socket, head) => {
  if (isShuttingDown) {
    socket.write("HTTP/1.1 503 Service Unavailable\r\nRetry-After: 5\r\n\r\n");
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
});

wss.on("connection", (ws) => {
  console.log(`[Server] Client connected (total=${wss.clients.size})`);
});

// Step 3-5: Graceful Shutdown Function (production me SIGTERM / SIGINT pe call hota hai)
async function gracefulShutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`\n[Shutdown] ${signal} mila! /readyz ab 503 return karega.`);

  // Safety guard: agar kuch atak jaye toh 5s baad force exit
  const forceExit = setTimeout(() => process.exit(1), 5000);
  forceExit.unref(); // Agar sab pehle band ho gaya toh ye timer wait nahi karwayega

  // Load Balancer ko 503 dekhne ke liye thoda time do, fir HTTP server band karo
  await new Promise((r) => setTimeout(r, 80));
  httpServer.close(() => console.log("[Shutdown] Naye connections band ho gaye."));

  // Saare active clients ko pyaar se `1001` code bhej kar disconnect karo
  console.log(`[Shutdown] Closing ${wss.clients.size} active WebSocket(s) with 1001...`);
  for (const ws of wss.clients) {
    ws.send(JSON.stringify({ type: "server_restarting" }));
    ws.close(1001, "Server restarting");
  }

  // Wait for sockets to finish closing
  await new Promise((r) => setTimeout(r, 100));
  for (const ws of wss.clients) ws.terminate(); // Jo nahi maane unhe force close

  // Simulate DB / Redis pool closing
  await new Promise((r) => setTimeout(r, 50));
  console.log("[Shutdown] DB & Redis pools closed cleanly!");

  clearTimeout(forceExit);
  console.log("[Shutdown] Done!");
}

// --- Demo Run ---
httpServer.listen(0, "127.0.0.1", async () => {
  const { port } = httpServer.address();

  const c1 = new WebSocket(`ws://127.0.0.1:${port}`);
  const c2 = new WebSocket(`ws://127.0.0.1:${port}`);

  c1.on("close", (code, reason) => console.log(`[Client-1] Closed cleanly: ${code} "${reason}"`));
  c2.on("close", (code, reason) => console.log(`[Client-2] Closed cleanly: ${code} "${reason}"`));

  await Promise.all([
    new Promise((r) => c1.once("open", r)),
    new Promise((r) => c2.once("open", r)),
  ]);

  const probeBefore = await fetch(`http://127.0.0.1:${port}/readyz`);
  console.log("[Probe] Before shutdown:", probeBefore.status, await probeBefore.text());

  const shutdownTask = gracefulShutdown("SIGTERM");

  const probeDuring = await fetch(`http://127.0.0.1:${port}/readyz`);
  console.log("[Probe] During shutdown:", probeDuring.status, await probeDuring.text());

  await shutdownTask;
});
