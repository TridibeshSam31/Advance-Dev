/**
 * 02-WebSocket-Lifecycle: Connection States, Close Codes & Cleanup (Easy `ws` Version)
 *
 * 4 States hote hain:
 *  0 = CONNECTING (abhi handshake chal raha hai)
 *  1 = OPEN       (ab message bhej sakte ho)
 *  2 = CLOSING    (close handshake chal raha hai)
 *  3 = CLOSED     (socket band ho chuka hai)
 *
 * Run: node 02-WebSocket-Lifecycle/lifecycle_state_machine.js
 */

import { WebSocketServer, WebSocket } from "ws";

const wss = new WebSocketServer({ port: 0 });

// Server pe room tracking (yaad rakhna: disconnect pe clean karna zaroori hai warna memory leak!)
const rooms = new Map(); // roomId -> Set<socket>

wss.on("connection", (socket) => {
  const myRoom = "general";
  if (!rooms.has(myRoom)) rooms.set(myRoom, new Set());
  rooms.get(myRoom).add(socket);

  // Per-connection timer (close pe clearInterval karna mat bhoolna)
  const timer = setInterval(() => {}, 10_000);

  socket.on("message", (data) => {
    console.log("[Server] Received:", data.toString());
    // Hamesha check karo socket OPEN hai ya nahi bhejne se pehle
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(`Server ack: ${data.toString()}`);
    }
  });

  // Hamesha 'error' listener lagao warna uncaught socket error pura Node process crash kar dega
  socket.on("error", (err) => {
    console.log("[Server] Socket error:", err.message);
  });

  // Cleanup hamesha 'close' event me karo
  socket.on("close", (code, reason) => {
    clearInterval(timer);
    rooms.get(myRoom)?.delete(socket);
    if (rooms.get(myRoom)?.size === 0) rooms.delete(myRoom);

    console.log(
      `[Server] Client disconnected | code=${code}, reason="${reason.toString()}" | active rooms=${rooms.size}`
    );
  });
});

// --- Helper: Safe send with pre-open queue ---
function createSafeClient(url) {
  const queue = [];
  const ws = new WebSocket(url);
  console.log("[Client] Start readyState:", ws.readyState, "(0 = CONNECTING)");

  ws.on("open", () => {
    console.log("[Client] Open  readyState:", ws.readyState, "(1 = OPEN)");
    // Jo messages CONNECTING state me queue hue the, ab bhej do
    while (queue.length > 0) ws.send(queue.shift());
  });

  ws.on("close", (code, reason) => {
    console.log(
      `[Client] Close readyState: ${ws.readyState} (3 = CLOSED) | code=${code} | reason="${reason}"`
    );
  });

  return {
    ws,
    safeSend(msg) {
      if (ws.readyState === WebSocket.CONNECTING) {
        console.log("[Client] Socket abhi CONNECTING hai -> queue me daal diya:", msg);
        queue.push(msg);
      } else if (ws.readyState === WebSocket.OPEN) {
        ws.send(msg);
      }
    },
  };
}

// --- Test: Clean Close (1000) vs Abrupt Crash (1006) ---
wss.on("listening", async () => {
  const { port } = wss.address();
  const url = `ws://127.0.0.1:${port}`;

  console.log("--- 1. Clean Close (code 1000) ---");
  const c1 = createSafeClient(url);
  c1.safeSend("Hello before open!");
  await new Promise((r) => c1.ws.once("message", r));
  c1.ws.close(1000, "User logged out");
  await new Promise((r) => c1.ws.once("close", r));

  console.log("\n--- 2. Abrupt Disconnect / Crash (code 1006) ---");
  const c2 = createSafeClient(url);
  await new Promise((r) => c2.ws.once("open", r));
  // terminate() bina Close frame bheje TCP tod deta hai (internet drop jaisa)
  c2.ws.terminate();
  await new Promise((r) => c2.ws.once("close", r));

  wss.close();
});
