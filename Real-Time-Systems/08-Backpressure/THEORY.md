# 08. Backpressure

What happens when a **fast producer** overwhelms a **slow consumer**, why unbounded buffers crash servers with Out-Of-Memory (`OOM`), and how to enforce backpressure on WebSockets.

---

## Table of Contents
1. [What is Backpressure?](#1-what-is-backpressure)
2. [How Unbounded Buffering Kills Real-Time Servers](#2-how-unbounded-buffering-kills-real-time-servers)
3. [Measuring Backpressure: `ws.bufferedAmount` & TCP `highWaterMark`](#3-measuring-backpressure)
4. [Four Backpressure Strategies (Pick by Use Case)](#4-four-backpressure-strategies)
5. [Inbound vs Outbound Backpressure](#5-inbound-vs-outbound-backpressure)
6. [Interview Questions & Edge Cases](#6-interview-questions--edge-cases)

---

## 1. What is Backpressure?

Backpressure is **flow control** triggered when data enters a buffer faster than the consumer (network socket, downstream worker, or browser tab) can drain it.

```text
  Fast Producer (10,000 msg/s) ──▶ [ Node.js Write Buffer ] ──▶ Slow 3G Client (50 msg/s)
                                        ▲
                                 RAM grows ~9,950 msg/s
                                 until V8 Heap OOM Crash!
```

When `socket.write(data)` returns `false` in Node.js (or `ws.bufferedAmount > threshold`), the OS kernel's TCP send buffer is **full** — any further `.send()` calls pile up in **Node.js user-space RAM**.

---

## 2. How Unbounded Buffering Kills Real-Time Servers

1. One slow mobile client on a 2G/3G tunnel stops reading TCP ACKs (`TCP ZeroWindow`).
2. Your broadcast loop keeps calling `ws.send(bigPayload)` for that client 100 times/sec.
3. Node.js queues those megabytes in JS heap memory.
4. **Even worse:** Garbage Collection pauses spike for *all* healthy clients on that server, until the process hits `--max-old-space-size` and **crashes, disconnecting all 50,000 healthy users** because of 1 slow client!

---

## 3. Measuring Backpressure

### A. Outbound WebSocket Queue (`ws.bufferedAmount`)
- `ws.bufferedAmount` reports the number of **bytes** currently queued in user-space waiting to be flushed to the OS socket.
- Healthy client: `bufferedAmount === 0` (or drains immediately).
- Congested client: `bufferedAmount` climbs steadily (`> 64 KB`, `> 1 MB`, ...).

### B. Raw Node.js TCP / Stream (`socket.write()` + `'drain'`)
- `const canContinue = socket.write(buf);`
- When `canContinue === false`, the internal buffer exceeded `highWaterMark` (default `16 KB` for streams).
- **Pause** producing for that stream until `socket.once('drain', ...)` fires!

---

## 4. Four Backpressure Strategies (Pick by Use Case)

| Strategy | How It Works | Best For |
| :--- | :--- | :--- |
| **1. Drop Oldest / Coalesce (Latest-Wins)** | Keep only the **latest** state per key (e.g., stock price `AAPL`, player `(x, y)`), overwriting stale unsent updates | **Stock tickers, live GPS/telemetry, multiplayer positions** |
| **2. Bounded Queue + Drop Newest / Load Shed** | Cap queue at `MAX_BUFFERED_BYTES` (e.g., `256 KB`); skip non-critical updates (like typing indicators) | High-frequency notifications, analytics |
| **3. Slow-Consumer Eviction (`terminate`)** | If `ws.bufferedAmount > MAX_LIMIT` (e.g., `1 MB`) for > `5s`, **disconnect (`terminate`)** the slow client so it reconnects & resyncs | **Protecting the server & healthy users** |
| **4. Producer Pause / `drain` Signaling** | Stop reading from upstream source (`stream.pause()`) until `drain` fires | **1-to-1 file transfer, DB export, binary streaming** |

> **Golden Rule for Broadcast Servers:** Never let a single slow consumer pause a shared broadcast room! Isolate queues **per client** (drop/coalesce/evict slow clients individually).

---

## 5. Inbound vs Outbound Backpressure

- **Outbound Backpressure (Server → Client):** Covered above (`bufferedAmount`, per-client bounded queue, coalescing, slow-client eviction).
- **Inbound Backpressure (Client → Server):** A malicious or buggy client floods `100,000 msg/s` into the server:
  - Enforce `maxPayload` (e.g., `64 KB`) to reject giant frames (`1009 Message Too Big`).
  - Enforce **per-socket token-bucket rate limiting** (e.g., max 20 msg/s) and pause `socket.pause()` / disconnect (`1008 Policy Violation`) abusers.

---

## 6. Interview Questions & Edge Cases

1. **Q: Why shouldn't you `pause()` a Redis Pub/Sub subscriber when one WebSocket client is slow?**  
   A: Pausing the shared Redis subscriber freezes messages for **every** healthy client on that server! Always apply backpressure **per WebSocket connection** (bounded queue, coalescing, or disconnect), never on the shared fan-out bus.
2. **Q: What is the difference between `socket.write()` returning `false` and throwing an error?**  
   A: Returning `false` is NOT an error — the write *was* buffered! It is a signal to **stop writing more** until `'drain'` fires. Ignoring it causes unbounded RAM growth.
3. **Q: For a live crypto price feed, what is the best backpressure policy?**  
   A: **Coalescing (Latest-Value-Wins)** per symbol (`pendingMap.set(symbol, latestPrice)`). A trader on a slow connection never wants 500 stale prices from 10 seconds ago — they only want the newest price as soon as the socket drains!
