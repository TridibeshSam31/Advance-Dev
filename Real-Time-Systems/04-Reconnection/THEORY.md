# 04. Reconnection Strategies

How to reconnect clients safely without causing a **Thundering Herd** outage, while preserving session state and missed messages.

---

## Table of Contents
1. [The Thundering Herd Problem](#1-the-thundering-herd-problem)
2. [Exponential Backoff + Jitter](#2-exponential-backoff--jitter)
3. [When to Reconnect vs When to Stop](#3-when-to-reconnect-vs-when-to-stop)
4. [State Resynchronization After Reconnect](#4-state-resynchronization-after-reconnect)
5. [Network & Browser Lifecycle Awareness](#5-network--browser-lifecycle-awareness)
6. [Interview Questions & Edge Cases](#6-interview-questions--edge-cases)

---

## 1. The Thundering Herd Problem

Imagine **500,000 clients** connected to your WebSocket fleet. A server node crashes or a deploy restarts pods:
- **Naive fixed retry (`setTimeout(reconnect, 1000)`):** All 500k clients reconnect at the exact same second (`t + 1s`), overwhelming TLS handshakes, auth DB lookups, and Redis. The newly restarted server crashes again → **retry storm / cascading failure**.
- **Exponential Backoff without Jitter:** Clients still synchronize on powers of 2 (`1s`, `2s`, `4s`, `8s`) — creating periodic traffic spikes.

---

## 2. Exponential Backoff + Jitter

### Formula (Full Jitter — AWS Recommended)
```text
cap = maxDelayMs (e.g., 30,000 ms)
expDelay = min(cap, baseDelayMs * (2 ** attempt))
sleepMs  = random(0, expDelay)          // Full Jitter
```

### Variants Compared
| Strategy | Formula | Spike Spread | First-Retry Latency |
| :--- | :--- | :---: | :---: |
| **Fixed Delay** | `base` | Terrible (Thundering Herd) | Constant |
| **Pure Exponential** | `min(cap, base * 2^attempt)` | Synchronized waves | Predictable |
| **Equal Jitter** | `exp/2 + random(0, exp/2)` | Good | Guaranteed >= `exp/2` |
| **Full Jitter** | `random(0, min(cap, base * 2^attempt))` | **Best (uniformly spread)** | Can be very fast (`0..exp`) |
| **Decorrelated Jitter** | `min(cap, random(base, prevDelay * 3))` | Excellent | Smooth progression |

### Resetting the Attempt Counter
- Do **NOT** reset `attempt = 0` inside `onopen` immediately!
- **Why?** If a server accepts the TCP/WS handshake and immediately closes with an error `50ms` later (e.g., auth overload), resetting `attempt = 0` on `open` causes an infinite tight `0ms` retry loop!
- **Fix:** Reset `attempt = 0` only after the connection stays healthy for a stability threshold (e.g., **10 seconds** or after receiving the first valid `auth_ok`/heartbeat).

---

## 3. When to Reconnect vs When to Stop

| Close Code / Condition | Action | Reason |
| :--- | :--- | :--- |
| `1000` (Normal Closure) | **Do NOT reconnect** | Intentional user logout or `client.disconnect()` |
| `4001` / `1008` (Auth Rejected) | **Refresh token first**, or stop | Retrying with an expired JWT wastes server CPU |
| `1006`, `1001`, `1012`, `1013` | **Reconnect with Backoff + Jitter** | Transient network drop, deploy, or load shedding |
| `navigator.onLine === false` | **Pause retries** until `'online'` event | Saves battery & avoids pointless DNS errors |

---

## 4. State Resynchronization After Reconnect

Reconnecting the socket is only half the job — the client also missed messages while offline:

```text
  Client (offline for 12s)                        Server / Stream Log
    |                                                    |
    |  (Last message received had seq = 104)             |
    |                                                    |
    |--- Reconnect + Auth + { lastSeq: 104 } ----------->|
    |<-- Replay missed messages [seq: 105, 106, 107] ----|
    |<-- Resume live stream [seq: 108, ...] -------------|
```

### Resync Checklist
1. **Re-authenticate** on the new connection (upgrade query/cookie or first auth frame).
2. **Re-subscribe** to active rooms/channels (`client.subscriptions` Set).
3. **Send `lastSeenSeq` / cursor** so the server replays missed events (from Redis Stream, Kafka, or ring buffer) before switching to live delivery.
4. **Flush outbound retry queue** (messages queued by the user while disconnected, tagged with client `idempotencyKey`).

---

## 5. Network & Browser Lifecycle Awareness

- **`window.addEventListener('online')`**: Immediately attempt reconnect (reset backoff) when OS network returns.
- **`window.addEventListener('offline')`**: Cancel pending retry timers to avoid battery drain.
- **Page Visibility (`visibilitychange`)**: Mobile OSes suspend background tabs, killing WebSockets. When `document.visibilityState === 'visible'` and socket is closed, trigger immediate reconnect.

---

## 6. Interview Questions & Edge Cases

1. **Q: Why is Full Jitter better than Equal Jitter under heavy outage recovery?**  
   A: Full Jitter spreads retries across `[0, expDelay]` instead of `[expDelay/2, expDelay]`, cutting peak concurrent connection bursts in half while reducing average client recovery time.
2. **Q: What happens if a client reconnects while an old retry timer is still pending?**  
   A: You can end up with **two parallel WebSockets** for the same user! Always `clearTimeout(retryTimer)` before starting a new connection, and guard against concurrent `connect()` calls.
3. **Q: How do you prevent duplicate messages if the user hit "Send" right as the socket dropped?**  
   A: Attach a client-generated UUID (`idempotencyKey`) to every outbound message. On reconnect, the client resends unacknowledged messages and the server deduplicates by `idempotencyKey`.
