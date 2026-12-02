/**
 * 05-Message-Ordering: Hold-Back Buffer, Duplicate Removal & Gap Replay (Easy Version)
 *
 * Samjho kya ho raha hai:
 *  Agar server se messages seq=1, 2, 3, 4 bheje gaye, par network/multi-server ki wajah se
 *  client ko mile: 1 -> 4 -> 2 -> 2 (duplicate) -> (3 missing!)
 *
 *  Toh client kya karega?
 *   - seq < expected  -> Duplicate hai, ignore karo!
 *   - seq === expected -> Screen pe dikhao, aur buffer me pade agle seq bhi dikha do!
 *   - seq > expected  -> Beech me gap hai! Buffer me hold karo aur 150ms baad missing seq mango.
 *
 * Run: node 05-Message-Ordering/ordering_holdback_buffer.js
 */

class OrderedReceiver {
  constructor(onDisplay, onAskServerReplay) {
    this.expectedSeq = 1;
    this.buffer = new Map(); // seq -> message (out-of-order messages yahan wait karte hain)
    this.onDisplay = onDisplay;
    this.onAskServerReplay = onAskServerReplay;
    this.gapTimer = null;
  }

  receive(msg) {
    // 1. Purana ya duplicate message -> ignore!
    if (msg.seq < this.expectedSeq || this.buffer.has(msg.seq)) {
      console.log(`[Receiver] Duplicate ignored: seq=${msg.seq}`);
      return;
    }

    // 2. Future message aa gaya (beech ka gayab hai) -> hold karo!
    if (msg.seq > this.expectedSeq) {
      console.log(`[Receiver] Out-of-order seq=${msg.seq} held in buffer (waiting for ${this.expectedSeq})`);
      this.buffer.set(msg.seq, msg);

      // Agar thodi der me missing message na aaye toh server se maang lo
      if (!this.gapTimer) {
        this.gapTimer = setTimeout(() => {
          this.gapTimer = null;
          const nextBuffered = Math.min(...this.buffer.keys());
          console.log(`[Receiver] Gap timeout! Asking server for seq [${this.expectedSeq}..${nextBuffered - 1}]`);
          this.onAskServerReplay(this.expectedSeq, nextBuffered - 1);
        }, 150);
      }
      return;
    }

    // 3. Bilkul sahi sequence (msg.seq === expectedSeq) -> dikhao + buffer drain karo!
    this.onDisplay(msg);
    this.expectedSeq++;

    while (this.buffer.has(this.expectedSeq)) {
      const bufferedMsg = this.buffer.get(this.expectedSeq);
      this.buffer.delete(this.expectedSeq);
      this.onDisplay(bufferedMsg);
      this.expectedSeq++;
    }

    if (this.buffer.size === 0 && this.gapTimer) {
      clearTimeout(this.gapTimer);
      this.gapTimer = null;
    }
  }
}

// --- Demo ---
const serverMsgs = [
  { seq: 1, text: "Hey!" },
  { seq: 2, text: "Kaise ho?" },
  { seq: 3, text: "Ye packet network me kho gaya tha" },
  { seq: 4, text: "Milte hain shaam ko!" },
];

const receiver = new OrderedReceiver(
  (msg) => console.log(`[Chat UI] seq=${msg.seq}: "${msg.text}"`),
  (from, to) => {
    for (let s = from; s <= to; s++) {
      receiver.receive(serverMsgs.find((m) => m.seq === s));
    }
  }
);

// Galat order me bhejo: 1 -> 4 -> 2 -> 2 (duplicate)
receiver.receive(serverMsgs[0]); // seq 1 -> UI
receiver.receive(serverMsgs[3]); // seq 4 -> buffered!
receiver.receive(serverMsgs[1]); // seq 2 -> UI (4 abhi bhi wait karega kyunki 3 missing hai)
receiver.receive(serverMsgs[1]); // seq 2 duplicate -> ignored
