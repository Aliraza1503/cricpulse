const EventEmitter = require('events');
const Redis = require('ioredis');

/**
 * Redis Pub/Sub wrapper with automatic in-memory EventEmitter fallback
 * when a local Redis server is unavailable.
 */
class PubSubBroker {
  constructor(redisUrl) {
    this.redisUrl = redisUrl || process.env.REDIS_URL || 'redis://127.0.0.1:6379';
    this.emitter = new EventEmitter();
    this.mode = 'initializing';
    this.pub = null;
    this.sub = null;
    this.handlers = new Map();
  }

  async init() {
    // Allow explicit opt-out or quick probe with short timeout
    const probeTimeoutMs = 1500;
    try {
      const options = {
        lazyConnect: true,
        connectTimeout: probeTimeoutMs,
        maxRetriesPerRequest: 1,
        retryStrategy: () => null,
        enableOfflineQueue: false,
      };

      const pub = new Redis(this.redisUrl, options);
      const sub = new Redis(this.redisUrl, options);

      // Suppress unhandled error events during connection probe
      pub.on('error', () => {});
      sub.on('error', () => {});

      await Promise.race([
        Promise.all([pub.connect(), sub.connect()]),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Redis connection timeout')), probeTimeoutMs)
        ),
      ]);

      await pub.ping();

      this.pub = pub;
      this.sub = sub;
      this.mode = 'redis';

      this.sub.on('message', (channel, message) => {
        try {
          const parsed = JSON.parse(message);
          this._dispatchLocal(channel, parsed);
        } catch (err) {
          console.error('[PubSub] Failed to parse Redis message:', err.message);
        }
      });

      this.pub.on('error', (err) => {
        if (this.mode === 'redis') {
          console.warn('[PubSub] Redis error, switching to in-memory fallback:', err.message);
          this._fallbackToMemory();
        }
      });

      console.log(`[PubSub] Connected to Redis at ${this.redisUrl}`);
    } catch (err) {
      this._fallbackToMemory(err.message);
    }
  }

  _fallbackToMemory(reason) {
    if (this.pub) {
      try { this.pub.disconnect(); } catch (_) {}
      this.pub = null;
    }
    if (this.sub) {
      try { this.sub.disconnect(); } catch (_) {}
      this.sub = null;
    }
    this.mode = 'in-memory';
    console.log(`[PubSub] Using in-memory Pub/Sub fallback (${reason || 'Redis unavailable'})`);
  }

  _dispatchLocal(channel, payload) {
    const callbacks = this.handlers.get(channel) || [];
    for (const cb of callbacks) {
      cb(payload);
    }
  }

  async subscribe(channel, handler) {
    if (!this.handlers.has(channel)) {
      this.handlers.set(channel, []);
      if (this.mode === 'redis' && this.sub) {
        await this.sub.subscribe(channel);
      }
    }
    this.handlers.get(channel).push(handler);
  }

  async publish(channel, payload) {
    if (this.mode === 'redis' && this.pub) {
      try {
        await this.pub.publish(channel, JSON.stringify(payload));
        return;
      } catch (err) {
        console.warn('[PubSub] Publish error, falling back to memory:', err.message);
        this._fallbackToMemory(err.message);
      }
    }
    // In-memory async dispatch
    setImmediate(() => this._dispatchLocal(channel, payload));
  }

  getStatus() {
    return {
      mode: this.mode,
      url: this.mode === 'redis' ? this.redisUrl : 'in-memory://local',
    };
  }
}

module.exports = { PubSubBroker };
