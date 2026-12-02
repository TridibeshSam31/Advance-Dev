# 09. Graceful Shutdown

How to deploy, restart, or scale down WebSocket servers **without dropping in-flight messages, corrupting DB writes, or triggering a Thundering Herd**.

---

## Table of Contents
1. [Why `kill -9` / Abrupt Exit Breaks Real-Time Systems](#1-why-abrupt-exit-breaks-real-time-systems)
2. [Kubernetes / Load Balancer Shutdown Lifecycle (`SIGTERM`)](#2-kubernetes--load-balancer-shutdown-lifecycle)
3. [The 6-Step Graceful WebSocket Shutdown Sequence](#3-the-6-step-graceful-websocket-shutdown-sequence)
4. [Staggered Client Draining (Preventing Reconnect Storms)](#4-staggered-client-draining)
5. [Flushing In-Flight Work, Redis & DB Pools + Force-Exit Guard](#5-flushing-in-flight-work--force-exit-guard)
6. [Interview Questions & Edge Cases](#6-interview-questions--edge-cases)

---

## 1. Why Abrupt Exit Breaks Real-Time Systems

When a server exits immediately on deploy/autoscale:
- All connected clients get `1006 Abnormal Closure` simultaneously.
- In-flight messages sitting in memory or async DB handlers are lost.
- Presence keys in Redis stay stuck as `"Online"` until TTL expires.
- Clients reconnect at the exact same instant → **Thundering Herd** on the remaining pods!

---

## 2. Kubernetes / Load Balancer Shutdown Lifecycle

Understanding the **race condition** between `SIGTERM` and Load Balancer deregistration is critical:

```text
  t=0s: K8s sends SIGTERM to Pod  ──AND──  Updates Endpoints / LB target group (ASYNC!)
        │
        ▼ (For 2-5 seconds, LB STILL routes NEW connections to this dying Pod!)
  t=0..5s: Readiness probe (/readyz) MUST return 503 immediately so LB stops sending traffic.
           Keep accepting/draining or wait readinessGraceMs before closing HTTP server!
  t=30s: K8s sends SIGKILL (cannot be caught) if process hasn't exited!
```

> **Key Rule:** Your shutdown timeout (`25s`) MUST be **shorter** than Kubernetes `terminationGracePeriodSeconds` (`30s`), leaving margin before `SIGKILL`.

---

## 3. The 6-Step Graceful WebSocket Shutdown Sequence

1. **Guard against duplicate signals (`isShuttingDown = true`)**: Handle both `SIGTERM` (orchestrator/Docker) and `SIGINT` (Ctrl+C).
2. **Flip Readiness Probe to `503 Service Unavailable`**: `/healthz` (liveness) stays `200`, while `/readyz` returns `503` so the LB stops routing new WebSocket upgrades to this instance.
3. **Stop accepting new HTTP/WS connections**: Wait a brief LB propagation window (e.g., `2s`), then call `httpServer.close()` (reject new upgrades with `503` + `Retry-After`).
4. **Stop background timers & heartbeat sweeps**: Clear `setInterval` sweeps so they don't keep the Node.js event loop alive.
5. **Drain active WebSockets with `1001 Going Away` (or `1012 Service Restart`)**:
   - Optionally broadcast `{ type: "server_draining", reconnectAfterMs: jitter }` before closing so clients reconnect smoothly to healthy nodes.
   - Wait for `close` events (up to a drain deadline, e.g. `5–10s`), then `terminate()` any stragglers.
6. **Flush & Close Dependencies**:
   - Wait for in-flight DB/Kafka writes to finish.
   - Clean up Redis presence entries for remaining connections.
   - Close Redis `pub`/`sub` (`quit()`) and DB pools (`pool.end()`).
   - Exit cleanly (`process.exit(0)`), backed by a hard `setTimeout(..., 25000).unref()` safety kill timer (`process.exit(1)`).

---

## 4. Staggered Client Draining

If a pod holds **50,000 WebSockets** and closes all 50,000 in a single `for` loop at `t=0`:
- 50,000 clients hit healthy pods at the exact same millisecond.
- **Fix (Staggered / Batched Drain):** Close connections in **batches** over e.g. 5–10 seconds (say, 500 sockets every 100ms), or send a `reconnectJitterMs` hint in the close/drain payload!

---

## 5. Flushing In-Flight Work & Force-Exit Guard

- **Always `.unref()` your hard shutdown timeout:**
  ```js
  const forceTimer = setTimeout(() => process.exit(1), 25_000);
  forceTimer.unref(); // Allows Node to exit early once everything closes cleanly!
  ```
- Without `.unref()`, Node would hang waiting for the 25-second timer even after all sockets and DB pools closed in 500ms!

---

## 6. Interview Questions & Edge Cases

1. **Q: What happens if a client ignores the `1001` Close frame during shutdown?**  
   A: A half-open or malicious client will never echo the Close frame, causing `httpServer.close()` / drain loops to hang forever. Always enforce a **per-phase drain deadline** (e.g., 5s) after which remaining sockets are forcefully `.destroy()`/`.terminate()`d.
2. **Q: Why should `/readyz` return `503` during shutdown while `/healthz` stays `200`?**  
   A: `/readyz` tells the Load Balancer/Ingress to stop sending new traffic to the draining pod. If `/healthz` (liveness) failed too early, Kubelet would restart/kill the pod mid-drain before in-flight messages finished flushing!
3. **Q: Which WebSocket close code should a server send during a rolling deployment?**  
   A: `1001` (**Going Away**) or `1012` (**Service Restart**) — both tell well-behaved clients to automatically reconnect (with jitter!) rather than treating it as a permanent `1000` normal logout.
