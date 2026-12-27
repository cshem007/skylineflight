# TURN relay for multiplayer

Race rooms connect the players' devices directly. Some networks block that; then the data goes through Cloudflare's TURN relay instead.
The first 1,000 GB a month are free, then $0.05 per GB (December 2026).

1. Cloudflare dashboard, **Realtime > TURN Server**: create a key. Save the key ID and the secret (the secret is shown once).
2. **Workers**: create a Worker and replace its code with `worker.js`.
3. In the Worker's settings add two variables of type **Secret**: `TURN_KEY_ID` and `TURN_KEY_API_TOKEN`.
4. Open the Worker's address in a browser. It must say `{"ready":true}`.
5. Put that address in `TURN_URL` in `src/race/turn.ts`.

The two secrets never go into this repository. If one leaks, delete the key in the dashboard and create a new one.
