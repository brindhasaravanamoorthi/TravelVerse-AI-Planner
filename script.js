/* ================== GLOBAL STATE ================== */
let currentTrip = null;
let trips = JSON.parse(localStorage.getItem('travelverseTrips')) || [];

const input = document.getElementById('countryInput');
const searchBtn = document.getElementById('searchBtn');
const loader = document.getElementById('loader');
const resultArea = document.getElementById('resultArea');
const toast = document.getElementById('toast');

const themeToggle = document.getElementById('themeToggle');

function applyTheme(theme){
  document.body.classList.toggle('light', theme === 'light');
  if(themeToggle) themeToggle.innerText = theme === 'light' ? '☀️' : '🌙';
  localStorage.setItem('travelverseTheme', theme);
}

applyTheme(localStorage.getItem('travelverseTheme') || 'dark');

if(themeToggle){
  themeToggle.addEventListener('click', function(){
    const nextTheme = document.body.classList.contains('light') ? 'dark' : 'light';
    applyTheme(nextTheme);
  });
}

/* ================== SCROLL REVEAL  ================== */
function initScrollReveal(){
  const revealEls = document.querySelectorAll('.reveal');
  revealEls.forEach(el => {
    const delay = el.dataset.delay;
    if(delay) el.style.transitionDelay = delay + 'ms';
  });

  if('IntersectionObserver' in window){
    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if(entry.isIntersecting){
          entry.target.classList.add('inview');
        } else {
          entry.target.classList.remove('inview');
        }
      });
    }, { threshold: 0.15 });
    revealEls.forEach(el => observer.observe(el));
  } else {
    revealEls.forEach(el => el.classList.add('inview'));
  }
}
initScrollReveal();

/* ================== NAV + HERO ENTRANCE  ================== */
window.requestAnimationFrame(() => {
  document.querySelector('.glassNav').classList.add('navIn');
  ['h1', '.heroPara', '.heroBtns', '.heroStats'].forEach((selector, i) => {
    const el = document.querySelector('.heroSection ' + selector);
    if(el){
      el.style.transitionDelay = (i * 150) + 'ms';
      requestAnimationFrame(() => el.classList.add('heroIn'));
    }
  });
});

function showToast(text){
  toast.innerText = text;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 2300);
}

/* ================== PRELOADER ================== */
window.addEventListener('load', function(){
  const pre = document.getElementById('preloader');
  setTimeout(() => pre.classList.add('hidden'), 500);
});

/* ================== SCROLL PROGRESS + BACK TO TOP ================== */
const scrollProgress = document.getElementById('scrollProgress');
const backToTop = document.getElementById('backToTop');
window.addEventListener('scroll', function(){
  let h = document.documentElement;
  let scrolled = (h.scrollTop) / (h.scrollHeight - h.clientHeight) * 100;
  scrollProgress.style.width = scrolled + '%';
  backToTop.classList.toggle('show', h.scrollTop > 500);
});
backToTop.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));

/* ================== MAP (Google Maps embed iframe) ================== */
const mapFrame = document.getElementById('map');

/* ================== COUNTRY SEARCH ================== */
function quickSearch(name){
  input.value = name;
  getCountryData();
}

searchBtn.addEventListener('click', getCountryData);
input.addEventListener('keydown', function(e){
  if(e.key === 'Enter') getCountryData();
});

/* ================== VOICE SEARCH (Web Speech API — built into the browser) ================== */
const voiceBtn = document.getElementById('voiceSearchBtn');
const voiceHint = document.getElementById('voiceHint');
const SpeechRecognitionApi = window.SpeechRecognition || window.webkitSpeechRecognition;

if(SpeechRecognitionApi){
  const recognizer = new SpeechRecognitionApi();
  recognizer.lang = 'en-US';
  recognizer.interimResults = false;

  voiceBtn.addEventListener('click', () => {
    voiceBtn.classList.add('listening');
    voiceHint.classList.remove('hide');
    recognizer.start();
  });

  recognizer.addEventListener('result', (e) => {
    const spokenText = e.results[0][0].transcript;
    input.value = spokenText;
    getCountryData();
  });

  const stopListeningUI = () => { voiceBtn.classList.remove('listening'); voiceHint.classList.add('hide'); };
  recognizer.addEventListener('end', stopListeningUI);
  recognizer.addEventListener('error', () => { stopListeningUI(); showToast('Could not hear that, please try again'); });
}
else{
  // Older/unsupported browsers (e.g. Firefox desktop) simply don't get the feature.
  voiceBtn.addEventListener('click', () => showToast('Voice search is not supported in this browser'));
}

async function getCountryData(){
  let country = input.value.trim();
  if(country === ''){
    showToast('Please enter a country name');
    return;
  }

  loader.classList.remove('hide');
  resultArea.classList.add('hide');

  try{
    let c = await fetchCountry(country);
    let currencyCode = c.currencies ? Object.keys(c.currencies)[0] : 'N/A';
    let currencyName = c.currencies && c.currencies[currencyCode] ? c.currencies[currencyCode].name : 'N/A';
    let languageName = c.languages ? Object.values(c.languages)[0] : 'N/A';

    currentTrip = {
      id: Date.now(),
      name: c.name.common,
      official: c.name.official,
      capital: c.capital ? c.capital[0] : 'No capital found',
      region: c.region || 'N/A',
      subregion: c.subregion || 'N/A',
      population: c.population || 0,
      flag: c.flags.png,
      currency: currencyCode,
      currencyName: currencyName,
      language: languageName,
      latitude: c.latlng ? c.latlng[0] : 20,
      longitude: c.latlng ? c.latlng[1] : 0,
      centreLat: c.latlng ? c.latlng[0] : 20,
      centreLon: c.latlng ? c.latlng[1] : 0,
      timezone: c.timezones ? c.timezones[0] : 'N/A',
      cca2: c.cca2 || ''
    };

    // Prefer the capital city's real coordinates over the country's raw
    // geometric centre for anything shown to the traveller (map pin, weather,
    // local time, air quality, sunrise/sunset). The centre point can sit far
    // from any city — e.g. it's empty wilderness for Canada, and nowhere near
    // New Delhi for India — which made the map pin and live data look like
    // they belonged to a random spot in the country instead of the capital.
    if(currentTrip.capital && currentTrip.capital !== 'No capital found'){
      const capitalPoint = await geocodeCity(currentTrip.capital, currentTrip.cca2);
      if(capitalPoint){
        currentTrip.latitude = capitalPoint.lat;
        currentTrip.longitude = capitalPoint.lon;
      }
    }

    fillCountryUI();
    moveMap();
    let tzInfo = await getTimezoneInfo(currentTrip.latitude, currentTrip.longitude);
    currentTrip.timezone = tzInfo.tzName;
    document.getElementById('currencyText').innerText = `${currentTrip.currency} - ${currentTrip.currencyName}. Time zone: ${currentTrip.timezone}`;
    startLocalClock(tzInfo.offsetMinutes, tzInfo.tzName);
    await getWeather(currentTrip.latitude, currentTrip.longitude, currentTrip.capital);
    await getWiki(currentTrip.name);
    createPackingList();
    createRecommendations();
    setBestTimeToVisit(currentTrip.latitude);
    setFlightSearch(currentTrip.name, currentTrip.capital, currentTrip.cca2);

    // Real-time extras — each wrapped so one failing API never blocks the rest.
    getAirQuality(currentTrip.latitude, currentTrip.longitude);
    getEmergencyNumbers(currentTrip.cca2);
    getPublicHolidays(currentTrip.cca2);
    getFamousPlaces(currentTrip.cca2, currentTrip.name, currentTrip.centreLat, currentTrip.centreLon, currentTrip.latitude, currentTrip.longitude);
    resetDistanceCard();

    resultArea.classList.remove('hide');
    showToast('Destination loaded successfully ✈️');
  }
  catch(err){
    console.log(err);
    showToast('Country not found. Try India, Japan, France');
  }
  loader.classList.add('hide');
}

// NOTE: restcountries.com's old free v3.1 API (used here originally) is now
// deprecated by its provider. It has moved to a paid/key-required "v5" API,
// and the old endpoint is unreliable (CORS/network errors, intermittent 400s).
// To keep this app free and key-free, we instead load a static, open-source
// country dataset (mledoze/countries, served via the jsDelivr CDN, which sends
// proper CORS headers) once, and search it locally. Same fields, no API key,
// no rate limits, no CORS problems.
let allCountriesCache = null;

