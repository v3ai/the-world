'use strict';
/* =====================================================================
   LIVE: measurements made in the last hours, fetched from services that allow it (CORS) and cached in this browser.
   - Space weather (NOAA Space Weather Prediction Center): the planetary K index (how disturbed Earth's magnetic field is, 0 to 9,
     in three-hour steps) and the solar wind at the L1 point, 1.5 million km sunward (speed, and the strength and north-south part of
     its magnetic field). US government data, public domain.
   - The Sun in extreme ultraviolet: the latest GOES-19 SUVI composite at 171 angstroms (NOAA), the glow of iron at about 600,000 K
     in the corona. A new image every few minutes.
   Nothing is sent; failures leave the illustrated or catalogued picture in place and the card says so.
   ===================================================================== */
const LIVE = (() => {
  const SW = 'https://services.swpc.noaa.gov/';
  const cache = (key, ms, get) => {
    try { const c = JSON.parse(sessionStorage.getItem('live_' + key) || 'null'); if (c && Date.now() - c.t < ms) return Promise.resolve(c.d); } catch (e) { }
    return get().then(d => { try { sessionStorage.setItem('live_' + key, JSON.stringify({ t: Date.now(), d })); } catch (e) { } return d; });
  };
  const json = u => fetch(u).then(r => r.ok ? r.json() : Promise.reject(new Error(u + ' ' + r.status)));
  let sw = null;
  function spaceWeather() {
    return sw || (sw = cache('sw', 10 * 60e3, () => Promise.all([json(SW + 'products/noaa-planetary-k-index.json'), json(SW + 'products/summary/solar-wind-speed.json').catch(() => null), json(SW + 'products/summary/solar-wind-mag-field.json').catch(() => null)])
      .then(([k, v, b]) => {
        const last = Array.isArray(k) && k.length ? k[k.length - 1] : null, kp = last ? +(last.Kp !== undefined ? last.Kp : last[1]) : null;
        const vs = v && v[0], bs = b && b[0];
        return { kp, kpTime: last && (last.time_tag || last[0]), speed: vs ? +vs.proton_speed : null, bt: bs ? +bs.bt : null, bz: bs ? +bs.bz_gsm : null, windTime: vs && vs.time_tag };
      })).catch(e => { sw = null; throw e; }));
  }
  // NOAA's scale of geomagnetic storms, from the K index
  function kpWords(kp) {
    const k = Math.round(kp);
    if (k <= 2) return ['quiet', 'aurora mostly only near the Arctic and Antarctic circles'];
    if (k === 3) return ['unsettled', 'aurora mostly only near the Arctic and Antarctic circles'];
    if (k === 4) return ['active', 'aurora a little further from the poles than usual'];
    if (k === 5) return ['a minor storm (G1)', 'aurora may be seen further from the poles than usual'];
    if (k === 6) return ['a moderate storm (G2)', 'aurora may be seen well away from the poles'];
    if (k === 7) return ['a strong storm (G3)', 'aurora may be seen at middle latitudes'];
    if (k === 8) return ['a severe storm (G4)', 'aurora may be seen at middle latitudes and beyond'];
    return ['an extreme storm (G5)', 'aurora may be seen far toward the tropics'];
  }
  const ago = iso => { const t = Date.parse(/Z$/.test(iso) ? iso : iso + 'Z'), h = (Date.now() - t) / 36e5; return isFinite(h) ? (h < 1 ? `${Math.max(1, Math.round(h * 60))} minutes ago` : `${Math.round(h)} hours ago`) : ''; };
  // the facts for a card; empty when the date shown is not today (the measurements are of now)
  function swFacts(d) {
    if (!d || d.kp === null || Math.abs(simTime - Date.now()) > 864e5) return null;
    const [lvl, aur] = kpWords(d.kp), F = [['Earth\'s magnetic field now', `Kp ${d.kp.toFixed(1)}: ${lvl} (measured ${ago(d.kpTime)})`], ['Aurora', aur]];
    if (d.speed) F.push(['Solar wind now', `${Math.round(d.speed)} km/s${d.bt !== null ? `, field ${d.bt} nT, pointing ${d.bz < 0 ? 'south (which lets more energy in)' : 'north'}` : ''} (measured 1.5 million km sunward of us, ${ago(d.windTime)})`]);
    return F;
  }
  const SUVI = SW + 'images/animations/suvi/primary/171/latest.png';
  return { spaceWeather, swFacts, kpWords, SUVI, cache };
})();
