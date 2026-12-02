/**
 * 06-Redis-Pub-Sub: Production Pattern with `ioredis` (Reference File)
 *
 * Requires: npm install ioredis (and a running Redis instance on REDIS_URL)
 * Shows:
 *  - Dedicated `pub` and `sub` connections
 *  - Reconnection + re-subscription safety
 *  - Graceful quit on process exit
 */

// import Redis from "ioredis";

export function createRedisPubSub(Redis, redisUrl = "redis://127.0.0.1:6379") {
  const pub = new Redis(redisUrl, {
    maxRetriesPerRequest: null,
    retryStrategy: (times) => Math.min(times * 100, 3000),
  });

  // Dedicated subscriber connection — NEVER run GET/SET/PUBLISH on `sub`
  const sub = pub.duplicate();

  const activeChannels = new Set();

  sub.on("ready", async () => {
    // Re-subscribe after transient Redis disconnect
    if (activeChannels.size > 0) {
      await sub.subscribe(...activeChannels);
    }
  });

  async function subscribeRoom(roomId) {
    const channel = `room:${roomId}`;
    if (!activeChannels.has(channel)) {
      activeChannels.add(channel);
      await sub.subscribe(channel);
    }
  }

  async function unsubscribeRoom(roomId) {
    const channel = `room:${roomId}`;
    if (activeChannels.delete(channel)) {
      await sub.unsubscribe(channel);
    }
  }

  async function publishRoom(roomId, event) {
    return pub.publish(`room:${roomId}`, JSON.stringify(event));
  }

  async function close() {
    await Promise.all([pub.quit(), sub.quit()]);
  }

  return { pub, sub, subscribeRoom, unsubscribeRoom, publishRoom, close };
}