async function loadAllCountries(){
  if(allCountriesCache) return allCountriesCache;

  let urls = [
    'https://cdn.jsdelivr.net/npm/world-countries@5/dist/countries.json',
    'https://cdn.jsdelivr.net/gh/mledoze/countries/dist/countries.json',
    'https://raw.githubusercontent.com/mledoze/countries/master/dist/countries.json'
  ];

  for(let url of urls){
    try{
      let res = await fetch(url);
      if(res.ok){
        let data = await res.json();
        if(Array.isArray(data) && data.length > 0){
          allCountriesCache = data;
          return data;
        }
      }
    }
    catch(e){
      console.log('loadAllCountries attempt failed for', url, e);
    }
  }
  throw new Error('Could not load country dataset');
}

async function fetchCountry(country){
  let all = await loadAllCountries();
  let q = country.trim().toLowerCase();

  let match = all.find(c =>
    c.name.common.toLowerCase() === q ||
    c.name.official.toLowerCase() === q ||
    (c.altSpellings || []).some(a => a.toLowerCase() === q)
  );

  if(!match){
    match = all.find(c =>
      c.name.common.toLowerCase().includes(q) ||
      c.name.official.toLowerCase().includes(q)
    );
  }

  if(!match) throw new Error('Country not found');

  // Normalize flags so the rest of the app (which expects c.flags.png) still works,
  // with a flagcdn.com fallback if this dataset's entry lacks a png url.
  if(!match.flags || !match.flags.png){
    match.flags = match.flags || {};
    match.flags.png = `https://flagcdn.com/w320/${(match.cca2 || '').toLowerCase()}.png`;
  }

  return match;
}

function fillCountryUI(){
  document.getElementById('flagImg').src = currentTrip.flag;
  document.getElementById('countryName').innerText = currentTrip.name;
  document.getElementById('countryDetails').innerText = `${currentTrip.official} • ${currentTrip.subregion} • Population: ${currentTrip.population.toLocaleString()}`;
  document.getElementById('capitalChip').innerText = 'Capital: ' + currentTrip.capital;
  document.getElementById('regionChip').innerText = 'Region: ' + currentTrip.region;
  document.getElementById('languageChip').innerText = 'Language: ' + currentTrip.language;
  document.getElementById('currencyChip').innerText = 'Currency: ' + currentTrip.currency;
  document.getElementById('currencyText').innerText = `${currentTrip.currency} - ${currentTrip.currencyName}. Time zone: ${currentTrip.timezone}`;
}

function moveMap(){
  if(!mapFrame) return;
  mapFrame.src = `https://www.google.com/maps?q=${currentTrip.latitude},${currentTrip.longitude}&z=5&output=embed`;
}

/* ================== LIVE LOCAL TIME CLOCK ================== */
let clockIntervalId = null;

// The static country dataset doesn't reliably include timezone info, so instead
// we ask Open-Meteo (same free, key-free API used for weather) for the real UTC
// offset at these exact coordinates. timezone=auto makes it resolve the correct
// IANA zone and offset, including current daylight-saving status, automatically.
async function getTimezoneInfo(lat, lon){
  try{
    let url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m&timezone=auto`;
    let res = await fetch(url);
    let data = await res.json();
    return {
      offsetMinutes: typeof data.utc_offset_seconds === 'number' ? data.utc_offset_seconds / 60 : 0,
      tzName: data.timezone || 'UTC'
    };
  }
  catch(e){
    console.log('getTimezoneInfo failed', e);
    return { offsetMinutes: 0, tzName: 'UTC' };
  }
}

function startLocalClock(offsetMinutes, tzName){
  if(clockIntervalId) clearInterval(clockIntervalId);

  let userOffsetMinutes = -new Date().getTimezoneOffset(); // browser gives minutes behind UTC (inverted)

  function render(){
    let now = new Date();
    let utcMs = now.getTime() + (now.getTimezoneOffset() * 60000);
    let destTime = new Date(utcMs + offsetMinutes * 60000);

    let hours24 = destTime.getHours();
    let hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
    let ampm = hours24 < 12 ? 'AM' : 'PM';
    let mm = String(destTime.getMinutes()).padStart(2, '0');
    let ss = String(destTime.getSeconds()).padStart(2, '0');
    let dateStr = destTime.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });

    let isDay = hours24 >= 6 && hours24 < 18;
    let icon = isDay ? '☀️' : '🌙';

    let diffMinutes = offsetMinutes - userOffsetMinutes;
    let diffHours = diffMinutes / 60;
    let diffText;
    if(Math.abs(diffMinutes) < 1){
      diffText = 'Same time as you';
    } else {
      let absHours = Math.abs(diffHours);
      let roundedText = Number.isInteger(absHours) ? absHours : absHours.toFixed(1);
      diffText = diffHours > 0
        ? `${roundedText} hr ahead of you`
        : `${roundedText} hr behind you`;
    }

    let el = document.getElementById('localTimeText');
    if(el){
      el.innerHTML = `${icon} <strong>${hours12}:${mm}:${ss} ${ampm}</strong><br>${dateStr}<br><span class="tzDiff">${diffText} • ${tzName || 'UTC'}</span>`;
    }
  }

  render();
  clockIntervalId = setInterval(render, 1000);
}

// WMO weather codes -> emoji + short label, used for the 5-day outlook strip
function wmoToIcon(code){
  if(code === 0) return ['☀️','Clear'];
  if([1,2].includes(code)) return ['🌤️','Mostly clear'];
  if(code === 3) return ['☁️','Cloudy'];
  if([45,48].includes(code)) return ['🌫️','Foggy'];
  if([51,53,55,56,57].includes(code)) return ['🌦️','Drizzle'];
  if([61,63,65,66,67].includes(code)) return ['🌧️','Rain'];
  if([71,73,75,77].includes(code)) return ['🌨️','Snow'];
  if([80,81,82].includes(code)) return ['🌧️','Showers'];
  if([85,86].includes(code)) return ['🌨️','Snow showers'];
  if([95,96,99].includes(code)) return ['⛈️','Storm'];
  return ['🌡️','—'];
}

async function getWeather(lat, lon, capitalName){
  try{
    let url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,wind_speed_10m,relative_humidity_2m&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max&timezone=auto&forecast_days=5`;
    let res = await fetch(url);
    let data = await res.json();
    let w = data.current;
    const cityTag = capitalName && capitalName !== 'No capital found' ? ` <span class="tzDiff">· ${capitalName}</span>` : '';
    document.getElementById('weatherText').innerHTML = `Temperature: ${w.temperature_2m}°C | Humidity: ${w.relative_humidity_2m}% | Wind: ${w.wind_speed_10m} km/h${cityTag}`;

    // Keep today's real numbers around so createPackingList() can react to them
    // instead of always showing the same fixed list.
    if(currentTrip){
      currentTrip.weatherSummary = {
        temp: w.temperature_2m,
        humidity: w.relative_humidity_2m,
        wind: w.wind_speed_10m,
        code: data.daily && data.daily.weather_code ? data.daily.weather_code[0] : null
      };
    }

    renderForecastStrip(data.daily);
    renderSunTimes(data.daily, capitalName);
  }
  catch(err){
    document.getElementById('weatherText').innerText = 'Weather data currently unavailable';
    document.getElementById('forecastStrip').innerHTML = '<p class="fcHint">5-day forecast currently unavailable</p>';
    document.getElementById('sunText').innerText = 'Sunrise/sunset data currently unavailable';
  }
}

function renderForecastStrip(daily){
  const strip = document.getElementById('forecastStrip');
  if(!daily || !daily.time){ strip.innerHTML = '<p class="fcHint">5-day forecast currently unavailable</p>'; return; }
  strip.innerHTML = '';
  daily.time.forEach((dateStr, i) => {
    const [icon, label] = wmoToIcon(daily.weather_code[i]);
    const dayName = new Date(dateStr).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
    strip.innerHTML += `
      <div class="fcDay">
        <div class="fcName">${dayName}</div>
        <div class="fcIcon">${icon}</div>
        <div class="fcTemp">${Math.round(daily.temperature_2m_max[i])}° / ${Math.round(daily.temperature_2m_min[i])}°</div>
        <div class="fcTemp">${label}</div>
      </div>`;
  });
}

function renderSunTimes(daily, capitalName){
  const el = document.getElementById('sunText');
  if(!daily || !daily.sunrise || !daily.sunrise[0]){ el.innerText = 'Sunrise/sunset data currently unavailable'; return; }
  const fmt = iso => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const cityTag = capitalName && capitalName !== 'No capital found' ? `Local time at ${capitalName}` : 'Local time at your destination';
  el.innerHTML = `🌅 Sunrise: <strong>${fmt(daily.sunrise[0])}</strong><br>🌇 Sunset: <strong>${fmt(daily.sunset[0])}</strong><br><span class="tzDiff">${cityTag}</span>`;
}

