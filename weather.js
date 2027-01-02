// The weather forecast and the chance to see the mountain. Pure functions: nothing here draws or stores.
// The places come from the trip file. Only their coordinates are sent, never anything about you.
const API = 'https://api.open-meteo.com/v1/forecast';
const DAILY = ['weather_code', 'temperature_2m_max', 'temperature_2m_min', 'precipitation_probability_max', 'wind_speed_10m_max'];
const HOURLY = ['cloud_cover_low', 'cloud_cover_mid', 'precipitation'];
const SUMMIT = 'summit';
export const STALE = 3 * 36e5;

/** Every place to ask about, in a fixed order: the answer comes back in the same order. */
const spots = plan => [...Object.entries(plan.places), [SUMMIT, plan.summit]];
export function forecastUrl(plan) {
  const all = spots(plan).map(x => x[1]);
  return `${API}?latitude=${all.map(p => p.lat).join()}&longitude=${all.map(p => p.lon).join()}&daily=${DAILY}&hourly=${HOURLY}&timezone=auto&forecast_days=16`;
}

const num = x => (typeof x === 'number' && Number.isFinite(x) ? x : null);
/** Keep only what the screens need. Days that the new forecast no longer has stay as they were. */
export function readForecast(plan, got, now, old) {
  const all = spots(plan), list = Array.isArray(got) ? got : [got];
  if (list.length !== all.length || !list.every(x => Array.isArray(x?.daily?.time) && Array.isArray(x?.hourly?.time))) throw new Error('not a forecast');
  const days = {}, hours = {};
  all.forEach(([id], i) => {
    const d = list[i].daily, t = list[i].hourly;
    days[id] = { ...old?.days?.[id] }; hours[id] = { ...old?.hours?.[id] };
    d.time.forEach((date, k) => { const [code, max, min, rain, wind] = DAILY.map(f => num(d[f]?.[k])); if (code !== null && max !== null && min !== null) days[id][date] = { code, max, min, rain, wind, at: now }; });
    const fresh = {};
    t.time.forEach((time, k) => { (fresh[time.slice(0, 10)] ||= {})[Number(time.slice(11, 13))] = HOURLY.map(f => num(t[f]?.[k])); });
    Object.assign(hours[id], fresh);
  });
  return { at: now, days, hours };
}

/** World Meteorological Organization weather codes, in short words with a picture. */
const WORDS = [[0, 'Clear', 'sun'], [1, 'Mostly clear', 'sun'], [2, 'Some cloud', 'partly'], [3, 'Cloudy', 'cloud'], [48, 'Fog', 'cloud'], [57, 'Light rain', 'rain'], [61, 'Light rain', 'rain'], [67, 'Rain', 'rain'],
  [71, 'Light snow', 'snow'], [77, 'Snow', 'snow'], [80, 'Light showers', 'rain'], [82, 'Heavy showers', 'rain'], [86, 'Snow showers', 'snow'], [99, 'Thunderstorm', 'rain']];
export const sky = code => { const [, text, icon] = WORDS.find(w => code <= w[0]) || WORDS[3]; return { text, icon }; };

/** One hour: 2 is clear, 1 is partly hidden, 0 is hidden. Low cloud hides the slopes, cloud in the middle hides the top. */
function seen(view, top) {
  if (!view || !top || [...view, ...top].some(x => x === null)) return null;
  const low = Math.max(view[0], top[0]), mid = Math.max(view[1], top[1]);
  if (low > 70 || mid > 90 || view[2] >= 0.2) return 0;
  return low <= 30 && mid <= 50 ? 2 : 1;
}
/** The chance to see the mountain during the hours you are there. null when the forecast does not reach the day. */
export function mountain(plan, forecast, date) {
  const f = plan.fuji?.[date], view = forecast?.hours?.[f?.from]?.[date], top = forecast?.hours?.[SUMMIT]?.[date];
  if (!f || !view || !top) return null;
  const hours = [];
  for (let n = f.hours[0]; n <= f.hours[1]; n++) hours.push({ hour: n, seen: seen(view[n], top[n]) });
  if (hours.some(x => x.seen === null)) return null;
  const clear = hours.filter(x => x.seen === 2).length, some = hours.filter(x => x.seen > 0).length;
  const chance = clear * 2 > hours.length ? 'good' : clear || some * 2 > hours.length ? 'some' : 'poor';
  const level = Math.max(...hours.map(x => x.seen));
  let best = null, run = null;
  for (const x of hours) {
    run = x.seen === level ? { from: run ? run.from : x.hour, to: x.hour + 1 } : null;
    if (run && (!best || run.to - run.from > best.to - best.from)) best = run;
  }
  return { chance, hours, best: level ? best : null };
}

/** How far ahead the forecast for this day was made, in words. */
export function trust(forecast, place, date) {
  const made = forecast?.days?.[place]?.[date]?.at;
  if (!made) return '';
  const ahead = (Date.parse(date + 'T03:00:00Z') - made) / 864e5;
  return ahead > 7 ? 'early guess' : ahead > 3 ? 'can still change' : '';
}
