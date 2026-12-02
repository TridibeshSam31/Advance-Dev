# 06. Redis Pub/Sub

How **Redis Pub/Sub** decouples real-time producers from WebSocket fan-out servers, its internal mechanics, pattern subscriptions, and when to switch to **Redis Streams**.

---

## Table of Contents
1. [What is Redis Pub/Sub?](#1-what-is-redis-pubsub)
2. [Core Commands (`PUBLISH`, `SUBSCRIBE`, `PSUBSCRIBE`)](#2-core-commands)
3. [The Dedicated Subscriber Connection Rule](#3-the-dedicated-subscriber-connection-rule)
4. [Sharded Pub/Sub (`SSUBSCRIBE` / `SPUBLISH` in Redis 7+)](#4-sharded-pubsub-redis-7)
5. [Delivery Semantics & Limitations (Fire-and-Forget)](#5-delivery-semantics--limitations)
6. [Redis Pub/Sub vs Redis Streams vs Kafka](#6-redis-pubsub-vs-redis-streams-vs-kafka)
7. [Interview Questions & Edge Cases](#7-interview-questions--edge-cases)

---

## 1. What is Redis Pub/Sub?

Redis Pub/Sub is an **in-memory, ultra-low-latency message bus** implementing the Publisher–Subscriber pattern:
- **Publishers** send messages to named channels (`PUBLISH room:42 "{...}"`) without knowing which or how many servers are listening.
- **Subscribers** subscribe to channels (`SUBSCRIBE room:42`) and receive pushed messages immediately over their TCP connection.

```text
  API Server / Worker ── PUBLISH room:42 ──▶ [ Redis Pub/Sub ]
                                                │        │
                                  ┌─────────────┘        └─────────────┐
                                  ▼                                    ▼
                           [ WS Node 1 ]                        [ WS Node 2 ]
                           (Alice, Bob)                          (Charlie)
```

---

## 2. Core Commands

| Command | Purpose | Example |
| :--- | :--- | :--- |
| `PUBLISH channel msg` | Push message to all current subscribers; returns receiver count | `PUBLISH chat:lobby "hi"` |
| `SUBSCRIBE ch1 [ch2]` | Listen to exact channel name(s) | `SUBSCRIBE chat:lobby` |
| `UNSUBSCRIBE [ch1]` | Stop listening to channel(s) | `UNSUBSCRIBE chat:lobby` |
| `PSUBSCRIBE pattern` | Glob-pattern subscription (`*`, `?`, `[ae]`) | `PSUBSCRIBE chat:*` |
| `PUNSUBSCRIBE [pattern]` | Stop pattern subscription | `PUNSUBSCRIBE chat:*` |
| `PUBSUB CHANNELS [pat]` | Inspect active channels with >= 1 subscriber | `PUBSUB CHANNELS chat:*` |

---

## 3. The Dedicated Subscriber Connection Rule

**CRITICAL GOTCHA:** Once a Redis client calls `SUBSCRIBE` or `PSUBSCRIBE`, that TCP connection enters **Subscriber Mode**:
- It can **ONLY** execute subscription commands (`SUBSCRIBE`, `UNSUBSCRIBE`, `PSUBSCRIBE`, `PUNSUBSCRIBE`, `PING`, `QUIT`).
- Calling `GET`, `SET`, `INCR`, or `PUBLISH` on a subscribed connection **throws an error**!
- **Production Pattern:** Always maintain **two separate Redis connections** per server instance:
  1. `pub` (normal Redis client for `PUBLISH`, `GET`, `SET`, `HSET`, `INCR`)
  2. `sub` (dedicated subscriber client for `SUBSCRIBE` + `on('message')`)

---

## 4. Sharded Pub/Sub (Redis 7+)

In **Redis Cluster** prior to Redis 7.0:
- Every `PUBLISH` was **broadcast to every node** in the cluster, limiting horizontal Pub/Sub throughput as cluster size grew.
- **Redis 7.0+ Sharded Pub/Sub (`SSUBSCRIBE`, `SPUBLISH`, `SUNSUBSCRIBE`)** hashes the channel name to a specific hash slot, routing messages **only to the shard owning that slot** — scaling Pub/Sub linearly across cluster shards!

---

## 5. Delivery Semantics & Limitations

Redis Pub/Sub is **At-Most-Once (Fire-and-Forget)**:
1. **No Persistence / No Replay:** If no subscriber is connected when `PUBLISH` runs, the message vanishes forever.
2. **No Consumer Groups:** Every subscriber on `room:42` gets a copy (fan-out broadcast), NOT load-balanced queue semantics.
3. **Reconnect Gap:** If a WS server briefly loses its Redis `sub` connection and reconnects, messages published during that outage window are lost.
4. **Slow Subscriber Memory Spike (`client-output-buffer-limit pubsub`):** If a subscriber reads too slowly, Redis buffers messages in RAM and eventually disconnects the subscriber (`32mb` hard / `8mb` for `60s` default).

---

## 6. Redis Pub/Sub vs Redis Streams vs Kafka

| Feature | Redis Pub/Sub | Redis Streams (`XADD` / `XREADGROUP`) | Apache Kafka |
| :--- | :---: | :---: | :---: |
| **Persistence** | None (RAM push only) | Yes (append-only in-memory/AOF) | Yes (disk log, days/weeks) |
| **Replay Missed Events** | **No** | **Yes** (by Stream ID / `lastSeq`) | **Yes** (by offset) |
| **Consumer Groups (Load-Balance)** | **No** (broadcast only) | **Yes** (`XGROUP`) | **Yes** |
| **Latency** | Sub-millisecond | ~1ms | Few ms |
| **Best For** | Live ephemeral fan-out (typing indicators, presence, WS cross-node broadcast) | Reliable notifications, reconnect replay, job queues | High-throughput durable event logs, multi-consumer pipelines |

> **Pro Architecture:** Persist chat messages to Postgres/Redis Streams for durability & reconnect replay, and use **Redis Pub/Sub** strictly as the **low-latency fan-out signal** to wake up WebSocket nodes!

---

## 7. Interview Questions & Edge Cases

1. **Q: Why do we need two Redis clients (`pub` and `sub`) in Node.js?**  
   A: A Redis connection in subscriber mode cannot issue regular commands like `GET`, `SET`, or `PUBLISH`. Sharing one client will crash/reject normal commands.
2. **Q: Should each user subscribe to their own Redis channel (`SUBSCRIBE user:123`), or should a server subscribe to one shard/node channel?**  
   A: For 100k concurrent users across 10 WS servers, subscribing to 100k individual channels works in Redis, OR even better: either reference-count room channels locally (subscribe once per room per WS server!) or route via a per-node inbox channel (`node:ws-03`) using a presence map!
3. **Q: What happens when a WS server restarts and misses Redis Pub/Sub messages?**  
   A: Redis Pub/Sub drops them. Clients compensate on reconnect by sending `lastSeenSeq` and replaying from a durable store (DB or Redis Stream).