/* ================== LIVE AIR QUALITY (Open-Meteo Air Quality API) ================== */
async function getAirQuality(lat, lon){
  const el = document.getElementById('airQualityText');
  el.innerText = 'Loading live air quality...';
  try{
    const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&current=us_aqi,pm2_5,pm10`;
    const res = await fetch(url);
    const data = await res.json();
    const aqi = data.current && typeof data.current.us_aqi === 'number' ? Math.round(data.current.us_aqi) : null;
    if(aqi === null){ el.innerText = 'Air quality data currently unavailable'; return; }

    let cls = 'aqiGood', label = 'Good';
    if(aqi > 200){ cls = 'aqiHazardous'; label = 'Hazardous'; }
    else if(aqi > 100){ cls = 'aqiUnhealthy'; label = 'Unhealthy'; }
    else if(aqi > 50){ cls = 'aqiModerate'; label = 'Moderate'; }

    el.innerHTML = `<span class="aqiPill ${cls}">US AQI ${aqi} · ${label}</span><br>PM2.5: ${data.current.pm2_5 ?? '—'} µg/m³ · PM10: ${data.current.pm10 ?? '—'} µg/m³`;
  }
  catch(err){
    el.innerText = 'Air quality data currently unavailable';
  }
}

/* ================== EMERGENCY NUMBERS (emergencynumberapi.com, free & key-free) ================== */
async function getEmergencyNumbers(cca2){
  const el = document.getElementById('emergencyText');
  if(!cca2){ el.innerText = 'Emergency numbers unavailable for this country'; return; }
  el.innerText = 'Loading emergency numbers...';
  try{
    const res = await fetch(`https://emergencynumberapi.com/api/country/${cca2}`);
    const json = await res.json();
    const d = json.data;
    if(!d){ throw new Error('no data'); }
    const police = d.police && d.police.all ? d.police.all.join(', ') : (d.dispatch && d.dispatch.all ? d.dispatch.all.join(', ') : '—');
    const ambulance = d.ambulance && d.ambulance.all ? d.ambulance.all.join(', ') : '—';
    const fire = d.fire && d.fire.all ? d.fire.all.join(', ') : '—';
    el.innerHTML = `👮 Police: <strong>${police}</strong><br>🚑 Ambulance: <strong>${ambulance}</strong><br>🚒 Fire: <strong>${fire}</strong>`;
  }
  catch(err){
    el.innerText = 'If unsure, dial 112 (works as a general emergency number in most countries).';
  }
}

/* ================== UPCOMING PUBLIC HOLIDAYS (date.nager.at, free & key-free) ==================
   date.nager.at has good coverage for Europe/Americas but gaps elsewhere (e.g. India isn't
   in its dataset), so it returns nothing there even though it "works" technically. As a
   fallback for such countries, a small set of well-known, fixed-date national holidays is
   used to compute the next occurrence, so the card still shows something accurate rather
   than an "unavailable" message. */
const fixedNationalHolidays = {
  IN: [
    { month: 1, day: 26, name: 'Republic Day' },
    { month: 8, day: 15, name: 'Independence Day' },
    { month: 10, day: 2, name: 'Gandhi Jayanti' }
  ]
};

function nextFixedHolidays(cca2){
  const defs = fixedNationalHolidays[cca2];
  if(!defs) return [];
  const now = new Date();
  const items = defs.map(d => {
    let date = new Date(now.getFullYear(), d.month - 1, d.day);
    if(date < now) date = new Date(now.getFullYear() + 1, d.month - 1, d.day);
    return { date, name: d.name };
  });
  items.sort((a, b) => a.date - b.date);
  return items;
}

async function getPublicHolidays(cca2){
  const el = document.getElementById('holidayText');
  if(!cca2){ el.innerText = 'Holiday data unavailable for this country'; return; }
  el.innerText = 'Loading upcoming holidays...';
  try{
    const res = await fetch(`https://date.nager.at/api/v3/NextPublicHolidays/${cca2}`);
    if(!res.ok) throw new Error('not supported');
    const list = await res.json();
    if(!Array.isArray(list) || list.length === 0) throw new Error('no data for this country');
    el.innerHTML = list.slice(0, 3).map(h => {
      const d = new Date(h.date).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
      return `📌 <strong>${h.localName}</strong> — ${d}`;
    }).join('<br>');
  }
  catch(err){
    const fallback = nextFixedHolidays(cca2);
    if(fallback.length > 0){
      el.innerHTML = fallback.slice(0, 3).map(h => {
        const d = h.date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
        return `📌 <strong>${h.name}</strong> — ${d}`;
      }).join('<br>') + '<br><span style="opacity:.7;font-size:12px">Fixed national holidays shown — live source has no data for this country.</span>';
    } else {
      el.innerText = 'No upcoming public holiday data available for this country';
    }
  }
}

/* ================== REAL DISTANCE & FLIGHT TIME FROM VISITOR'S LOCATION ================== */
function haversineKm(lat1, lon1, lat2, lon2){
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat/2)**2 + Math.cos(lat1*Math.PI/180) * Math.cos(lat2*Math.PI/180) * Math.sin(dLon/2)**2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}

function resetDistanceCard(){
  document.getElementById('distanceText').innerText = 'Share your location to see real distance and estimated flight time to your destination.';
}

document.getElementById('useLocationBtn').addEventListener('click', function(){
  if(!currentTrip){ showToast('Search a destination first'); return; }
  const el = document.getElementById('distanceText');
  if(!navigator.geolocation){ el.innerText = 'Geolocation is not supported by this browser'; return; }

  el.innerText = 'Locating you...';
  navigator.geolocation.getCurrentPosition(function(pos){
    const { latitude: uLat, longitude: uLon } = pos.coords;
    const distKm = haversineKm(uLat, uLon, currentTrip.latitude, currentTrip.longitude);
    // ~850 km/h average cruise speed + 45 min fixed for taxi/takeoff/landing/climb
    const flightHoursRaw = distKm / 850 + 0.75;
    const hours = Math.floor(flightHoursRaw);
    const mins = Math.round((flightHoursRaw - hours) * 60);
    el.innerHTML = `📏 Distance: <strong>${Math.round(distKm).toLocaleString()} km</strong> (${Math.round(distKm * 0.6214).toLocaleString()} miles)<br>✈️ Estimated non-stop flight time: <strong>${hours}h ${mins}m</strong><br><span class="tzDiff">Straight-line estimate — actual routes and layovers may add time</span>`;
  }, function(err){
    el.innerText = 'Location permission denied or unavailable. Please allow location access to see this.';
  }, { timeout: 10000 });
});

/* PDF export removed — keeping the app focused on real live data instead of a static export */

