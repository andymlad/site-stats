// Fetches one GoatCounter site's stats for a date range, server-side (no CORS problems).
// The API key comes from the browser in the Authorization header and is passed straight on – it is never stored here.
const PAGES = ['toprefs', 'locations', 'systems', 'browsers'];

export default async (req) => {
  const u = new URL(req.url);
  const site = (u.searchParams.get('site') || '').toLowerCase();
  const start = u.searchParams.get('start') || '', end = u.searchParams.get('end') || '';
  const auth = req.headers.get('authorization') || '';
  const bad = (status, error) => Response.json({ error }, { status, headers: { 'cache-control': 'no-store' } });
  if (!/^[a-z0-9][a-z0-9-]{1,49}$/.test(site)) return bad(400, 'Site code looks wrong');
  if (!/^\d{4}-\d\d-\d\dT\d\d:00:00Z$/.test(start) || !/^\d{4}-\d\d-\d\dT\d\d:00:00Z$/.test(end)) return bad(400, 'Bad date range');
  if (!/^Bearer \S{10,300}$/.test(auth)) return bad(401, 'No API key');

  const base = `https://${site}.goatcounter.com/api/v0/stats/`;
  const q = `start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`;
  const get = async (path, extra = '') => {
    const r = await fetch(`${base}${path}?${q}${extra}`, { headers: { Authorization: auth, 'Content-Type': 'application/json' } });
    const text = await r.text();
    if (!r.ok) { const e = new Error(text.slice(0, 200) || r.statusText); e.status = r.status; throw e; }
    return JSON.parse(text);
  };
  try {
    const [total, hits, ...rest] = await Promise.all([get('total'), get('hits', '&limit=12'), ...PAGES.map(p => get(p, '&limit=6'))]);
    const out = { total, hits };
    PAGES.forEach((p, i) => { out[p] = rest[i]; });
    return Response.json(out, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    const s = e.status || 502;
    const msg = s === 401 || s === 403 ? 'GoatCounter didn’t accept the API key for this site'
      : s === 404 ? 'GoatCounter couldn’t find this site code'
      : s === 429 ? 'Too many requests – GoatCounter asked us to slow down. Try a longer refresh time.'
      : 'GoatCounter error: ' + String(e.message).slice(0, 160);
    return bad(s >= 400 && s < 600 ? s : 502, msg);
  }
};

export const config = { path: '/api/gc' };
