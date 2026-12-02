/**
 * 01-WebSocket-Protocol: HTTP Upgrade -> WebSocket Handshake (Easy Version)
 *
 * Samjho kya ho raha hai:
 *  1. Client ek normal HTTP request bhejta hai header ke sath:
 *     Upgrade: websocket, Sec-WebSocket-Key: <random>
 *  2. Server us key me ek fixed RFC string jorta hai, SHA-1 hash nikalta hai,
 *     aur `101 Switching Protocols` + `Sec-WebSocket-Accept` wapas bhejta hai.
 *  3. Uske baad HTTP khatam — same TCP pipe par `ws` messages chalte hain!
 *
 * Run: node 01-WebSocket-Protocol/raw_ws_server_and_client.js
 */

import crypto from "node:crypto";
import { WebSocketServer, WebSocket } from "ws";

// Step 1: Ye fixed GUID RFC 6455 standard me hardcoded hai
const MAGIC_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

function calculateAcceptKey(clientKey) {
  return crypto
    .createHash("sha1")
    .update(clientKey + MAGIC_GUID)
    .digest("base64");
}

// Example: RFC 6455 ka famous textbook example check kar lo
const sampleKey = "dGhlIHNhbXBsZSBub25jZQ==";
console.log("Handshake Math Check:");
console.log("  Client Key   :", sampleKey);
console.log("  Server Accept:", calculateAcceptKey(sampleKey)); // -> s3pPLMBiTxaQ9kYGzzhZRbK+xOo=

// Step 2: `ws` library internally HTTP Upgrade + Binary Frames khud handle karti hai
const wss = new WebSocketServer({ port: 0 });

wss.on("headers", (headers, req) => {
  // Dekho server ne 101 response me kya headers bheje
  console.log("\n[Server] Sent 101 Upgrade Headers for key:", req.headers["sec-websocket-key"]);
  console.log("[Server] Response headers:", headers.slice(0, 4));
});

wss.on("connection", (socket) => {
  console.log("[Server] Upgrade successful! Ab full-duplex WebSocket active hai.");

  socket.on("message", (data, isBinary) => {
    console.log(`[Server] Received (${isBinary ? "Binary" : "Text"}):`, data.toString());
    socket.send(`Echo: ${data.toString()}`);
  });
});

// Step 3: Client connect karega aur handshake verify hoga
wss.on("listening", () => {
  const { port } = wss.address();
  const client = new WebSocket(`ws://127.0.0.1:${port}`);

  client.on("open", () => {
    console.log("[Client] Connected via 101 Switching Protocols!");
    client.send("Hello WebSocket Protocol!");
  });

  client.on("message", (msg) => {
    console.log("[Client] Server bola:", msg.toString());
    client.close(1000, "Done");
  });

  client.on("close", () => wss.close());
});
