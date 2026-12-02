# 03. Heartbeats (Liveness Detection)

Why TCP keepalives aren't enough, how **half-open connections** happen, and how to detect dead clients & idle proxies using Ping/Pong heartbeats.

---

## Table of Contents
1. [The Half-Open TCP Connection Problem](#1-the-half-open-tcp-connection-problem)
2. [Why Idle Connections Die Silently (NAT & Load Balancers)](#2-why-idle-connections-die-silently)
3. [Protocol-Level Ping/Pong vs Application-Level Heartbeats](#3-protocol-level-pingpong-vs-application-level-heartbeats)
4. [The Server-Side `isAlive` Sweep Pattern](#4-the-server-side-isalive-sweep-pattern)
5. [Client-Side Heartbeat Watchdog](#5-client-side-heartbeat-watchdog)
6. [Choosing Intervals & Avoiding Common Mistakes](#6-choosing-intervals--avoiding-common-mistakes)
7. [Interview Questions & Edge Cases](#7-interview-questions--edge-cases)

---

## 1. The Half-Open TCP Connection Problem

When a mobile user walks into an elevator, turns on airplane mode, or pulls an Ethernet cable:
- The client **never sends a TCP `FIN` or WebSocket `Close` frame**.
- If the server isn't actively writing data, **TCP sends zero packets** — so the server's `readyState` stays `OPEN (1)` forever!
- This is called a **half-open (zombie) connection**. Thousands of zombie sockets leak RAM, file descriptors (`ulimit`), and keep user presence stuck as "Online".

---

## 2. Why Idle Connections Die Silently

Even if both endpoints are healthy, intermediate network devices track TCP/NAT state tables with idle timeouts:

| Component | Typical Idle Timeout | Behavior on Expiry |
| :--- | :---: | :--- |
| **AWS ALB / NLB** | 60s (ALB) / 350s (NLB) | Silently drops or sends `RST` |
| **NGINX (`proxy_read_timeout`)** | 60s (default) | Closes upstream/downstream socket |
| **Cloudflare** | 100s | Drops idle connection |
| **Mobile Carrier CGNAT** | 30s – 120s | Purges NAT mapping silently |

Sending a heartbeat **every 20–30 seconds** resets all intermediate idle timers and catches dead peers promptly.

---

## 3. Protocol-Level Ping/Pong vs Application-Level Heartbeats

| Aspect | RFC 6455 Ping/Pong (`0x9` / `0xA`) | App-Level JSON (`{"type":"ping"}`) |
| :--- | :--- | :--- |
| **Overhead** | **2 bytes** | ~15–40 bytes |
| **Browser JS API Access** | **NO!** Browser automatically replies to server `PING` with `PONG`, but JS cannot send `PING` or read `PONG` events | **YES** — full visibility in browser JS (`onmessage`) |
| **Detects Frozen Event Loop?** | Browser network thread may auto-PONG even if main JS thread is deadlocked | **Yes** — proves JS event loop is responsive |
| **Latency (RTT) Measurement** | Server-side only (echo payload timestamp) | Both client and server can measure RTT |
| **When to Use** | Server → Client liveness & proxy keepalive | Client → Server liveness (browser), RTT UI indicator, or end-to-end health |

> **Best Practice:** Use **both** or choose based on who initiates:
> - Server sends **RFC 6455 `PING`** every 25–30s (lowest overhead, browser replies automatically).
> - Or Client sends **app-level `{"type":"ping"}`** every 25s if the **browser** must detect a dead server quickly!

---

## 4. The Server-Side `isAlive` Sweep Pattern

Instead of allocating a separate `setTimeout` per socket (expensive for 100k connections), run **one global `setInterval` sweep**:

```text
  Every 30 seconds (Server Sweep):
  ┌──────────────────────────────────────────────────────┐
  │ For each connected socket:                           │
  │   if (socket.isAlive === false) -> terminate()       │
  │   socket.isAlive = false                             │
  │   socket.ping()                                      │
  └──────────────────────────────────────────────────────┘
            │
            ▼  (Peer receives PING and replies PONG)
  ┌──────────────────────────────────────────────────────┐
  │ socket.on('pong'):                                   │
  │   socket.isAlive = true                              │
  └──────────────────────────────────────────────────────┘
```

- **Why this scales:** 1 timer instead of 100,000 timers.
- **Detection time:** Dead client is evicted within `1x` to `2x` the sweep interval (e.g., 30–60s).
- **Important:** Use `terminate()` / `socket.destroy()`, **NOT** `close()`, when `isAlive === false` — a dead peer cannot complete a Close handshake!

---

## 5. Client-Side Heartbeat Watchdog

Browsers cannot detect a half-open connection on their own until they try to send data (and TCP retransmission times out, which can take minutes).

If the server sends a Ping/Heartbeat every `30s`:
- Client maintains a `heartbeatTimeout = 35s` (interval + grace window).
- Every time the client receives **any** message or heartbeat from the server, it resets `heartbeatTimeout`.
- If `heartbeatTimeout` expires, the client assumes the connection is dead, forces `ws.close()`, and triggers **Reconnection** (Topic 04).

---

## 6. Choosing Intervals & Avoiding Common Mistakes

1. **Interval < Shortest Infrastructure Timeout:** If NGINX `proxy_read_timeout` is `60s`, heartbeat at `25s–30s` (never `60s`, or races happen).
2. **Stagger / Jitter Heartbeats:** If 100,000 clients connect at once after a deploy, don't let all 100k heartbeat at the exact same millisecond — add slight jitter or stagger checks.
3. **Any incoming data proves liveness:** On the server, receiving *any* valid frame (`TEXT`, `BINARY`, `PONG`) can also refresh `isAlive = true`.
4. **Control frame payload <= 125 bytes:** RFC 6455 forbids Ping/Pong payloads larger than 125 bytes.

---

## 7. Interview Questions & Edge Cases

1. **Q: Why don't we just enable TCP `SO_KEEPALIVE` instead of WebSocket heartbeats?**  
   A: Default OS TCP keepalive idle time is typically **2 hours** (`7200s` on Linux), far longer than NAT/ALB timeouts (60s). Also, TCP keepalive only tests the OS kernel TCP stack, not whether the application process is alive or unblocked.
2. **Q: Can a browser send a WebSocket `PING` frame via `new WebSocket()`?**  
   A: No. The WHATWG WebSocket browser API intentionally does not expose `.ping()` or `onpong`. Browsers automatically respond to server `PING` frames with `PONG`, and for client-initiated heartbeats you must send an application-level message (e.g., `{"type":"ping"}`).
3. **Q: Why call `terminate()` instead of `close()` on a missed heartbeat?**  
   A: `close()` starts a graceful Close handshake waiting for a response from a peer that is already unreachable, keeping the socket lingering until timeout. `terminate()` immediately destroys the underlying TCP socket and frees file descriptors.
