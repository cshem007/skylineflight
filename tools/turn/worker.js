// Cloudflare Worker: hands the game a temporary password for Cloudflare's TURN relay.
// Needs two secrets in the Worker's settings: TURN_KEY_ID and TURN_KEY_API_TOKEN. Never put them in this file.
// See README.md in this folder.

const PAGES = ['https://cshem007.github.io'];      // the web addresses that may ask
const HOURS = 12;

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') ?? '', ok = PAGES.includes(origin);
    const headers = { 'Cache-Control': 'no-store', Vary: 'Origin', ...(ok ? { 'Access-Control-Allow-Origin': origin } : {}) };
    const say = (status, body) => Response.json(body, { status, headers });
    if (request.method !== 'GET') return say(405, { error: 'GET only' });
    // Opened in a browser tab: tell whether it is set up, give nothing away.
    if (!ok) return say(origin ? 403 : 200, { ready: !!(env.TURN_KEY_ID && env.TURN_KEY_API_TOKEN) });
    if (!env.TURN_KEY_ID || !env.TURN_KEY_API_TOKEN) return say(500, { error: 'secrets missing' });
    try {
      const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID}/credentials/generate-ice-servers`, {
        method: 'POST', headers: { Authorization: `Bearer ${env.TURN_KEY_API_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ ttl: HOURS * 3600 })
      });
      if (!r.ok) return say(502, { error: `TURN service said ${r.status}` });
      return say(200, { iceServers: (await r.json()).iceServers });
    } catch { return say(502, { error: 'TURN service not reachable' }); }
  }
};