async function getWiki(country){
  try{
    let res = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(country)}`);
    let data = await res.json();
    document.getElementById('wikiText').innerText = data.extract ? data.extract.slice(0, 220) + '...' : 'Country snapshot unavailable';
  }
  catch(err){
    document.getElementById('wikiText').innerText = 'Country snapshot unavailable';
  }
}

// Base items every trip needs, plus extra items added only when today's real
// weather at the destination calls for them (rain, cold, heat, wind).
function createPackingList(){
  let items = ['Passport and ID proof','Power bank and charger','Comfortable shoes','Travel insurance','Offline map download','Local currency/card','Camera or phone storage','Emergency medicines'];
  let w = currentTrip ? currentTrip.weatherSummary : null;

  if(w){
    const rainyCodes = [51,53,55,56,57,61,63,65,66,67,80,81,82,95,96,99];
    const snowyCodes = [71,73,75,77,85,86];

    if(w.temp <= 10) items.push('Heavy winter jacket, gloves and thermal wear');
    else if(w.temp <= 20) items.push('Light jacket or sweater');
    else if(w.temp >= 32) items.push('Sunscreen, sunglasses and a hat');
    else items.push('Light, breathable clothing');

    if(w.code !== null && snowyCodes.includes(w.code)) items.push('Snow boots and waterproof gloves');
    else if(w.code !== null && rainyCodes.includes(w.code)) items.push('Umbrella or raincoat');

    if(w.wind >= 25) items.push('Windbreaker');
    if(w.humidity >= 75) items.push('Moisture-wicking, quick-dry clothing');
  }
  else{
    items.push('Light jacket');
  }

  let list = document.getElementById('packingList');
  list.innerHTML = '';
  items.forEach(item => list.innerHTML += `<li>${item}</li>`);
}

function createRecommendations(){
  let name = currentTrip ? currentTrip.name : 'your destination';
  let cards = [
    {type:'place', emoji:'🏰', title:'Iconic Places', text:`Visit famous landmarks, old streets, museums and viewpoints in ${name}.`, tag:'Places'},
    {type:'place', emoji:'🌄', title:'Nature Spots', text:'Try lakes, mountains, gardens, waterfalls and sunrise points for photos.', tag:'Explore'},
    {type:'food', emoji:'🍽️', title:'Local Food Hunt', text:'Taste popular local food, desserts and street snacks after checking reviews.', tag:'Food'},
    {type:'activity', emoji:'🚆', title:'City Pass Plan', text:'Use metro/train day passes where available to reduce travel cost.', tag:'Budget'},
    {type:'activity', emoji:'📸', title:'Photo Route', text:'Keep golden hour time for photoshoots and reels.', tag:'Fun'},
    {type:'safety', emoji:'🛡️', title:'Safety Reminder', text:'Keep passport copy, emergency number, offline map and hotel address.', tag:'Safety'},
    {type:'activity', emoji:'🛍️', title:'Shopping Zone', text:'Explore local markets for souvenirs, chocolates, clothes and gifts.', tag:'Shopping'},
    {type:'food', emoji:'☕', title:'Cafe Break', text:'Add one relaxed cafe stop daily so the trip does not feel rushed.', tag:'Relax'}
  ];
  renderRecommendations(cards);
}

function renderRecommendations(cards){
  let grid = document.getElementById('recommendGrid');
  grid.innerHTML = '';
  cards.forEach(card => {
    grid.innerHTML += `
      <div class="col-md-6 col-lg-3 recommendItem" data-type="${card.type}">
        <div class="recommendCard">
          <span class="tagChip">${card.tag}</span>
          <div class="emoji">${card.emoji}</div>
          <h4>${card.title}</h4>
          <p>${card.text}</p>
        </div>
      </div>`;
  });
}

document.querySelectorAll('.filterTabs button').forEach(btn => {
  btn.addEventListener('click', function(){
    document.querySelectorAll('.filterTabs button').forEach(b => b.classList.remove('active'));
    this.classList.add('active');
    let filter = this.dataset.filter;
    document.querySelectorAll('.recommendItem').forEach(item => {
      item.style.display = filter === 'all' || item.dataset.type === filter ? 'block' : 'none';
    });
  });
});

document.getElementById('nearbyBtn').addEventListener('click', function(){
  if(!currentTrip){ showToast('Search a country first'); return; }
  createRecommendations();
  location.hash = '#recommend';
  showToast('Nearby ideas generated 📍');
});

document.getElementById('saveTripBtn').addEventListener('click', function(){
  if(!currentTrip){ showToast('Search a destination first'); return; }
  trips.push({...currentTrip, savedDate: new Date().toLocaleDateString()});
  localStorage.setItem('travelverseTrips', JSON.stringify(trips));
  renderTrips();
  showToast('Trip saved successfully 🎉');
});

function renderTrips(){
  let box = document.getElementById('savedTrips');
  box.innerHTML = '';
  if(trips.length === 0){
    box.innerHTML = '<div class="col-12"><div class="proCard text-center">No trips saved yet. Search and save your first trip.</div></div>';
  }
  trips.forEach(trip => {
    box.innerHTML += `
      <div class="col-md-6 col-lg-4">
        <div class="proCard tripCard">
          <img src="${trip.flag}" alt="flag">
          <h4>${trip.name}</h4>
          <p>Capital: ${trip.capital}</p>
          <p>Region: ${trip.region}</p>
          <p>Currency: ${trip.currency}</p>
          <p>Saved: ${trip.savedDate || 'Today'}</p>
          <div class="cardBtns">
            <button class="edit" onclick="editTrip(${trip.id})">Edit</button>
            <button class="delete" onclick="deleteTrip(${trip.id})">Delete</button>
          </div>
        </div>
      </div>`;
  });
  document.getElementById('tripCount').innerText = trips.length;
}

function deleteTrip(id){
  trips = trips.filter(trip => trip.id !== id);
  localStorage.setItem('travelverseTrips', JSON.stringify(trips));
  renderTrips();
  showToast('Trip deleted');
}

function editTrip(id){
  let newName = prompt('Enter new trip name');
  if(newName){
    trips = trips.map(trip => trip.id === id ? {...trip, name:newName} : trip);
    localStorage.setItem('travelverseTrips', JSON.stringify(trips));
    renderTrips();
    showToast('Trip updated');
  }
}

const themeBtn = document.getElementById('themeBtn');
if(themeBtn){
  themeBtn.addEventListener('click', function(){
    document.body.classList.toggle('light');
    themeBtn.innerText = document.body.classList.contains('light') ? '☀️' : '🌙';
  });
}

window.addEventListener('mousemove', function(e){
  let cur = document.querySelector('.cursor');
  cur.style.left = e.clientX + 'px';
  cur.style.top = e.clientY + 'px';
});

/* ================== STAR FIELD BACKGROUND ================== */
const canvas = document.getElementById('stars');
const ctx = canvas.getContext('2d');
let stars = [];
function resize(){
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  stars = [];
  for(let i=0;i<120;i++){
    stars.push({x:Math.random()*canvas.width, y:Math.random()*canvas.height, r:Math.random()*2, s:Math.random()*1.3});
  }
}
function animateStars(){
  ctx.clearRect(0,0,canvas.width,canvas.height);
  stars.forEach(star => {
    ctx.beginPath();
    ctx.arc(star.x, star.y, star.r, 0, Math.PI*2);
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    ctx.fill();
    star.y += star.s;
    if(star.y > canvas.height) star.y = 0;
  });
  requestAnimationFrame(animateStars);
}
window.addEventListener('resize', resize);
resize();
animateStars();

/* ================== 3D WIREFRAME GLOBE (plain <canvas> 2D + hand-written 3D math — no Three.js/WebGL) ==================
   Every point is plotted in 3D (x,y,z), rotated with basic rotation-matrix
   math, then projected onto the 2D canvas each frame. This reproduces the
   old Three.js wireframe-globe look (rotating mesh, glowing city dots,
   curved travel-route arcs) using only the native Canvas 2D API. */
(function initGlobe(){
  const canvasEl = document.getElementById('globeCanvas');
  if(!canvasEl) return;
  const ctx = canvasEl.getContext('2d');
  const wrap = canvasEl.parentElement;

  const RADIUS = 100;

  function rotateX(p, a){
    const s = Math.sin(a), c = Math.cos(a);
    return { x: p.x, y: p.y * c - p.z * s, z: p.y * s + p.z * c };
  }
  function rotateY(p, a){
    const s = Math.sin(a), c = Math.cos(a);
    return { x: p.x * c + p.z * s, y: p.y, z: -p.x * s + p.z * c };
  }
  function latLonToVec3(lat, lon, r){
    const phi = (90 - lat) * (Math.PI / 180);
    const theta = lon * (Math.PI / 180);
    return {
      x: r * Math.sin(phi) * Math.cos(theta),
      y: r * Math.cos(phi),
      z: r * Math.sin(phi) * Math.sin(theta)
    };
  }

  /* wireframe mesh: longitude + latitude circles */
  const meshLines = [];
  const LON_COUNT = 12, LAT_COUNT = 6, SEG = 28;
  for(let i = 0; i < LON_COUNT; i++){
    const lon = (360 / LON_COUNT) * i;
    const line = [];
    for(let s = 0; s <= SEG; s++){
      const lat = -90 + (180 / SEG) * s;
      line.push(latLonToVec3(lat, lon, RADIUS));
    }
    meshLines.push(line);
  }
  for(let i = 1; i < LAT_COUNT; i++){
    const lat = -90 + (180 / LAT_COUNT) * i;
    const line = [];
    for(let s = 0; s <= SEG; s++){
      const lon = (360 / SEG) * s;
      line.push(latLonToVec3(lat, lon, RADIUS));
    }
    meshLines.push(line);
  }

  /* glowing city dots */
  const cities = [
    { name: 'New York', lat: 40.7128, lon: -74.0060 },
    { name: 'London', lat: 51.5074, lon: -0.1278 },
    { name: 'Paris', lat: 48.8566, lon: 2.3522 },
    { name: 'Dubai', lat: 25.2048, lon: 55.2708 },
    { name: 'Chennai', lat: 13.0827, lon: 80.2707 },
    { name: 'Tokyo', lat: 35.6762, lon: 139.6503 },
    { name: 'Sydney', lat: -33.8688, lon: 151.2093 },
    { name: 'Cape Town', lat: -33.9249, lon: 18.4241 },
    { name: 'Rio de Janeiro', lat: -22.9068, lon: -43.1729 },
    { name: 'Bali', lat: -8.3405, lon: 115.0920 }
  ];
  const cityPoints = cities.map(c => latLonToVec3(c.lat, c.lon, RADIUS));

  /* curved travel-route arcs between a few city pairs */
  const routePairs = [[0,2],[2,5],[5,6],[6,8],[8,4],[4,3],[3,7],[1,0],[9,5]];
  const arcLines = routePairs.map(([a, b]) => {
    const start = cityPoints[a], end = cityPoints[b];
    const midRaw = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2, z: (start.z + end.z) / 2 };
    const midLen = Math.hypot(midRaw.x, midRaw.y, midRaw.z) || 1;
    const liftScale = (RADIUS + 34) / midLen;
    const mid = { x: midRaw.x * liftScale, y: midRaw.y * liftScale, z: midRaw.z * liftScale };
    const points = [];
    const STEPS = 26;
    for(let t = 0; t <= STEPS; t++){
      const k = t / STEPS;
      const inv = 1 - k;
      points.push({
        x: inv * inv * start.x + 2 * inv * k * mid.x + k * k * end.x,
        y: inv * inv * start.y + 2 * inv * k * mid.y + k * k * end.y,
        z: inv * inv * start.z + 2 * inv * k * mid.z + k * k * end.z
      });
    }
    return points;
  });

  /* rotation state */
  let rotY = 0.6, rotX = -0.36;
  let isDragging = false, prevX = 0, prevY = 0;
  let autoRotate = true, velY = 0.0032;

  function pointerDown(x, y){ isDragging = true; autoRotate = false; prevX = x; prevY = y; }
  function pointerMove(x, y){
    if(!isDragging) return;
    const dx = x - prevX, dy = y - prevY;
    rotY += dx * 0.006;
    rotX = Math.max(-1.3, Math.min(1.3, rotX + dy * 0.006));
    velY = dx * 0.0007;
    prevX = x; prevY = y;
  }
  function pointerUp(){ isDragging = false; setTimeout(() => autoRotate = true, 1400); }

  canvasEl.addEventListener('mousedown', e => pointerDown(e.clientX, e.clientY));
  window.addEventListener('mousemove', e => pointerMove(e.clientX, e.clientY));
  window.addEventListener('mouseup', pointerUp);
  canvasEl.addEventListener('touchstart', e => { const t = e.touches[0]; pointerDown(t.clientX, t.clientY); }, { passive: true });
  canvasEl.addEventListener('touchmove', e => { const t = e.touches[0]; pointerMove(t.clientX, t.clientY); }, { passive: true });
  canvasEl.addEventListener('touchend', pointerUp);

  let W = 0, H = 0, cx = 0, cy = 0, dpr = 1;
  function resize(){
    W = wrap.clientWidth; H = wrap.clientHeight;
    if(W === 0 || H === 0) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvasEl.width = W * dpr;
    canvasEl.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cx = W / 2; cy = H / 2;
  }
  window.addEventListener('resize', resize);

  function project(p){
    const scale = Math.min(W, H) / 300;
    const perspective = 460;
    const f = perspective / (perspective + p.z);
    return { x: cx + p.x * f * scale, y: cy - p.y * f * scale, z: p.z, f };
  }

  function drawGlobe(){
    ctx.clearRect(0, 0, W, H);

    // transform helper: rotate a raw 3D point by current view angles
    const view = p => rotateX(rotateY(p, rotY), rotX);

    // sphere shading (soft glow disc behind the wireframe)
    const scale = Math.min(W, H) / 300;
    const rPx = RADIUS * scale * (460 / (460));
    const grad = ctx.createRadialGradient(cx - rPx * 0.28, cy - rPx * 0.32, rPx * 0.1, cx, cy, rPx * 1.05);
    grad.addColorStop(0, 'rgba(124,92,255,0.30)');
    grad.addColorStop(0.6, 'rgba(0,229,255,0.14)');
    grad.addColorStop(1, 'rgba(5,8,22,0)');
    ctx.beginPath();
    ctx.arc(cx, cy, rPx * 1.02, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();

    // wireframe mesh
    meshLines.forEach(line => {
      ctx.beginPath();
      let started = false;
      line.forEach(raw => {
        const v = view(raw);
        const proj = project(v);
        const depthAlpha = 0.12 + 0.35 * ((v.z + RADIUS) / (2 * RADIUS));
        ctx.strokeStyle = `rgba(124,92,255,${depthAlpha.toFixed(3)})`;
        if(!started){ ctx.moveTo(proj.x, proj.y); started = true; }
        else ctx.lineTo(proj.x, proj.y);
      });
      ctx.lineWidth = 1;
      ctx.stroke();
    });

    // route arcs
    arcLines.forEach(line => {
      ctx.beginPath();
      let started = false;
      let avgZ = 0;
      line.forEach(raw => {
        const v = view(raw);
        avgZ += v.z;
        const proj = project(v);
        if(!started){ ctx.moveTo(proj.x, proj.y); started = true; }
        else ctx.lineTo(proj.x, proj.y);
      });
      avgZ /= line.length;
      const alpha = 0.15 + 0.55 * ((avgZ + RADIUS) / (2 * RADIUS));
      ctx.strokeStyle = `rgba(0,229,255,${alpha.toFixed(3)})`;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    });

    // city dots (drawn back-to-front)
    const dots = cityPoints.map(raw => {
      const v = view(raw);
      return { proj: project(v), z: v.z };
    }).sort((a, b) => a.z - b.z);

    dots.forEach(d => {
      const alpha = 0.35 + 0.65 * ((d.z + RADIUS) / (2 * RADIUS));
      const size = 2 + 2 * ((d.z + RADIUS) / (2 * RADIUS));
      ctx.beginPath();
      ctx.arc(d.proj.x, d.proj.y, size, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255,180,67,${alpha.toFixed(3)})`;
      ctx.shadowColor = 'rgba(255,180,67,0.9)';
      ctx.shadowBlur = 8;
      ctx.fill();
      ctx.shadowBlur = 0;
    });
  }

  function animate(){
    requestAnimationFrame(animate);
    if(autoRotate) rotY += velY;
    else rotY += velY;
    velY *= 0.985;
    if(Math.abs(velY) < 0.0028 && autoRotate) velY = 0.0028;
    drawGlobe();
  }
  resize();
  animate();
})();

