// Fetches one GoatCounter site's stats for a date range, server-side (no CORS problems).
// The API key comes from the browser in the Authorization header and is passed straight on – it is never stored here.
const PAGES = ['toprefs', 'locations', 'systems'];
const wait = ms => new Promise(r => setTimeout(r, ms));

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
  // One request at a time, spaced out, with a retry if GoatCounter says "slow down" (429).
  const get = async (path, extra = '') => {
    let r, text;
    for (let attempt = 0; attempt < 3; attempt++) {
      r = await fetch(`${base}${path}?${q}${extra}`, { headers: { Authorization: auth, 'Content-Type': 'application/json' } });
      text = await r.text();
      if (r.status !== 429) break;
      const ra = Math.min(4, Number(r.headers.get('retry-after')) || (attempt + 1) * 1.5);
      await wait(ra * 1000);
    }
    if (!r.ok) { const e = new Error(text.slice(0, 200) || r.statusText); e.status = r.status; throw e; }
    return JSON.parse(text);
  };
  try {
    const out = { total: await get('total') };
    await wait(250); out.hits = await get('hits', '&limit=100'); // pages and events (tool uses, contact forms)
    for (const p of PAGES) { await wait(250); out[p] = await get(p, p === 'toprefs' ? '&limit=50' : '&limit=6'); } // all referrers, to count search engines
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
