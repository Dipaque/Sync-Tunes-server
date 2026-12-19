// config/ytmusic.js
class YTMusicClient {
    constructor() {
      this.client = null;
      this.initPromise = null;
    }
  
    /**
     * Lazily initializes YTMusic once and deduplicates concurrent startup calls.
     */
    async getClient() {
      if (this.client) return this.client;
  
      if (!this.initPromise) {
        this.initPromise = (async () => {
          try {
            // Dynamic import works cleanly for both ESM and CommonJS builds of ytmusic-api
            const mod = await import("ytmusic-api");
            const YTMusic = mod.default || mod;
  
            const instance = new YTMusic();
            await instance.initialize({
              cookies: process.env.YTMUSIC_COOKIES || undefined,
              GL: process.env.YTMUSIC_GL || "IN",
              HL: process.env.YTMUSIC_HL || "en",
            });
  
            this.client = instance;
            console.log("✅ YTMusic initialized");
            return this.client;
          } catch (err) {
            this.initPromise = null;
            this.client = null;
            console.error("❌ YTMusic initialization failed:", err);
            throw err;
          }
        })();
      }
  
      return this.initPromise;
    }
  }
  
  const ytmusicClient = new YTMusicClient();
  
  /**
   * Proxy that auto-initializes YTMusic on any method call.
   * Lets you import `ytmusic` at the top level and call API methods directly.
   */
  const ytmusic = new Proxy(ytmusicClient, {
    get(target, prop) {
      // Prevent Promises/Node inspect from treating the proxy as a thenable
      if (prop === "then" || typeof prop === "symbol") {
        return undefined;
      }
  
      // Expose wrapper methods like `ytmusic.getClient()` for optional pre-warming
      if (prop in target) {
        return typeof target[prop] === "function"
          ? target[prop].bind(target)
          : target[prop];
      }
  
      // Intercept any ytmusic-api method (getArtist, getSong, search, etc.)
      return async (...args) => {
        const client = await target.getClient();
        const member = client[prop];
  
        if (typeof member !== "function") {
          return member;
        }
        return member.apply(client, args);
      };
    },
  });
  
  module.exports = ytmusic;