/* ================== 3D TILT EFFECT ON DESTINATION CARDS ================== */
function apply3DTilt(selector){
  document.querySelectorAll(selector).forEach(card => {
    card.addEventListener('mousemove', function(e){
      const rect = card.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const rotY = ((x / rect.width) - 0.5) * 14;
      const rotX = ((y / rect.height) - 0.5) * -14;
      card.style.transform = `perspective(700px) rotateX(${rotX}deg) rotateY(${rotY}deg) translateY(-6px)`;
    });
    card.addEventListener('mouseleave', function(){
      card.style.transform = 'perspective(700px) rotateX(0) rotateY(0) translateY(0)';
    });
  });
}

/* ================== FAMOUS PLACES ==================
   Countries with a curated list below show that list — genuinely iconic,
   widely-known places (e.g. Taj Mahal, Kashmir, Thanjavur for India), not
   just whatever happens to sit within 10km of a coordinate. Each place's
   image/description is still pulled live from Wikipedia (by exact title),
   so it stays accurate and up to date.

   For countries without a curated list yet, this falls back to the old
   approach: Wikipedia's geosearch (capped at 10km) around both the capital
   city (geocoded live via Open-Meteo) and the country's geographic centre,
   merged together — this still helps for large/odd-shaped countries where
   the raw centre point alone often has no landmarks nearby. */
async function geocodeCity(cityName, cca2){
  try{
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cityName)}&count=5&language=en&format=json`;
    const res = await fetch(url);
    if(!res.ok) return null;
    const data = await res.json();
    const results = data.results || [];
    const best = results.find(r => r.country_code === cca2) || results[0];
    return best ? { lat: best.latitude, lon: best.longitude } : null;
  }
  catch(err){ return null; }
}

async function wikiGeosearch(lat, lon, limit){
  try{
    const url = `https://en.wikipedia.org/w/api.php?action=query&format=json&generator=geosearch` +
      `&ggscoord=${lat}%7C${lon}&ggsradius=10000&ggslimit=${limit}` +
      `&prop=pageimages%7Cextracts&exintro=1&explaintext=1&exchars=140` +
      `&piprop=thumbnail&pithumbsize=500&origin=*`;
    const res = await fetch(url);
    const data = await res.json();
    return data.query && data.query.pages ? Object.values(data.query.pages) : [];
  }
  catch(err){ return []; }
}

