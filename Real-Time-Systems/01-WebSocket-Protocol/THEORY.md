# 01. WebSocket Protocol (RFC 6455)

A deep-dive into how WebSockets work at the **wire and protocol level** — from upgrading an HTTP/1.1 TCP connection to exchanging binary-framed, full-duplex messages.

---

## Table of Contents
1. [Why WebSocket? (HTTP Polling vs SSE vs WebSocket)](#1-why-websocket)
2. [The Opening Handshake (HTTP Upgrade)](#2-the-opening-handshake-http-upgrade)
3. [Sec-WebSocket-Key & Sec-WebSocket-Accept Math](#3-sec-websocket-key--sec-websocket-accept-math)
4. [RFC 6455 Binary Frame Anatomy](#4-rfc-6455-binary-frame-anatomy)
5. [Masking: Why Clients Must Mask Frames](#5-masking-why-clients-must-mask-frames)
6. [Data Frames vs Control Frames & Fragmentation](#6-data-frames-vs-control-frames--fragmentation)
7. [HTTP/2 & WebSocket (RFC 8441)](#7-http2--websocket-rfc-8441)
8. [Interview Questions & Edge Cases](#8-interview-questions--edge-cases)

---

## 1. Why WebSocket?

| Feature | Short Polling | Long Polling | Server-Sent Events (SSE) | WebSocket (`ws://` / `wss://`) |
| :--- | :--- | :--- | :--- | :--- |
| **Direction** | Client → Server (pull) | Client → Server (held open) | Server → Client (unidirectional) | **Full-Duplex** (both ways simultaneously) |
| **Transport** | Repeated HTTP requests | Repeated HTTP requests | Single HTTP response stream | Single upgraded TCP connection |
| **Header Overhead** | High (every request) | High (every reconnect) | Low after initial request | **2–14 bytes per frame** |
| **Data Format** | Any HTTP body | Any HTTP body | UTF-8 text only | **UTF-8 Text & Binary** |
| **Best Use Case** | Rare background checks | Legacy fallback | Live feeds, notifications, AI token streaming | Chat, multiplayer games, trading tickers, collaborative editing |

---

## 2. The Opening Handshake (HTTP Upgrade)

A WebSocket connection **starts life as a standard HTTP/1.1 GET request** so it can traverse existing proxies, firewalls, and port `80`/`443` infrastructure.

### Client Request
```http
GET /chat HTTP/1.1
Host: server.example.com
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==
Sec-WebSocket-Version: 13
Origin: https://example.com
```

### Server Response (`101 Switching Protocols`)
```http
HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=
```

Once the `101 Switching Protocols` response is sent:
- **HTTP semantics end completely.**
- The underlying **TCP socket stays open** and switches to **RFC 6455 binary framing**.
- Neither side sends HTTP headers ever again on this connection.

---

## 3. `Sec-WebSocket-Key` & `Sec-WebSocket-Accept` Math

Why does this header exchange exist?
It is **NOT encryption or authentication**. It proves that the server genuinely understands the WebSocket protocol (preventing accidental connections to plain HTTP servers or misconfigured caching proxies).

### Formula
1. Client generates 16 random bytes and Base64-encodes them → `Sec-WebSocket-Key`.
2. Server takes that exact string, appends the hardcoded RFC 6455 magic GUID:
   ```text
   258EAFA5-E914-47DA-95CA-C5AB0DC85B11
   ```
3. Server computes the **SHA-1 hash** of the concatenated string and **Base64-encodes** the raw 20-byte digest:
   ```text
   Sec-WebSocket-Accept = Base64( SHA1( Sec-WebSocket-Key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11" ) )
   ```
4. Client verifies the returned `Sec-WebSocket-Accept` matches its own calculation; otherwise it aborts the connection.

---

## 4. RFC 6455 Binary Frame Anatomy

Every WebSocket message is transmitted as one or more **frames**:

```text
 0                   1                   2                   3
 0 1 2 3 4 5 6 7 8 9 0 1 2 3 4 5 6 7 8 9 0 1 2 3 4 5 6 7 8 9 0 1
+-+-+-+-+-------+-+-------------+-------------------------------+
|F|R|R|R| opcode|M| Payload len |    Extended payload length    |
|I|S|S|S|  (4)  |A|     (7)     |             (16/64)           |
|N|V|V|V|       |S|             |   (if payload len==126/127)   |
| |1|2|3|       |K|             |                               |
+-+-+-+-+-------+-+-------------+ - - - - - - - - - - - - - - - +
|     Extended payload length continued, if payload len == 127  |
+ - - - - - - - - - - - - - - - +-------------------------------+
|                               |Masking-key, if MASK set to 1  |
+-------------------------------+-------------------------------+
| Masking-key (continued)       |          Payload Data         |
+-------------------------------- - - - - - - - - - - - - - - - +
:                     Payload Data continued ...                :
+---------------------------------------------------------------+
```

### Key Bitfields
- **`FIN` (1 bit)**: `1` if this is the final fragment of a message; `0` if more continuation frames follow.
- **`RSV1`, `RSV2`, `RSV3` (3 bits)**: Must be `0` unless negotiated by an extension (e.g., `permessage-deflate` uses `RSV1`).
- **`opcode` (4 bits)**:
  - `0x0`: Continuation frame
  - `0x1`: Text frame (UTF-8)
  - `0x2`: Binary frame
  - `0x8`: Connection Close (Control)
  - `0x9`: Ping (Control)
  - `0xA`: Pong (Control)
- **`MASK` (1 bit)**: `1` for **all Client → Server** frames; `0` for **all Server → Client** frames.
- **Payload Length Encoding (7-bit + Extended)**:
  - `0–125`: Length is that exact 7-bit value.
  - `126`: Next **2 bytes** (unsigned 16-bit int) hold the real length (`126` to `65,535`).
  - `127`: Next **8 bytes** (unsigned 64-bit int, MSB must be 0) hold the real length (`> 65,535`).
- **Masking Key (4 bytes)**: Present only if `MASK == 1`.

---

## 5. Masking: Why Clients Must Mask Frames

- Every frame sent **from client to server** MUST be XOR-masked with a fresh random 32-bit `Masking-key`:
  ```text
  decoded[i] = encoded[i] ^ maskingKey[i % 4]
  ```
- **Why?** Not for confidentiality (the key is right there in the frame header!). It prevents **cache poisoning attacks** against broken HTTP intermediaries/proxies that fail to recognize `101 Switching Protocols` and interpret WebSocket payloads as pipelined HTTP requests.
- **Server → Client** frames are **never masked** (`MASK = 0`). If a client receives a masked frame from a server, or a server receives an unmasked frame from a client, RFC 6455 mandates closing the connection with `1002 Protocol Error`.

---

## 6. Data Frames vs Control Frames & Fragmentation

### Fragmentation
A large message can be split across multiple frames:
1. Frame 1: `FIN = 0`, `opcode = 0x1` (Text)
2. Frame 2: `FIN = 0`, `opcode = 0x0` (Continuation)
3. Frame 3: `FIN = 1`, `opcode = 0x0` (Continuation — end of message)

### Control Frame Rules (`0x8`, `0x9`, `0xA`)
- Control frames **cannot be fragmented** (`FIN` MUST be `1`).
- Control frame payload length **cannot exceed 125 bytes**.
- Control frames **can be interleaved** in the middle of a fragmented data message! (e.g., a `Ping` can arrive between Frame 1 and Frame 2 above).

---

## 7. HTTP/2 & WebSocket (RFC 8441)

- Over HTTP/1.1, every WebSocket uses its own dedicated TCP connection.
- Over HTTP/2, **RFC 8441** enables **Extended CONNECT** (`:method = CONNECT`, `:protocol = websocket`) so multiple logical WebSockets can multiplex as streams inside a single HTTP/2 TCP connection (when supported by both client/proxy and server).

---

## 8. Interview Questions & Edge Cases

1. **Q: Why can't a browser just open a raw TCP socket instead of using HTTP Upgrade?**  
   A: Security (browsers isolate arbitrary TCP access) and infrastructure compatibility (proxies, CDNs, and load balancers expect HTTP on ports 80/443).
2. **Q: What happens if a single TCP `data` event contains two WebSocket frames, or half of one frame?**  
   A: TCP is a **byte stream**, not message-framed. A WebSocket parser MUST buffer incoming bytes until a full frame header + payload length has arrived, and loop if multiple frames arrive in one TCP chunk.
3. **Q: Is `wss://` encrypted?**  
   A: Yes — `wss://` runs RFC 6455 over TLS, just like `https://` runs HTTP over TLS.
