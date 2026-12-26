// The numbers you can paint the globe with. Used by the server (tables) and the browser (globe).
const clamp = (x) => Math.min(1, Math.max(0, x));
export function oklch(L, C, h) {
  const a = C * Math.cos((h * Math.PI) / 180), b = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
    .map((v) => { v = clamp(v); return Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)); });
}
export const hex = ([r, g, b]) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
export const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
// one hue, light to dark, six steps
const ramp = (h, c = 0.15, n = 6) => Array.from({ length: n }, (_, i) => { const t = i / (n - 1); return hex(oklch(0.93 - 0.54 * t, c * (0.32 + 0.9 * t - 0.35 * t * t), h)); });
const round = (n, d = 0) => n.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
export const big = (n) => (n >= 1e12 ? `${round(n / 1e12, 1)} trillion` : n >= 1e9 ? `${round(n / 1e9, n >= 1e10 ? 0 : 2)} billion` : n >= 1e6 ? `${round(n / 1e6, n >= 1e8 ? 0 : 1)} million` : round(n));
export const ordinal = (n) => n + (['th', 'st', 'nd', 'rd'][(n % 100 >> 3) ^ 1 && n % 10 < 4 ? n % 10 : 0]);

const POWER = { Hydro: '#2268b4', Gas: '#f09035', Oil: '#b3322f', Coal: '#955a12', Nuclear: '#7f62d8', Wind: '#1f9e8f', Solar: '#dba600', 'Biomass, geothermal, other': '#5c8f2e' };

export const METRICS = [
  { id: 'le', name: 'Long lives', full: 'Life expectancy', unit: 'years', get: (w) => w.le, fmt: (v) => `${round(v, 1)} years`, breaks: [62, 68, 72, 76, 80], ramp: ramp(172, 0.13), high: 'Longest', low: 'Shortest', note: 'Life expectancy at birth, UN estimates for 2026.' },
  { id: 'dense', name: 'Crowds', full: 'People per square mile', unit: 'per sq mi', get: (w) => (w.pop && w.area ? w.pop / w.area : null), fmt: (v) => `${round(v, v < 10 ? 1 : 0)} per sq mi`, breaks: [25, 75, 200, 400, 1000], ramp: ramp(25, 0.19), high: 'Most crowded', low: 'Most room', note: 'Population divided by area, mid-2026.' },
  { id: 'pp', name: 'Money', full: 'GDP per person', unit: 'dollars', get: (w) => w.pp, fmt: (v) => `$${round(v)}`, breaks: [4000, 10000, 20000, 35000, 60000], ramp: ramp(300, 0.17), high: 'Richest', low: 'Poorest', note: 'GDP per person adjusted for local prices, IMF, 2026.' },
  { id: 'kids', name: 'Children', full: 'Children per woman', unit: 'children', get: (w) => w.kids, fmt: (v) => round(v, 2), breaks: [1.4, 1.8, 2.1, 3, 4], ramp: ramp(55, 0.15), high: 'Most', low: 'Fewest', note: 'Average births per woman, UN estimates for 2026. About 2.1 keeps a population level.' },
  { id: 'u15', name: 'Under 15', full: 'Share of people under 15', unit: '%', get: (w) => w.u15, fmt: (v) => `${round(v)}%`, breaks: [14, 18, 24, 30, 38], ramp: ramp(350, 0.17), high: 'Youngest', low: 'Oldest', note: 'Share of everyone alive in 2026 who is under 15.' },
  { id: 'net', name: 'Online', full: 'People online', unit: '%', get: (w) => w.net, fmt: (v) => `${round(v)}%`, breaks: [30, 50, 70, 85, 95], ramp: ramp(250, 0.15), high: 'Most', low: 'Least', note: 'Share of people using the internet, 2024.' },
  { id: 'peak', name: 'Peak people', full: 'Year the population peaks', unit: '', get: (w) => w.peak, fmt: (v) => (v >= 2099 ? 'still growing in 2100' : v <= 2026 ? `peaked in ${v}` : `peaks in ${v}`), breaks: [2026.5, 2050, 2070, 2085, 2098.9], labels: ['already past', 'by 2050', 'by 2070', 'by 2085', 'by 2100', 'after 2100'], ramp: ramp(130, 0.15), high: 'Latest', low: 'Earliest', note: 'From the UN’s middle projection.' },
  { id: 'pw', name: 'Electricity', full: 'Biggest source of electricity', get: (w) => w.pw, cat: POWER, fmt: (v) => v, note: 'The single largest source in each country’s mix.' },
  { id: 'road', name: 'Left or right', full: 'Side of the road', get: (w) => (w.left == null ? null : w.left ? 'Left' : 'Right'), cat: { Left: '#d9622b', Right: '#2268b4' }, fmt: (v) => `drives on the ${v.toLowerCase()}`, note: 'Which side people drive on.' },
  { id: 'temp', name: 'Weather', full: 'Warmest part of the day, in the capital', unit: '°F', month: true, get: (w, m = 0) => w.t?.[m], fmt: (v) => `${round(v)}°F (${round(((v - 32) * 5) / 9)}°C)`, breaks: [20, 40, 55, 65, 78, 90], ramp: ['#2a5aa8', '#6d9bd6', '#b9cde6', '#dcdad5', '#f0c08f', '#e07f45', '#b23a1e'], high: 'Hottest', low: 'Coldest', note: 'Average daily high in the main city, month by month.' },
];
export const step = (m, v) => { let i = 0; while (i < m.breaks.length && v >= m.breaks[i]) i++; return i; };
export const colorOf = (m, v) => (v == null ? null : m.cat ? m.cat[v] : m.ramp[step(m, v)]);
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function legend(m) {
  if (m.cat) return Object.entries(m.cat).map(([text, color]) => ({ text, color }));
  const f = (v) => (m.id === 'pp' ? `$${v / 1000}k` : String(v));
  return m.ramp.map((color, i) => ({ color, text: m.labels ? m.labels[i] : i === 0 ? `under ${f(m.breaks[0])}` : i === m.breaks.length ? `${f(m.breaks[i - 1])}+` : f(m.breaks[i - 1]) }));
}