async function fetchWikiSummary(title){
  try{
    const res = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`);
    if(!res.ok) return null;
    const data = await res.json();
    if(data.type === 'disambiguation') return null;
    return {
      extract: data.extract || '',
      thumbnail: data.thumbnail ? data.thumbnail.source : (data.originalimage ? data.originalimage.source : null),
      link: (data.content_urls && data.content_urls.desktop) ? data.content_urls.desktop.page
        : `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`
    };
  }
  catch(err){ return null; }
}

// Curated, genuinely-famous places per country (Wikipedia page title -> display label).
const famousPlacesData = {
  IN: [{t:'Taj Mahal'},{t:'Amber Fort',l:'Amber Fort, Jaipur'},{t:'Dal Lake',l:'Dal Lake, Kashmir'},{t:'Kerala backwaters'},{t:'Golden Temple',l:'Golden Temple, Amritsar'},{t:'Varanasi'},{t:'Goa'},{t:'Brihadeeswarar Temple',l:'Brihadeeswarar Temple, Thanjavur'}],
  CH: [{t:'Matterhorn'},{t:'Jungfraujoch'},{t:'Lake Geneva'},{t:'Château de Chillon'},{t:'Rhine Falls'},{t:'Lucerne'},{t:'Interlaken'},{t:'Zermatt'}],
  JP: [{t:'Mount Fuji'},{t:'Fushimi Inari-taisha'},{t:'Kinkaku-ji'},{t:'Tokyo Tower'},{t:'Osaka Castle'},{t:'Arashiyama'},{t:'Nara Park'},{t:'Hiroshima Peace Memorial Park'}],
  CA: [{t:'Niagara Falls'},{t:'Banff National Park'},{t:'CN Tower'},{t:'Lake Louise'},{t:'Old Quebec'},{t:'Whistler'},{t:'Stanley Park'},{t:'Bay of Fundy'}],
  FR: [{t:'Eiffel Tower'},{t:'Louvre'},{t:'Palace of Versailles'},{t:'Mont Saint-Michel'},{t:'French Riviera'},{t:'Château de Chambord'},{t:'Notre-Dame de Paris'},{t:'Mont Blanc'}],
  US: [{t:'Statue of Liberty'},{t:'Grand Canyon'},{t:'Golden Gate Bridge'},{t:'Yellowstone National Park'},{t:'Times Square'},{t:'Las Vegas Strip'},{t:'Yosemite National Park'},{t:'Niagara Falls'}],
  GB: [{t:'Big Ben'},{t:'Tower of London'},{t:'Stonehenge'},{t:'Buckingham Palace'},{t:'Edinburgh Castle'},{t:'London Eye'},{t:'Loch Ness'},{t:'Windsor Castle'}],
  IT: [{t:'Colosseum'},{t:'Leaning Tower of Pisa'},{t:'Venice'},{t:'Vatican City'},{t:'Amalfi Coast'},{t:'Florence Cathedral'},{t:'Trevi Fountain'},{t:'Pompeii'}],
  ES: [{t:'Sagrada Família'},{t:'Alhambra'},{t:'Park Güell'},{t:'Plaza Mayor, Madrid'},{t:'Ibiza'},{t:'Seville Cathedral'},{t:'Guggenheim Museum Bilbao'},{t:'Camp Nou'}],
  DE: [{t:'Neuschwanstein Castle'},{t:'Brandenburg Gate'},{t:'Cologne Cathedral'},{t:'Berlin Wall'},{t:'Black Forest'},{t:'Munich Residenz'},{t:'Rhine Gorge',l:'Rhine Valley'},{t:'Oktoberfest'}],
  AU: [{t:'Sydney Opera House'},{t:'Great Barrier Reef'},{t:'Uluru'},{t:'Sydney Harbour Bridge'},{t:'Bondi Beach'},{t:'Great Ocean Road'},{t:'Daintree Rainforest'},{t:'Kakadu National Park'}],
  TH: [{t:'Grand Palace'},{t:'Wat Arun'},{t:'Phuket'},{t:'Ayutthaya Historical Park'},{t:'Phi Phi Islands'},{t:'Chiang Mai'},{t:'Wat Phra Kaew'},{t:'Railay Beach'}],
  AE: [{t:'Burj Khalifa'},{t:'Burj Al Arab'},{t:'Sheikh Zayed Grand Mosque'},{t:'The Dubai Mall',l:'Dubai Mall'},{t:'Palm Jumeirah'},{t:'Dubai Marina'},{t:'Louvre Abu Dhabi'},{t:'Dubai Fountain'}],
  SG: [{t:'Marina Bay Sands'},{t:'Gardens by the Bay'},{t:'Sentosa'},{t:'Singapore Zoo'},{t:'Merlion'},{t:'Chinatown, Singapore'},{t:'Universal Studios Singapore'}],
  ID: [{t:'Borobudur'},{t:'Bali'},{t:'Mount Bromo'},{t:'Komodo National Park'},{t:'Uluwatu Temple'},{t:'Ubud'},{t:'Tanah Lot'},{t:'Gili Islands'}],
  CN: [{t:'Great Wall of China'},{t:'Forbidden City'},{t:'Terracotta Army'},{t:'The Bund'},{t:'Li River'},{t:'Zhangjiajie National Forest Park'},{t:'Potala Palace'},{t:'West Lake'}],
  NP: [{t:'Mount Everest'},{t:'Kathmandu Durbar Square'},{t:'Pashupatinath Temple'},{t:'Pokhara'},{t:'Chitwan National Park'},{t:'Lumbini'},{t:'Annapurna Circuit'},{t:'Boudhanath'}],
  LK: [{t:'Sigiriya'},{t:'Temple of the Tooth'},{t:'Galle Fort'},{t:'Yala National Park'},{t:'Ella, Sri Lanka',l:'Ella'},{t:'Nine Arches Bridge'},{t:"Adam's Peak"},{t:'Mirissa'}],
  MV: [{t:'Malé'},{t:'Maafushi'},{t:'Baa Atoll'},{t:'Hulhumalé'}],
  TR: [{t:'Hagia Sophia'},{t:'Cappadocia'},{t:'Pamukkale'},{t:'Ephesus'},{t:'Blue Mosque'},{t:'Topkapı Palace'},{t:'Bosphorus'},{t:'Antalya'}],
  GR: [{t:'Acropolis of Athens'},{t:'Santorini'},{t:'Parthenon'},{t:'Mykonos'},{t:'Meteora'},{t:'Delphi'},{t:'Knossos'},{t:'Rhodes'}],
  KR: [{t:'Gyeongbokgung'},{t:'N Seoul Tower'},{t:'Jeju Island'},{t:'Bukchon Hanok Village'},{t:'Haeundae Beach'},{t:'Changdeokgung'},{t:'Myeong-dong'},{t:'Seoraksan National Park'}],
  BR: [{t:'Christ the Redeemer'},{t:'Iguazu Falls'},{t:'Copacabana'},{t:'Sugarloaf Mountain'},{t:'Amazon rainforest'},{t:'Ouro Preto'},{t:'Pantanal'},{t:'Salvador, Bahia'}],
  MX: [{t:'Chichen Itza'},{t:'Tulum'},{t:'Teotihuacan'},{t:'Cancún'},{t:'Mexico City'},{t:'Playa del Carmen'},{t:'Copper Canyon'},{t:'Guanajuato'}],
  MY: [{t:'Petronas Towers'},{t:'Batu Caves'},{t:'Langkawi'},{t:'George Town, Penang'},{t:'Cameron Highlands'},{t:'Mount Kinabalu'},{t:'Malacca City'}],
  NZ: [{t:'Milford Sound'},{t:'Rotorua'},{t:'Hobbiton Movie Set'},{t:'Fiordland National Park'},{t:'Queenstown, New Zealand',l:'Queenstown'},{t:'Bay of Islands'},{t:'Franz Josef Glacier'},{t:'Auckland'}],
  VN: [{t:'Ha Long Bay'},{t:'Hoi An'},{t:'Cu Chi Tunnels'},{t:'Sa Pa'},{t:'Ho Chi Minh City'},{t:'Huế'},{t:'Mỹ Sơn',l:'My Son'},{t:'Phong Nha-Kẻ Bàng National Park'}],
  NL: [{t:'Anne Frank House'},{t:'Keukenhof'},{t:'Rijksmuseum'},{t:'Zaanse Schans'},{t:'Van Gogh Museum'},{t:'Kinderdijk'},{t:'Amsterdam'}],
  EG: [{t:'Great Pyramid of Giza'},{t:'Great Sphinx of Giza',l:'Sphinx of Giza'},{t:'Karnak'},{t:'Valley of the Kings'},{t:'Luxor Temple'},{t:'Abu Simbel temples'},{t:'Nile'},{t:'Egyptian Museum'}]
};

async function getFamousPlaces(cca2, countryName, centreLat, centreLon, capitalLat, capitalLon){
  const grid = document.getElementById('destGrid');
  document.getElementById('famousPlacesTitle').innerText = `Must-see spots in ${countryName}`;
  grid.innerHTML = '<div class="col-12"><p class="fcHint text-center">Loading famous places...</p></div>';

  const curated = famousPlacesData[cca2];

  try{
    let cards = [];

    if(curated && curated.length){
      const summaries = await Promise.all(curated.map(p => fetchWikiSummary(p.t)));
      cards = curated.map((p, i) => {
        const s = summaries[i];
        const label = p.l || p.t;
        return {
          title: label,
          extract: (s && s.extract) ? s.extract.slice(0, 110) + (s.extract.length > 110 ? '...' : '') : 'A must-see, iconic spot in ' + countryName + '.',
          img: (s && s.thumbnail) ? s.thumbnail : `https://placehold.co/600x500?text=${encodeURIComponent(label)}`,
          link: (s && s.link) ? s.link : `https://en.wikipedia.org/wiki/${encodeURIComponent(p.t.replace(/ /g, '_'))}`,
          tag: '🏆 Iconic'
        };
      });
    } else {
      const [pagesByCapital, pagesByCentre] = await Promise.all([
        (capitalLat != null && capitalLon != null) ? wikiGeosearch(capitalLat, capitalLon, 9) : Promise.resolve([]),
        wikiGeosearch(centreLat, centreLon, 9)
      ]);
      const merged = {};
      [...pagesByCapital, ...pagesByCentre].forEach(p => { if(p && p.pageid) merged[p.pageid] = p; });
      const pages = Object.values(merged).slice(0, 9);
      cards = pages.map(p => ({
        title: p.title,
        extract: p.extract ? p.extract.slice(0, 110) + (p.extract.length > 110 ? '...' : '') : 'A notable place near this destination.',
        img: p.thumbnail ? p.thumbnail.source : `https://placehold.co/600x500?text=${encodeURIComponent(p.title)}`,
        link: `https://en.wikipedia.org/?curid=${p.pageid}`,
        tag: '📍 Nearby'
      }));
    }

    if(cards.length === 0){
      grid.innerHTML = `<div class="col-12"><p class="fcHint text-center">No famous places found for ${countryName} yet. Try a nearby city instead.</p></div>`;
      return;
    }

    grid.innerHTML = '';
    cards.forEach(c => {
      grid.innerHTML += `
        <div class="col-md-6 col-lg-4 reveal">
          <a class="destCard" href="${c.link}" target="_blank" rel="noopener">
            <span class="destTag">${c.tag}</span>
            <img src="${c.img}" alt="${c.title}, ${countryName}" loading="lazy">
            <div class="destOverlay">
              <h4>${c.title}</h4>
              <p>${c.extract}</p>
            </div>
          </a>
        </div>`;
    });
    apply3DTilt('.destCard');
    initScrollReveal();
  }
  catch(err){
    grid.innerHTML = `<div class="col-12"><p class="fcHint text-center">Famous places are currently unavailable. Please try again.</p></div>`;
  }
}

