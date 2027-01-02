// The weather on a day and the page with all days. Reads state; changes nothing.
import { glyph } from './art.js';
import { h } from './html.js';
import { dayLabel, duration } from './logic.js';
import { web } from './parts.js';
import { view } from './store.js';
import { mountain, sky, trust } from './weather.js';

const two = n => String(n).padStart(2, '0');
const CHANCE = { good: 'Good chance', some: 'Some chance', poor: 'Poor chance' };
const HOUR = ['hidden', 'partly hidden', 'clear'];
const plan = () => view.trip.weather;

const line = (id, date) => {
  const x = view.weather?.days[id]?.[date], s = x && sky(x.code), t = trust(view.weather, id, date);
  return x && h`<li>${glyph(s.icon)}<span><b>${plan().places[id].name}</b><i>${s.text}${t && `, ${t}`}</i></span><span class="num"><b>${Math.round(x.min)} to ${Math.round(x.max)}<span class="deg"> °C</span></b>${x.rain !== null && h`<i>${s.icon === 'snow' ? 'Snow' : 'Rain'} ${x.rain}%</i>`}</span></li>`;
};
/** One small mountain for each hour: whole, behind cloud, or gone. */
const hour = x => h`<li class="see${x.seen}"><span class="peak">${x.seen > 0 && glyph('fuji')}${x.seen < 2 && glyph('cloud')}</span><span aria-hidden="true">${two(x.hour)}</span><span class="sr">${two(x.hour)}:00 ${HOUR[x.seen]}</span></li>`;
function fuji(date) {
  const m = mountain(plan(), view.weather, date), f = plan().fuji[date];
  return m && h`<div class="fujiview"><p><b>Mount Fuji: ${CHANCE[m.chance].toLowerCase()}</b> ${f.where}. ${m.best ? `Best ${two(m.best.from)}:00 to ${two(m.best.to)}:00.` : 'Cloud covers it all the time you are there.'}</p><ol>${m.hours.map(hour)}</ol></div>`;
}
const body = date => { const rows = plan().days[date].map(id => line(id, date)).filter(Boolean); return rows.length > 0 && h`<ul class="sky-rows">${rows}</ul>${fuji(date)}`; };
const age = () => (view.weather ? `Updated ${duration(Math.max(6e4, Date.now() - view.weather.at))} ago.` : 'No forecast yet. It comes by itself when you have internet.');

/** The weather of one day, for the top of that day. */
export function weatherOf(date) {
  if (!plan()?.days[date]) return '';
  return h`<section class="weather" aria-label="Weather">${body(date)}<p class="soft">${age()} <a href="#more/weather">All days and live cameras</a></p></section>`;
}

export const weatherPage = () => (!plan() ? h`<p class="lead">This trip file has no places for a forecast. Download the newest trip first.</p>` : h`<p class="lead">${age()}</p>
  <button class="main wide" data-act="weather">Get the latest weather</button>
  <h2>Can you see Mount Fuji?</h2><p>An estimate from the cloud forecast, for the hours you are there. Look at a live camera before you leave. The word beside each town is the worst weather of its whole day, so it can say cloudy when the mountain is clear.</p>
  <p class="legend"><span class="see2"><span class="peak">${glyph('fuji')}</span>Clear</span><span class="see1"><span class="peak">${glyph('fuji')}${glyph('cloud')}</span>Partly hidden</span><span class="see0"><span class="peak">${glyph('cloud')}</span>Hidden</span></p>
  <p class="links">${plan().links.map(x => web(x.url, x.name))}</p>
  ${view.trip.days.filter(d => plan().days[d.date]).map(d => h`<h3><a href="#days/${d.date}">${dayLabel(d.date, true)}</a></h3><section class="weather">${body(d.date) || h`<p class="soft">No forecast for this day yet.</p>`}</section>`)}
  <p class="soft">${web('https://open-meteo.com/', 'Weather data by Open-Meteo.com')}</p>`);
