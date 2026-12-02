# 05. Message Ordering

Why **TCP guarantees order** on a single socket, yet **distributed real-time systems still lose message order** — and how to restore deterministic ordering and deduplication.

---

## Table of Contents
1. [Does WebSocket Guarantee Message Ordering?](#1-does-websocket-guarantee-message-ordering)
2. [Where Ordering Breaks in Distributed Systems](#2-where-ordering-breaks-in-distributed-systems)
3. [Monotonic Sequence Numbers (`seq`) per Partition/Room](#3-monotonic-sequence-numbers-seq-per-partitionroom)
4. [Client Hold-Back Buffer, Deduplication & Gap Detection](#4-client-hold-back-buffer-deduplication--gap-detection)
5. [Logical Clocks (Lamport Timestamps & Hybrid Logical Clocks)](#5-logical-clocks)
6. [Total Order vs Causal Order vs Per-Key Order](#6-total-order-vs-causal-order-vs-per-key-order)
7. [Interview Questions & Edge Cases](#7-interview-questions--edge-cases)

---

## 1. Does WebSocket Guarantee Message Ordering?

- **On a single unbroken WebSocket connection:** **YES.** Because WebSocket runs over a single TCP stream, bytes sent in order `A -> B -> C` are delivered to `onmessage` in order `A -> B -> C`.
- **Across the whole real-time system:** **NO!** As soon as you have multiple backend workers, async DB writes, reconnects, or multi-hop pub/sub routing, messages can arrive **out of order, duplicated, or with gaps**.

---

## 2. Where Ordering Breaks in Distributed Systems

1. **Multi-Server Fan-Out:** Server A publishes `msg 1` (`t=10ms`), Server B publishes `msg 2` (`t=11ms`), but network jitter delivers `msg 2` to Client C before `msg 1`.
2. **Async Processing Pipelines:** Two messages enter an `async` handler; `msg 1` awaits a slow DB query while `msg 2` hits cache and broadcasts first.
3. **Reconnect + Live Stream Race:** While the server replays `[seq 10..12]` on reconnect, live event `seq 13` arrives first!
4. **Wall-Clock Skew (`Date.now()`):** Server A's clock is 40ms ahead of Server B's clock (NTP drift). Never order events globally by raw `Date.now()`.

---

## 3. Monotonic Sequence Numbers (`seq`) per Partition/Room

Instead of a single global counter (which becomes a bottleneck), assign a **strictly increasing sequence number scoped to a room/conversation/entity**:

- **Redis `INCR room:{id}:seq`** (atomic single-threaded increment)
- **Kafka partition offset** (strictly ordered per partition key = `roomId`)
- **Postgres sequence / serial per chat room**

```text
  Message payload:
  {
    "roomId": "room-42",
    "seq": 105,
    "messageId": "uuid-...",
    "lamport": 47,
    "text": "Hello!"
  }
```

---

## 4. Client Hold-Back Buffer, Deduplication & Gap Detection

When a client expects `nextExpectedSeq = 105`, three things can happen when a message arrives with `seq`:

```text
  Incoming message (seq)
     │
     ├── seq < nextExpectedSeq  ──▶ Duplicate / already processed -> DROP
     │
     ├── seq === nextExpectedSeq ─▶ In order! Deliver immediately,
     │                              increment nextExpectedSeq,
     │                              then drain any contiguous buffered msgs!
     │
     └── seq > nextExpectedSeq  ──▶ Gap detected! Store in holdBackBuffer.
                                    Start a short gapTimer (e.g., 500ms).
                                    If missing seq never arrives -> request replay
                                    from [nextExpectedSeq .. seq - 1].
```

---

## 5. Logical Clocks (Lamport Timestamps)

When there is **no central sequencer** (e.g., peer-to-peer / multi-region active-active), use **Lamport Logical Clocks**:

1. Every node/client maintains an integer counter `L = 0`.
2. Before sending/emitting an event: `L = L + 1`, attach `lamport: L`.
3. Upon receiving an event with `remoteL`:
   ```text
   L = max(L, remoteL) + 1
   ```
4. **Total tie-breaker:** Sort by `(lamport, senderId)` so every client converges to the **exact same display order**, even during concurrent sends!

> **Note:** Lamport clocks guarantee **causal order** (if `A -> B`, then `L(A) < L(B)`), not physical wall-clock time.

---

## 6. Total Order vs Causal Order vs Per-Key Order

| Ordering Guarantee | Scope | Cost / Throughput | Real-World Example |
| :--- | :--- | :--- | :--- |
| **Unordered** | None | Highest | Live view counter, telemetry metrics |
| **Per-Sender / Per-Room FIFO** | Single `roomId` or `userId` | High (sharded by key) | Chat rooms, order book per stock symbol |
| **Causal Order** | Cause before effect | Medium | Reply threads (reply never appears before parent) |
| **Global Total Order** | Entire system | Lowest (single consensus bottleneck) | Global financial ledger |

---

## 7. Interview Questions & Edge Cases

1. **Q: Why shouldn't you use `Date.now()` to sort chat messages across servers?**  
   A: Server clocks drift via NTP (and can even jump backward on NTP step adjustments). Two messages can also share the exact same millisecond. Use a per-room monotonic `seq` (e.g., Redis `INCR` or Kafka offset) or a Lamport clock with deterministic tie-breaking.
2. **Q: What happens if a hold-back buffer waits forever for a permanently lost packet?**  
   A: Head-of-line blocking freezes the UI! Always bound the hold-back wait with a **gap recovery timer** (e.g., 300–500ms) that requests missing sequence numbers `[expected .. gap-1]` from the server, plus a max buffer cap.
3. **Q: How do you deduplicate messages across reconnects?**  
   A: Track either `seq <= lastProcessedSeq` (for contiguous streams) or a bounded LRU/Set of recent `messageId`s.