/* ================== PLUG TYPE & VOLTAGE (static reference dataset) ================== */
const plugVoltageData = {
  IN:{plugs:'C, D, M',voltage:'230V',freq:'50Hz'}, US:{plugs:'A, B',voltage:'120V',freq:'60Hz'},
  CA:{plugs:'A, B',voltage:'120V',freq:'60Hz'}, GB:{plugs:'G',voltage:'230V',freq:'50Hz'},
  FR:{plugs:'C, E',voltage:'230V',freq:'50Hz'}, DE:{plugs:'C, F',voltage:'230V',freq:'50Hz'},
  IT:{plugs:'C, F, L',voltage:'230V',freq:'50Hz'}, ES:{plugs:'C, F',voltage:'230V',freq:'50Hz'},
  CH:{plugs:'C, J',voltage:'230V',freq:'50Hz'}, JP:{plugs:'A, B',voltage:'100V',freq:'50/60Hz'},
  CN:{plugs:'A, C, I',voltage:'220V',freq:'50Hz'}, AU:{plugs:'I',voltage:'230V',freq:'50Hz'},
  NZ:{plugs:'I',voltage:'230V',freq:'50Hz'}, SG:{plugs:'G',voltage:'230V',freq:'50Hz'},
  MY:{plugs:'G',voltage:'240V',freq:'50Hz'}, TH:{plugs:'A, B, C, O',voltage:'220V',freq:'50Hz'},
  ID:{plugs:'C, F',voltage:'230V',freq:'50Hz'}, VN:{plugs:'A, C',voltage:'220V',freq:'50Hz'},
  KR:{plugs:'C, F',voltage:'220V',freq:'60Hz'}, AE:{plugs:'G',voltage:'230V',freq:'50Hz'},
  EG:{plugs:'C, F',voltage:'220V',freq:'50Hz'}, TR:{plugs:'C, F',voltage:'230V',freq:'50Hz'},
  GR:{plugs:'C, F',voltage:'230V',freq:'50Hz'}, NL:{plugs:'C, F',voltage:'230V',freq:'50Hz'},
  BE:{plugs:'C, E',voltage:'230V',freq:'50Hz'}, PT:{plugs:'C, F',voltage:'230V',freq:'50Hz'},
  SE:{plugs:'C, F',voltage:'230V',freq:'50Hz'}, NO:{plugs:'C, F',voltage:'230V',freq:'50Hz'},
  FI:{plugs:'C, F',voltage:'230V',freq:'50Hz'}, DK:{plugs:'C, K',voltage:'230V',freq:'50Hz'},
  RU:{plugs:'C, F',voltage:'220V',freq:'50Hz'}, BR:{plugs:'C, N',voltage:'127/220V',freq:'60Hz'},
  MX:{plugs:'A, B',voltage:'127V',freq:'60Hz'}, AR:{plugs:'C, I',voltage:'220V',freq:'50Hz'},
  ZA:{plugs:'M, N',voltage:'230V',freq:'50Hz'}, NP:{plugs:'C, D, M',voltage:'230V',freq:'50Hz'},
  LK:{plugs:'D, M, G',voltage:'230V',freq:'50Hz'}, MV:{plugs:'G, J, D',voltage:'230V',freq:'50Hz'},
  PH:{plugs:'A, B, C',voltage:'220V',freq:'60Hz'}, IE:{plugs:'G',voltage:'230V',freq:'50Hz'},
  PL:{plugs:'C, E',voltage:'230V',freq:'50Hz'}, AT:{plugs:'C, F',voltage:'230V',freq:'50Hz'}
};

function setPlugVoltage(cca2){
  const el = document.getElementById('plugVoltageText');
  if(!el) return;
  const d = plugVoltageData[cca2];
  if(!d){ el.innerText = 'Plug type varies by region — carry a universal travel adapter to be safe.'; return; }
  el.innerHTML = `🔌 Plug type(s): <strong>${d.plugs}</strong><br>⚡ Voltage: <strong>${d.voltage}</strong> · ${d.freq}<br><span class="tzDiff">Bring a universal adapter if your devices don't match.</span>`;
}

