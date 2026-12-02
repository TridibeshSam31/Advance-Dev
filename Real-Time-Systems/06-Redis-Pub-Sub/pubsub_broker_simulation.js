/**
 * 06-Redis-Pub-Sub: Pub/Sub Pattern + Dedicated Subscriber Rule (Easy Version)
 *
 * Samjho kya ho raha hai:
 *  1. Redis Pub/Sub ek loudspeaker jaisa hai: jo sun raha hai (SUBSCRIBE), usi ko awaz (PUBLISH) milegi.
 *  2. Agar koi subscriber connected nahi hai -> message hawa me gayab (fire-and-forget).
 *  3. Rule: Jis connection pe `subscribe()` chalaya, us par `publish()`/`get()`/`set()` nahi chala sakte!
 *     Isliye hamesha 2 connections rakhte hain: `pub` aur `sub`.
 *
 * Run: node 06-Redis-Pub-Sub/pubsub_broker_simulation.js
 */

import { EventEmitter } from "node:events";

// Chota sa Redis Pub/Sub simulator (concept samajhne ke liye)
class SimpleRedisPubSub {
  constructor() {
    this.bus = new EventEmitter();
  }

  createConnection(name) {
    const bus = this.bus;
    let isSubscriberMode = false;
    const handlers = new Map();

    return {
      subscribe(channel, callback) {
        isSubscriberMode = true; // Ab ye connection sirf sun sakta hai!
        const fn = (msg) => callback(channel, msg);
        handlers.set(channel, fn);
        bus.on(channel, fn);
        console.log(`[${name}] Subscribed to "${channel}"`);
      },

      unsubscribe(channel) {
        const fn = handlers.get(channel);
        if (fn) {
          bus.off(channel, fn);
          handlers.delete(channel);
        }
        if (handlers.size === 0) isSubscriberMode = false;
        console.log(`[${name}] Unsubscribed from "${channel}"`);
      },

      publish(channel, message) {
        if (isSubscriberMode) {
          throw new Error(`${name} subscriber mode me hai! Publish ke liye alag 'pub' connection use karo.`);
        }
        const listenerCount = bus.listenerCount(channel);
        bus.emit(channel, message);
        return listenerCount;
      },
    };
  }
}

// --- Demo ---
const redis = new SimpleRedisPubSub();

const pub = redis.createConnection("API-Publisher");
const subServer1 = redis.createConnection("WS-Server-1-Sub");
const subServer2 = redis.createConnection("WS-Server-2-Sub");

subServer1.subscribe("room:cricket", (ch, msg) => {
  console.log(`[WS-Server-1] Got on ${ch}:`, msg);
});

subServer2.subscribe("room:cricket", (ch, msg) => {
  console.log(`[WS-Server-2] Got on ${ch}:`, msg);
});

// Check: Subscriber connection se publish karne ki koshish -> Error!
try {
  subServer1.publish("room:cricket", "illegal");
} catch (err) {
  console.log("[Rule Check]", err.message);
}

const receivers = pub.publish("room:cricket", "Sixer by Kohli!");
console.log(`[Publisher] Message delivered to ${receivers} server(s).`);

subServer1.unsubscribe("room:cricket");
pub.publish("room:cricket", "Match jeet gaye! (Ab sirf Server-2 ko milega)");
