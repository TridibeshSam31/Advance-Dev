# 07. Horizontal WebSocket Scaling

How to scale stateful WebSocket connections across **dozens or hundreds of server instances** behind a Load Balancer without losing cross-node messages.

---

## Table of Contents
1. [Why Stateful WebSockets Break Naive Scaling](#1-why-stateful-websockets-break-naive-scaling)
2. [Architecture Pattern: Stateless Gateway + Redis Pub/Sub Bus](#2-architecture-pattern-stateless-gateway--redis-pubsub-bus)
3. [Load Balancing: L4 vs L7 & Sticky Sessions](#3-load-balancing-l4-vs-l7--sticky-sessions)
4. [Two Routing Strategies: Room Channels vs Node-Targeted Routing](#4-two-routing-strategies)
5. [Distributed Presence & Session Registry (TTL Heartbeats)](#5-distributed-presence--session-registry)
6. [OS & Capacity Limits (File Descriptors, Ephemeral Ports, Memory)](#6-os--capacity-limits)
7. [Interview Questions & Edge Cases](#7-interview-questions--edge-cases)

---

## 1. Why Stateful WebSockets Break Naive Scaling

In REST APIs, any server can handle any request because state lives in the DB.  
In WebSockets, **the TCP socket itself is pinned in RAM on one specific server**:

```text
  Alice ──(TCP socket)──▶ [ WS Server 1 ]   (knows only about Alice)
  Bob   ──(TCP socket)──▶ [ WS Server 2 ]   (knows only about Bob)
```

If Alice sends `"Hi Bob!"` to Server 1, Server 1's local `Map<userId, socket>` does **not** contain Bob!

---

## 2. Architecture Pattern: Gateway + Pub/Sub Bus

Separate **Connection Management (WS Gateways)** from **Business Logic / Routing**:

```text
                         [ Load Balancer (L4/L7) ]
                        /            |            \
                       ▼             ▼             ▼
               [ WS Node 1 ]   [ WS Node 2 ]   [ WS Node 3 ]
                 (100k conn)     (100k conn)     (100k conn)
                       ▲             ▲             ▲
                        \            |            /
                         ▼           ▼           ▼
                    [ Redis Pub/Sub + Presence Registry ]
                                     │
                                     ▼
                         [ Chat / Game / Auth Workers ]
```

1. Clients connect to **any** WS Node behind the Load Balancer.
2. Each WS Node maintains a local `Map<socketId, WebSocket>` + `Map<roomId, Set<socket>>`.
3. When WS Node 1 receives a message for `room:42`, it publishes to Redis channel `room:42` (or directly to `node:node-2` for 1-to-1 DMs).
4. Every WS Node subscribed to `room:42` delivers the message to its own local sockets.

---

## 3. Load Balancing: L4 vs L7 & Sticky Sessions

| Concern | Explanation |
| :--- | :--- |
| **Why Sticky Sessions (`ip_hash` / cookie) are needed for Socket.IO** | Socket.IO starts with HTTP long-polling (multiple HTTP requests before upgrading to WS). Without sticky sessions, poll #2 hits a different server → `400 Session ID unknown`. |
| **Pure RFC 6455 WebSocket** | Only 1 HTTP Upgrade request, then 1 persistent TCP connection — **does NOT require sticky sessions** at the LB, though **Least-Connections** balancing is far better than Round-Robin! |
| **Why Least-Connections?** | Round-robin balances *new* requests, not *long-lived* sockets. After a rolling deploy, old pods hold 50k connections and new pods hold 0; Least-Connections rebalances naturally. |
| **L4 (NLB) vs L7 (ALB / NGINX)** | L4 handles millions of raw TCP connections with lower CPU/latency; L7 can inspect paths/JWT headers and terminate TLS, at slightly higher per-connection overhead. |

---

## 4. Two Routing Strategies

### Strategy A: Channel-Per-Room (`room:{id}`)
- Best for **group chat, live dashboards, multiplayer lobbies**.
- Each WS Node subscribes **once** per room that has `>= 1` local user (reference counted).

### Strategy B: Per-Node Inbox (`node:{nodeId}`) + Presence Map (for 1:1 DMs)
- For 10 million users doing 1:1 DMs, creating 10M Redis channels can waste broker state.
- Instead:
  1. Store `HSET user:bob node "ws-node-2"` in Redis.
  2. Each WS node subscribes to **only 1 channel**: `node:ws-node-2`.
  3. To message Bob, Server 1 looks up Bob's node (`ws-node-2`) and publishes `{ to: "bob", data }` to `node:ws-node-2`!

---

## 5. Distributed Presence & Session Registry

- **Multi-Device Support:** A user can be connected from Phone (Node 1) and Laptop (Node 3) simultaneously. Store a **Set** or **Hash** (`user:alice:sockets` -> `{ "sock-1": "node-1", "sock-2": "node-3" }`), NOT a single string!
- **TTL Safety:** Always attach a TTL (`EX 60`) refreshed by server heartbeats. If a WS Node crashes (`kill -9`) without running cleanup, stale presence entries expire automatically instead of showing the user "Online" forever.

---

## 6. OS & Capacity Limits

Before hitting CPU limits, WebSocket servers hit **OS limits**:
1. **File Descriptors (`ulimit -n`):** Every TCP socket = 1 FD. Default Linux `1024` allows < 1000 clients! Raise `nofile` to `1,000,000+` (`fs.file-max`).
2. **Memory per Connection:** ~10–50 KB per idle socket in Node.js (V8 buffers + TLS state). 100k connections ≈ 2–5 GB RAM.
3. **Ephemeral Port Exhaustion (`65,535` ports):** Only limits *outbound* connections from an LB to a single backend `IP:port`! Fix by adding multiple backend IPs/ports or multiple internal VIPs.

---

## 7. Interview Questions & Edge Cases

1. **Q: How many WebSocket connections can a single Node.js server handle?**  
   A: With tuned `ulimit -n`, disabled `permessage-deflate` (saves huge zlib RAM per socket!), and minimal per-connection allocations, a single Node.js process commonly handles **50k–200k+ concurrent idle/light connections**; beyond that, scale horizontally across pods/cores.
2. **Q: Why does `permessage-deflate` kill horizontal density?**  
   A: WebSocket compression allocates zlib compression windows (~100–256 KB) **per socket**. Across 50k connections, that's 5–12 GB of RAM just for compression contexts!
3. **Q: Why is Round-Robin bad for WebSocket load balancing?**  
   A: Connections have uneven lifetimes. When a new node joins an autoscaling group, Round-Robin sends it only `1/N` of *new* connections, leaving older nodes overloaded. **Least-Connections** directs new sockets to the least-loaded node.