/* ================== BEST TIME TO VISIT (latitude/hemisphere climate heuristic) ================== */
function setBestTimeToVisit(lat){
  const el = document.getElementById('bestTimeText');
  if(typeof lat !== 'number' || Number.isNaN(lat)){ el.innerText = 'Best time to visit varies by region.'; return; }
  const a = Math.abs(lat);
  const north = lat >= 0;
  let text;
  if(a < 12){
    text = "Close to the equator, so it stays warm year-round — the local dry season is usually the best window to travel.";
  } else if(a < 35){
    text = north
      ? 'Subtropical climate — winter into early spring (roughly Nov–Mar) tends to be the most comfortable, avoiding peak summer heat.'
      : 'Subtropical climate — since seasons are reversed here, the coolest, most comfortable months usually fall around May–Sep.';
  } else if(a < 60){
    text = north
      ? 'Temperate climate — spring and autumn (roughly Mar–May and Sep–Nov) usually bring the mildest weather and fewer crowds than summer.'
      : 'Temperate climate — spring and autumn here fall around Sep–Nov and Mar–May, usually the mildest and least crowded.';
  } else {
    text = north
      ? 'High-latitude climate — short, mild summers (roughly Jun–Aug) give the most daylight and easiest travel conditions.'
      : 'High-latitude climate — the mildest window is the Southern summer, roughly Dec–Feb.';
  }
  el.innerHTML = `🗓️ ${text}<br><span class="tzDiff">General climate-based guidance — always double-check local monsoon or festival timing.</span>`;
}

/* ================== FLIGHT SEARCH (live deep link, no API key needed) ==================
   There's no free, key-free "live flight prices" API, so instead of faking
   numbers this gives a genuinely useful real-time action: a prefilled Google
   Flights search straight to the destination's main airport, plus that
   airport's code so travellers know what to search for elsewhere too. */
const majorAirports = {
  IN:{code:'DEL',name:'Indira Gandhi Intl (Delhi)'}, US:{code:'JFK',name:'John F. Kennedy Intl (New York)'},
  GB:{code:'LHR',name:'London Heathrow'}, FR:{code:'CDG',name:'Paris Charles de Gaulle'},
  DE:{code:'FRA',name:'Frankfurt Airport'}, IT:{code:'FCO',name:'Rome Fiumicino'},
  ES:{code:'MAD',name:'Madrid–Barajas'}, CH:{code:'ZRH',name:'Zurich Airport'},
  JP:{code:'HND',name:'Tokyo Haneda'}, CN:{code:'PEK',name:'Beijing Capital'},
  CA:{code:'YYZ',name:'Toronto Pearson'}, AU:{code:'SYD',name:'Sydney Kingsford Smith'},
  NZ:{code:'AKL',name:'Auckland Airport'}, SG:{code:'SIN',name:'Singapore Changi'},
  MY:{code:'KUL',name:'Kuala Lumpur Intl'}, TH:{code:'BKK',name:'Bangkok Suvarnabhumi'},
  ID:{code:'CGK',name:'Jakarta Soekarno-Hatta'}, VN:{code:'SGN',name:'Ho Chi Minh City Intl'},
  KR:{code:'ICN',name:'Seoul Incheon'}, AE:{code:'DXB',name:'Dubai Intl'},
  EG:{code:'CAI',name:'Cairo Intl'}, TR:{code:'IST',name:'Istanbul Airport'},
  GR:{code:'ATH',name:'Athens Intl'}, NL:{code:'AMS',name:'Amsterdam Schiphol'},
  BR:{code:'GRU',name:'São Paulo–Guarulhos'}, MX:{code:'MEX',name:'Mexico City Intl'},
  NP:{code:'KTM',name:'Kathmandu Tribhuvan'}, LK:{code:'CMB',name:'Colombo Bandaranaike'},
  MV:{code:'MLE',name:'Malé Velana Intl'}, ZA:{code:'JNB',name:'Johannesburg O.R. Tambo'},
  RU:{code:'SVO',name:'Moscow Sheremetyevo'}, PT:{code:'LIS',name:'Lisbon Airport'},
  IE:{code:'DUB',name:'Dublin Airport'}, SE:{code:'ARN',name:'Stockholm Arlanda'}
};

function setFlightSearch(countryName, capitalName, cca2){
  const el = document.getElementById('flightSearchText');
  const btn = document.getElementById('flightSearchBtn');
  if(!el || !btn) return;
  const airport = majorAirports[cca2];
  const dest = airport ? `${airport.code} ${countryName}` : (capitalName && capitalName !== 'No capital found' ? capitalName : countryName);
  if(airport){
    el.innerHTML = `🛫 Main international airport: <strong>${airport.code}</strong> — ${airport.name}`;
  } else {
    el.innerHTML = `🛫 Search flights straight to ${countryName}.`;
  }
  btn.href = `https://www.google.com/travel/flights?q=${encodeURIComponent('Flights to ' + dest)}`;
}

/* ================== CURRENCY CONVERTER ================== */
const currencyList = ['USD','EUR','GBP','INR','JPY','AUD','CAD','CHF','CNY','AED','SGD','THB','ZAR','NZD','MYR'];
const curFrom = document.getElementById('curFrom');
const curTo = document.getElementById('curTo');

function populateCurrencySelects(){
  currencyList.forEach(code => {
    curFrom.innerHTML += `<option value="${code}">${code}</option>`;
    curTo.innerHTML += `<option value="${code}">${code}</option>`;
  });
  curFrom.value = 'USD';
  curTo.value = 'INR';
}

async function convertCurrency(){
  const amount = Number(document.getElementById('curAmount').value) || 0;
  const from = curFrom.value, to = curTo.value;
  const resultEl = document.getElementById('curResult');
  const rateEl = document.getElementById('curRateText');
  resultEl.innerText = 'Converting...';
  try{
    const res = await fetch(`https://api.frankfurter.dev/v1/latest?base=${from}&symbols=${to}`);
    const data = await res.json();
    const rate = data.rates[to];
    const total = (rate * amount).toLocaleString(undefined, { maximumFractionDigits: 2 });
    resultEl.innerText = `${total} ${to}`;
    rateEl.innerText = `1 ${from} = ${rate} ${to} · rates update daily`;
  }
  catch(err){
    resultEl.innerText = 'Rate unavailable';
    rateEl.innerText = 'Please check your connection and try again';
  }
}

document.getElementById('curConvertBtn').addEventListener('click', convertCurrency);
document.getElementById('swapCurBtn').addEventListener('click', function(){
  const temp = curFrom.value;
  curFrom.value = curTo.value;
  curTo.value = temp;
  convertCurrency();
});
document.getElementById('addToConverterBtn').addEventListener('click', function(){
  if(!currentTrip || currentTrip.currency === 'N/A'){ showToast('Search a destination first'); return; }
  if([...curTo.options].some(o => o.value === currentTrip.currency)) curTo.value = currentTrip.currency;
  document.getElementById('currency').scrollIntoView({ behavior: 'smooth' });
  convertCurrency();
});

/* ================== TRAVEL ESSENTIALS CHECKLIST ================== */
const checklistDefaults = [
  'Valid passport (6+ months)', 'Visa / entry requirements checked', 'Travel insurance purchased',
  'Flight & hotel confirmations saved offline', 'Local currency or forex card', 'International roaming / eSIM',
  'Power adapter for destination', 'Copies of documents (cloud + printed)', 'Emergency contacts noted',
  'Vaccinations / health checks done'
];

function loadChecklistState(){
  return JSON.parse(localStorage.getItem('travelverseChecklist')) || {};
}
function saveChecklistState(state){
  localStorage.setItem('travelverseChecklist', JSON.stringify(state));
}

function renderChecklist(){
  const state = loadChecklistState();
  const box = document.getElementById('checklistItems');
  box.innerHTML = '';
  checklistDefaults.forEach((item, i) => {
    const checked = !!state[i];
    box.innerHTML += `
      <label class="checkItem ${checked ? 'checked' : ''}" data-index="${i}">
        <input type="checkbox" ${checked ? 'checked' : ''}>
        <span class="itemLabel">${item}</span>
      </label>`;
  });
  updateChecklistProgress(state);

  box.querySelectorAll('.checkItem').forEach(el => {
    el.addEventListener('click', function(e){
      e.preventDefault();
      const i = this.dataset.index;
      const s = loadChecklistState();
      s[i] = !s[i];
      saveChecklistState(s);
      renderChecklist();
    });
  });
}

function updateChecklistProgress(state){
  const total = checklistDefaults.length;
  const done = Object.values(state).filter(Boolean).length;
  document.getElementById('checklistProgressText').innerText = `${done} / ${total} completed`;
  document.getElementById('checklistProgressBar').style.width = (done / total * 100) + '%';
}

document.getElementById('resetChecklistBtn').addEventListener('click', function(){
  localStorage.removeItem('travelverseChecklist');
  renderChecklist();
  showToast('Checklist reset');
});

/* Fake traveller reviews, generic FAQ and non-functional newsletter form were removed —
   they were static filler, not real or live features. */

/* ================== INIT ON LOAD ================== */
document.getElementById('yearNow').innerText = new Date().getFullYear();
createRecommendations();
renderTrips();
populateCurrencySelects();
renderChecklist();
