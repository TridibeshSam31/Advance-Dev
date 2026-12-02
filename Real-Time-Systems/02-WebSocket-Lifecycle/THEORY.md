# 02. WebSocket Lifecycle

Understanding the full **connection state machine**, opening/closing handshakes, close status codes, and resource cleanup to prevent memory leaks and zombie sockets.

---

## Table of Contents
1. [The Four `readyState` States](#1-the-four-readystate-states)
2. [Connection Lifecycle Timeline](#2-connection-lifecycle-timeline)
3. [The Two-Way Closing Handshake](#3-the-two-way-closing-handshake)
4. [Standard WebSocket Close Codes (RFC 6455)](#4-standard-websocket-close-codes-rfc-6455)
5. [Clean vs Abrupt Disconnects (`wasClean`)](#5-clean-vs-abrupt-disconnects-wasclean)
6. [Server & Client Cleanup Checklist (Preventing Memory Leaks)](#6-server--client-cleanup-checklist)
7. [Interview Questions & Edge Cases](#7-interview-questions--edge-cases)

---

## 1. The Four `readyState` States

| Constant | Value | Meaning | Can Call `.send()`? |
| :--- | :---: | :--- | :--- |
| `WebSocket.CONNECTING` | `0` | TCP + TLS + HTTP `101` Upgrade in progress | **No** (throws `InvalidStateError`) |
| `WebSocket.OPEN` | `1` | Handshake complete; full-duplex framing active | **Yes** |
| `WebSocket.CLOSING` | `2` | Close frame sent or received; draining closing handshake | **No** (silently ignored / dropped) |
| `WebSocket.CLOSED` | `3` | TCP socket closed or connection attempt failed | **No** |

> Always guard sends with `if (ws.readyState === WebSocket.OPEN)` before calling `ws.send(...)`.

---

## 2. Connection Lifecycle Timeline

```text
  Client                                                    Server
    |                                                         |
    |--- 1. TCP SYN / TLS Handshake ------------------------->|  [CONNECTING (0)]
    |--- 2. HTTP GET + Upgrade: websocket ------------------->|
    |<-- 3. HTTP 101 Switching Protocols ---------------------|
    |                                                         |
    |   [onopen fires]                         [connection]   |  [OPEN (1)]
    |<== 4. Bidirectional Data & Control Frames =============>|
    |                                                         |
    |--- 5. Close Frame (code=1000, reason) ----------------->|  [CLOSING (2)]
    |       (Client stops sending data frames)                |
    |<-- 6. Echo Close Frame (code=1000) ---------------------|
    |--- 7. TCP FIN / Close underlying socket --------------->|  [CLOSED (3)]
    |   [onclose fires]                            [close]    |
```

---

## 3. The Two-Way Closing Handshake

Unlike HTTP (where a single response ends the interaction), closing a WebSocket cleanly is **symmetric**:

1. **Initiator** sends a Close frame (`opcode = 0x8`) containing an optional 2-byte big-endian status code and UTF-8 reason (total <= 125 bytes) and transitions to `CLOSING (2)`.
2. **Initiator** must NOT send any more data frames after sending Close, though it **may still receive** in-flight data frames sent by the peer before the peer saw the Close frame.
3. **Responder** receives the Close frame, stops sending data frames, echoes a Close frame back, and closes the TCP socket.
4. **Both sides** transition to `CLOSED (3)` and fire the `close` event.

> **Production Trap:** If a peer's network drops or its process crashes, the Close echo never arrives. Always arm a **close timeout** (e.g., 2–5 seconds) after sending Close; if the peer doesn't respond, forcefully call `socket.terminate()` / `socket.destroy()`.

---

## 4. Standard WebSocket Close Codes (RFC 6455)

| Code | Name | Meaning & When Used | Should Client Auto-Reconnect? |
| :---: | :--- | :--- | :---: |
| `1000` | Normal Closure | Intentional clean disconnect (e.g., user logged out / left room) | **No** |
| `1001` | Going Away | Browser tab closed or server shutting down / restarting | **Yes** (with backoff) |
| `1002` | Protocol Error | Malformed frame, unmasked client frame, invalid opcode | Fix bug / No |
| `1003` | Unsupported Data | Text-only endpoint received Binary (or vice versa) | No |
| `1005` | No Status Rcvd | *(Synthetic)* Close frame had empty payload | Depends |
| `1006` | **Abnormal Closure** | *(Synthetic)* TCP dropped without a Close frame (crash, Wi-Fi loss, LB timeout) | **Yes** |
| `1008` | Policy Violation | Auth token expired/invalid, rate-limit violation | Refresh auth / conditional |
| `1009` | Message Too Big | Payload exceeded server's `maxPayload` limit | No (shrink msg) |
| `1011` | Internal Error | Unexpected server exception | **Yes** (with backoff) |
| `1012` | Service Restart | Server restarting (used by `ws` / load-balanced services) | **Yes** (with jitter!) |
| `1013` | Try Again Later | Server overloaded / shedding load | **Yes** (longer backoff) |
| `4000–4999` | App-Specific | Custom domain codes (e.g., `4001 = Auth Failed`, `4002 = Kicked`) | App-defined |

> **Important:** Codes `1005`, `1006`, and `1015` are **never transmitted on the wire** — they are generated locally by the WebSocket API when no close frame was received.

---

## 5. Clean vs Abrupt Disconnects (`wasClean`)

In the browser/Node `CloseEvent`:
- `event.wasClean === true`: Both sides completed the Close frame handshake cleanly (e.g., code `1000` or `1001`).
- `event.wasClean === false`: Underlying TCP connection broke abruptly (`1006`), or handshake timed out.

---

## 6. Server & Client Cleanup Checklist

Every WebSocket connection allocates **state outside the socket itself**. If you forget to clean it up on `close` / `error`, your server will leak memory until it OOMs:

1. **Clear timers**: `clearInterval(heartbeatTimer)`, `clearTimeout(authTimeout)`.
2. **Unsubscribe from rooms/topics**: Remove `ws` from `rooms.get(roomId)` `Set`s; delete empty room `Set`s.
3. **Unsubscribe from Redis Pub/Sub** if this was the last local subscriber for that channel.
4. **Update Presence**: Mark user offline or decrement active connection count.
5. **Handle `error` before `close`**: In Node.js, an unhandled `'error'` event on a socket crashes the entire process! Always attach `ws.on('error', ...)` (typically followed by `close`).

---

## 7. Interview Questions & Edge Cases

1. **Q: If `error` fires on a WebSocket, does `close` also fire?**  
   A: In standard WebSocket implementations (`ws` and browsers), an error that terminates the connection always triggers `close` afterward. Put cleanup in `close` (guarded by an idempotent flag) and log/report inside `error`.
2. **Q: Why can't you send `1006` in `ws.close(1006)`?**  
   A: RFC 6455 reserves `1005`, `1006`, and `1015` as internal/synthetic status codes; calling `.close(1006)` throws an `InvalidAccessError` / `RangeError`.
3. **Q: What happens if a client tries to `send()` during `CONNECTING`?**  
   A: The WebSocket API throws `InvalidStateError`. Production client wrappers buffer outgoing messages in a pre-open queue and flush them inside the `open` handler.
