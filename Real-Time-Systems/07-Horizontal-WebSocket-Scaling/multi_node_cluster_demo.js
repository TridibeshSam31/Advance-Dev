/**
 * 07-Horizontal-WebSocket-Scaling: 2 WS Servers + Pub/Sub + Load Balancer (Easy `ws` Version)
 *
 * Problem:
 *  Alice Server-A se connected hai aur Bob Server-B se.
 *  Server-A ke paas Bob ka socket hi nahi hai! Toh Alice ka message Bob tak kaise pahunchega?
 *
 * Solution:
 *  1. Dono servers ek shared Redis Pub/Sub bus se judte hain.
 *  2. Jab Alice `room:coding` me message bhejti hai, Server-A usse Pub/Sub par `publish` karta hai.
 *  3. Server-B wo message Pub/Sub se sunta hai aur apne local client Bob ko `.send()` kar deta hai!
 *  4. Load Balancer naye client ko us server pe bhejta hai jahan sabse kam connections hain (Least-Connections).
 *
 * Run: node 07-Horizontal-WebSocket-Scaling/multi_node_cluster_demo.js
 */

import { EventEmitter } from "node:events";
import { WebSocketServer, WebSocket } from "ws";

// Shared Pub/Sub bus (production me ye Redis hota hai)
const redisBus = new EventEmitter();

function startGatewayServer(serverName) {
  const wss = new WebSocketServer({ port: 0 });
  const localRooms = new Map(); // room -> Set<socket>

  // Jab bhi Redis Pub/Sub se koi message aaye -> apne local room users ko bhej do
  const subscribeRoomOnBus = (room) => {
    if (localRooms.has(room)) return;
    localRooms.set(room, new Set());

    redisBus.on(`room:${room}`, (payload) => {
      for (const clientSocket of localRooms.get(room) || []) {
        if (clientSocket.readyState === WebSocket.OPEN) {
          clientSocket.send(JSON.stringify(payload));
        }
      }
    });
  };

  wss.on("connection", (ws, req) => {
    const url = new URL(req.url, "http://localhost");
    const user = url.searchParams.get("user");
    const room = url.searchParams.get("room") || "coding";

    subscribeRoomOnBus(room);
    localRooms.get(room).add(ws);
    console.log(`[${serverName}] ${user} joined "${room}" (load=${wss.clients.size})`);

    ws.on("message", (raw) => {
      // Local loop ke bajaye Redis Pub/Sub par publish karo taaki saare servers ko mile!
      redisBus.emit(`room:${room}`, {
        from: user,
        viaServer: serverName,
        text: raw.toString(),
      });
    });

    ws.on("close", () => {
      localRooms.get(room)?.delete(ws);
    });
  });

  return new Promise((resolve) => {
    wss.on("listening", () => resolve({ name: serverName, wss, port: wss.address().port }));
  });
}

// Least-Connections Load Balancer: sabse kam load wala server chuno
function pickLeastLoadedServer(servers) {
  return servers.reduce((best, s) =>
    s.wss.clients.size < best.wss.clients.size ? s : best
  );
}

// --- Demo Run ---
const serverA = await startGatewayServer("Server-A");
const serverB = await startGatewayServer("Server-B");
const servers = [serverA, serverB];

// Alice connect karegi -> Server-A (0 clients)
const aliceNode = pickLeastLoadedServer(servers);
const alice = new WebSocket(`ws://127.0.0.1:${aliceNode.port}/?user=Alice&room=coding`);
await new Promise((r) => alice.once("open", r));

// Bob connect karega -> Server-B (0 clients vs Server-A pe 1)
const bobNode = pickLeastLoadedServer(servers);
const bob = new WebSocket(`ws://127.0.0.1:${bobNode.port}/?user=Bob&room=coding`);
await new Promise((r) => bob.once("open", r));

alice.on("message", (m) => console.log("[Alice UI]", m.toString()));
bob.on("message", (m) => console.log("[Bob UI]  ", m.toString()));

// Alice (Server-A) message bhejegi -> Bob (Server-B) ko bhi milega!
alice.send("Hello from Server-A to Server-B!");

setTimeout(() => {
  alice.close(1000);
  bob.close(1000);
  serverA.wss.close();
  serverB.wss.close();
}, 200);
