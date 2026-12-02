# Real-Time Systems — Complete Theory & Code Guide

A production-oriented, deep-dive study repository covering the core building blocks of scalable real-time systems (chat apps, live dashboards, multiplayer games, collaborative editors, trading feeds).

---

## Topic Roadmap

| # | Topic | Folder | Key Concepts Covered |
| :-: | :--- | :--- | :--- |
| 01 | **WebSocket Protocol** | [01-WebSocket-Protocol](./01-WebSocket-Protocol) | HTTP Upgrade handshake, `Sec-WebSocket-Key` / `Accept` SHA-1 math, RFC 6455 binary frame anatomy (FIN, Opcode, Masking, Payload Length), Control vs Data frames |
| 02 | **WebSocket Lifecycle** | [02-WebSocket-Lifecycle](./02-WebSocket-Lifecycle) | `readyState` state machine (`CONNECTING`, `OPEN`, `CLOSING`, `CLOSED`), opening/closing handshakes, close status codes (`1000`–`1015`), cleanup & memory leak prevention |
| 03 | **Heartbeats** | [03-Heartbeats](./03-Heartbeats) | Half-open TCP connections, NAT/LB idle timeouts, RFC 6455 Ping/Pong frames vs Application-level JSON heartbeats, `isAlive` sweep pattern |
| 04 | **Reconnection** | [04-Reconnection](./04-Reconnection) | Thundering herd problem, Exponential Backoff + Full/Equal Jitter, idempotent re-auth & state resync (`lastSeenSeq`), online/offline awareness |
| 05 | **Message Ordering** | [05-Message-Ordering](./05-Message-Ordering) | TCP in-order guarantees vs distributed out-of-order delivery, sequence numbers (`seq`), Lamport timestamps, hold-back buffer & deduplication, gap detection |
| 06 | **Redis Pub/Sub** | [06-Redis-Pub-Sub](./06-Redis-Pub-Sub) | Decoupling producers & consumers, `PUBLISH`/`SUBSCRIBE`/`PSUBSCRIBE`, dedicated subscriber connection rule, fire-and-forget limits vs Redis Streams |
| 07 | **Horizontal WebSocket Scaling** | [07-Horizontal-WebSocket-Scaling](./07-Horizontal-WebSocket-Scaling) | Why stateful WS servers break behind round-robin LBs, Sticky Sessions vs Gateway+Pub/Sub fan-out, Presence registry (`Redis Hash/TTL`), Cross-node routing |
| 08 | **Backpressure** | [08-Backpressure](./08-Backpressure) | Slow consumers & OOM crashes, `ws.bufferedAmount` & Node Stream `highWaterMark`, write queues, drop/coalesce/disconnect policies |
| 09 | **Graceful Shutdown** | [09-Graceful-Shutdown](./09-Graceful-Shutdown) | `SIGTERM` / `SIGINT` handling, readiness probe failure (`503`), draining active sockets (`1001 Going Away`), staggered reconnects, flushing queues |

---

## How to Run the Examples

All demos use the standard **`ws`** library (already installed in `Real-Time-Systems/node_modules`) with short, beginner-friendly code and Hinglish comments so you can focus directly on the real-time concepts without low-level byte-parsing clutter.

```bash
cd Real-Time-Systems
# Example:
node 03-Heartbeats/heartbeat_sweep.js
```
