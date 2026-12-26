// Who is asking, and how often.
import net from 'node:net';
export const cleanIp = (ip) => { ip = String(ip || '').trim().replace(/^\[|\]$/g, '').replace(/^::ffff:(?=\d+\.)/i, ''); return net.isIP(ip) ? ip.toLowerCase() : ''; };
export const isPrivate = (ip) => !ip || /^(10\.|127\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(ip) || /^(::1?$|f[cd]|fe[89ab])/i.test(ip);
const groups = (ip) => { const [a, b = ''] = ip.split('::'), L = a ? a.split(':') : [], R = b ? b.split(':') : []; return ip.includes('::') ? [...L, ...Array(Math.max(0, 8 - L.length - R.length)).fill('0'), ...R] : L; };
export function maskIp(ip) { if (!ip) return ''; if (net.isIPv4(ip)) return ip.replace(/\.\d+$/, '.0'); return groups(ip).slice(0, 3).join(':') + '::'; }
// A home with IPv6 has more addresses than there are grains of sand, so for limits the whole household counts as one.
export const netKey = (ip) => (!ip || !ip.includes(':') ? ip || '' : groups(ip).slice(0, 4).map((x) => parseInt(x, 16).toString(16)).join(':'));
// A bucket of tokens for each address.
export function limiter(perMinute, burst) {
  const m = new Map();
  return (key) => { const n = Date.now(); let b = m.get(key); if (!b) { if (m.size > 20000) m.clear(); m.set(key, b = { v: burst, t: n }); } b.v = Math.min(burst, b.v + ((n - b.t) / 60000) * perMinute); b.t = n; if (b.v < 1) return false; b.v--; return true; };
}
// A page on another site must not be able to post here.
export function sameOrigin(req) {
  const site = req.headers['sec-fetch-site']; if (site) return site === 'same-origin';
  try { return new URL(req.headers.origin).host === req.headers.host; } catch { return false; }
}
// The person at this very computer, and not a page elsewhere that points a name at it
export const atThisComputer = (req) => /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(req.headers.host || '') && /^(::1|127\.|::ffff:127\.)/.test(req.socket.remoteAddress || '') && !req.headers['x-forwarded-for'];
