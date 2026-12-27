// The way round for two devices whose networks do not let them connect directly: Metered's TURN relay (free plan, 500 MB
// a month, no card). A browser has to hold these to use the relay, so they are not secret. If somebody uses up the month,
// make a new credential in the Metered dashboard and delete this one.
const username = '0f1b77138a6462b6b129876d', credential = '/Cq7yXTs3qnZzS5Z', host = 'global.relay.metered.ca';
// three doors are enough (browsers get slow with more): fast UDP, plain TCP, and the one that looks like a secure website
const RELAY = [{ urls: [`turn:${host}:80`, `turn:${host}:80?transport=tcp`, `turns:${host}:443?transport=tcp`], username, credential }];

export function relays(): { urls: string[]; username: string; credential: string }[] {
  try { const test = localStorage.getItem('skyline.turn'); return test ? JSON.parse(test) : RELAY; } catch { return RELAY; }      // (the automated checks bring their own)
}
