
const GEO_URL = "https://geocoding-api.open-meteo.com/v1/search";
const WEATHER_URL = "https://api.open-meteo.com/v1/forecast";
const WIKI_URL = "https://ru.wikipedia.org/api/rest_v1/page/summary/";
const DEFAULT_CITY = "Бишкек";
const CITY_KEY = "wd-last-city";
const CITY_TTL = 60 * 60 * 1000; // 1 час

function saveCity(name) {
  try { localStorage.setItem(CITY_KEY, JSON.stringify({ name, time: Date.now() })); } catch (e) {}
}
function loadSavedCity() {
  try {
    const data = JSON.parse(localStorage.getItem(CITY_KEY));
    if (data && data.name && Date.now() - data.time < CITY_TTL) return data.name;
    localStorage.removeItem(CITY_KEY);
  } catch (e) {}
  return null;
}

const $ = (id) => document.getElementById(id);
const els = {
  themeToggle: $("themeToggle"), themeLabel: $("themeLabel"),
  searchForm: $("searchForm"), cityInput: $("cityInput"),
  toast: $("toast"),
  cityName: $("cityName"), time: $("time"), date: $("date"),
  temp: $("temp"), feels: $("feels"), nowIcon: $("nowIcon"), condition: $("condition"),
  forecast: $("forecast"),
  photoCard: $("photoCard"), cityPhoto: $("cityPhoto"), photoCaption: $("photoCaption"),
  adviceHead: $("adviceHead"), clothesText: $("clothesText"), umbrellaText: $("umbrellaText"),
  clothesIcon: $("clothesIcon"), umbrellaIcon: $("umbrellaIcon"),
  compareForm: $("compareForm"), cmpA: $("cmpA"), cmpB: $("cmpB"), compareResult: $("compareResult"),
};

let currentTimeZone = "Asia/Bishkek";
let loadToken = 0;

/* ---------- Утилиты ---------- */
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const deg = (n) => `${Math.round(n)}°C`;

function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.hidden = false;
  clearTimeout(showToast.t);
  showToast.t = setTimeout(() => (els.toast.hidden = true), 6000);
}

async function getJSON(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error("Ошибка сети: " + res.status);
  return res.json();
}

/* ---------- Тема ---------- */
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  els.themeLabel.textContent = theme === "dark" ? "Dark Mode" : "Light Mode";
  try { localStorage.setItem("wd-theme", theme); } catch (e) {}
}
els.themeToggle.addEventListener("click", () => {
  applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
});
(function initTheme() {
  let saved = null;
  try { saved = localStorage.getItem("wd-theme"); } catch (e) {}
  applyTheme(saved || "dark");
})();

/* ---------- Коды погоды (WMO) ---------- */
function weatherInfo(code, isDay = 1) {
  if (code === 0) return { text: "Ясно", kind: isDay ? "sun" : "moon" };
  if (code === 1) return { text: "Преимущественно ясно", kind: isDay ? "sun" : "moon" };
  if (code === 2) return { text: "Переменная облачность", kind: "partly" };
  if (code === 3) return { text: "Пасмурно", kind: "cloud" };
  if (code === 45 || code === 48) return { text: "Туман", kind: "fog" };
  if (code >= 51 && code <= 57) return { text: "Морось", kind: "rain" };
  if (code >= 61 && code <= 67) return { text: "Дождь", kind: "rain" };
  if (code >= 71 && code <= 77) return { text: "Снег", kind: "snow" };
  if (code >= 80 && code <= 82) return { text: "Ливень", kind: "rain" };
  if (code === 85 || code === 86) return { text: "Снегопад", kind: "snow" };
  if (code >= 95) return { text: "Гроза", kind: "storm" };
  return { text: "—", kind: "cloud" };
}
const isRainCode = (c) => (c >= 51 && c <= 67) || (c >= 80 && c <= 82) || c >= 95;
const isSnowCode = (c) => (c >= 71 && c <= 77) || c === 85 || c === 86;

/* ---------- SVG-иконки ---------- */
const CLOUD = (fill = "#e9f2fc", x = 0, y = 0, s = 1) =>
  `<g transform="translate(${x} ${y}) scale(${s})"><path d="M18 50a10 10 0 0 1 1-19.9A14 14 0 0 1 46 27a11.5 11.5 0 0 1 2 23z" fill="${fill}" stroke="#b9cfe6" stroke-width="1.2"/></g>`;

function sunSVG(cx = 32, cy = 32, r = 11, rayIn = 17, rayOut = 25) {
  let rays = "";
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const x1 = cx + Math.cos(a) * rayIn, y1 = cy + Math.sin(a) * rayIn;
    const x2 = cx + Math.cos(a) * rayOut, y2 = cy + Math.sin(a) * rayOut;
    rays += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`;
  }
  return `<g stroke="#FFD60A" stroke-width="3.6" stroke-linecap="round">${rays}</g>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="#FFB340"/>
    <path d="M${cx + 4} ${cy - r + 1.5}a${r} ${r} 0 0 1 0 ${2 * r - 3}a${r - 2} ${r} 0 0 0 0 -${2 * r - 3}z" fill="#FFA50F"/>`;
}

function iconSVG(kind) {
  let inner = "";
  switch (kind) {
    case "sun": inner = sunSVG(); break;
    case "moon":
      inner = `<path d="M40 12a20 20 0 1 0 12 36A22 22 0 0 1 40 12z" fill="#FFE08A"/><circle cx="48" cy="18" r="1.8" fill="#FFE08A"/><circle cx="54" cy="28" r="1.3" fill="#FFE08A"/>`;
      break;
    case "partly": inner = sunSVG(42, 22, 8, 12.5, 18.5) + CLOUD("#eaf3fd", 0, 2); break;
    case "cloud": inner = CLOUD("#dfeaf6", 0, 0) + CLOUD("#f1f7fd", -2, 6, 0.95); break;
    case "fog":
      inner = CLOUD("#e3ecf6", 0, -6) +
        `<g stroke="#9db4cc" stroke-width="3.5" stroke-linecap="round"><line x1="14" y1="46" x2="50" y2="46"/><line x1="20" y1="54" x2="56" y2="54"/></g>`;
      break;
    case "rain":
      inner = CLOUD("#dfe6ef", 0, -8) +
        `<g stroke="#4a90e2" stroke-width="3.5" stroke-linecap="round"><line x1="22" y1="46" x2="18" y2="55"/><line x1="33" y1="46" x2="29" y2="55"/><line x1="44" y1="46" x2="40" y2="55"/></g>`;
      break;
    case "snow":
      inner = CLOUD("#e6edf5", 0, -8) +
        `<g fill="#8fb8e8"><circle cx="21" cy="48" r="2.8"/><circle cx="32" cy="54" r="2.8"/><circle cx="43" cy="48" r="2.8"/></g>`;
      break;
    case "storm":
      inner = CLOUD("#c7cfdb", 0, -8) +
        `<path d="M34 38l-9 12h7l-3 10 12-15h-8l4-7z" fill="#FFC928" stroke="#e0a800" stroke-width="1"/>`;
      break;
  }
  return `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${inner}</svg>`;
}

/* ---------- Запросы к API ---------- */
async function geocode(query) {
  const url = `${GEO_URL}?name=${encodeURIComponent(query)}&count=1&language=ru&format=json`;
  const data = await getJSON(url);
  if (!data.results || !data.results.length) throw new Error(`Город «${query}» не найден`);
  const r = data.results[0];
  return { name: r.name, country: r.country || "", lat: r.latitude, lon: r.longitude, tz: r.timezone };
}

async function fetchWeather(lat, lon) {
  const url = `${WEATHER_URL}?latitude=${lat}&longitude=${lon}` +
    `&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,precipitation,is_day` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max` +
    `&wind_speed_unit=ms&timezone=auto&forecast_days=6`;
  return getJSON(url);
}

/** Город + погода одним объектом (используется и для главной карточки, и для сравнения) */
async function loadCity(query) {
  const place = await geocode(query);
  const w = await fetchWeather(place.lat, place.lon);
  return { place, w };
}

/* ---------- Время ---------- */
function updateClock() {
  const now = new Date();
  try {
    els.time.textContent = new Intl.DateTimeFormat("ru-RU", {
      hour: "2-digit", minute: "2-digit", hour12: false, timeZone: currentTimeZone,
    }).format(now);
    els.date.textContent = cap(new Intl.DateTimeFormat("ru-RU", {
      weekday: "long", day: "numeric", month: "long", timeZone: currentTimeZone,
    }).format(now));
  } catch (e) {}
}
setInterval(updateClock, 1000);

/* ---------- Отрисовка главной погоды ---------- */
function renderCurrent(place, w) {
  const c = w.current;
  const info = weatherInfo(c.weather_code, c.is_day);
  currentTimeZone = w.timezone || place.tz || "UTC";
  els.cityName.textContent = place.name;
  els.temp.textContent = deg(c.temperature_2m);
  els.feels.textContent = deg(c.apparent_temperature);
  els.nowIcon.innerHTML = iconSVG(info.kind);
  els.condition.textContent = info.text;
  updateClock();
  document.title = `${place.name}, ${deg(c.temperature_2m)} — Weather Dashboard`;
}

function renderForecast(w) {
  const d = w.daily;
  let html = "";
  for (let i = 1; i <= 5 && i < d.time.length; i++) {
    const info = weatherInfo(d.weather_code[i], 1);
    const date = new Date(d.time[i] + "T12:00:00");
    const label = cap(new Intl.DateTimeFormat("ru-RU", { weekday: "long", day: "numeric", month: "short" }).format(date));
    const avg = (d.temperature_2m_max[i] + d.temperature_2m_min[i]) / 2;
    html += `<li><span class="f-icon" title="${esc(info.text)}">${iconSVG(info.kind)}</span>
      <span class="f-temp">${deg(avg)}</span><span class="f-date">${esc(label)}</span></li>`;
  }
  els.forecast.innerHTML = html;
}

/* ---------- Функция 2: что надеть + зонт ---------- */
const CLOTHES = [
  { max: -15, word: "очень морозно", action: "оденьтесь как можно теплее", detail: "Тёплый пуховик, шапка, шарф, перчатки и термобельё. Долго на улице лучше не задерживаться." },
  { max: -5,  word: "морозно",       action: "оденьтесь потеплее",         detail: "Зимняя куртка, шапка, шарф и перчатки. Обувь — тёплая, на устойчивой подошве." },
  { max: 5,   word: "холодно",       action: "оденьтесь потеплее",         detail: "Тёплая куртка или пальто, свитер, закрытая обувь. Шарф не помешает." },
  { max: 12,  word: "прохладно",     action: "накиньте куртку",            detail: "Куртка или плотная кофта, длинные брюки и закрытая обувь." },
  { max: 18,  word: "свежо",         action: "возьмите лёгкую куртку",     detail: "Худи, джемпер или лёгкая куртка. К вечеру может стать прохладнее." },
  { max: 25,  word: "тепло",         action: "одевайтесь свободно",        detail: "Футболка или рубашка, лёгкие брюки или джинсы. Для вечера пригодится тонкая кофта." },
  { max: 31,  word: "жарко",         action: "оденьтесь полегче",          detail: "Лёгкая светлая одежда из натуральных тканей, головной убор и очки. Пейте больше воды." },
  { max: 99,  word: "очень жарко",   action: "оденьтесь как можно легче",  detail: "Самая лёгкая и свободная одежда, головной убор, солнцезащитный крем. Избегайте солнца днём и пейте воду." },
];

function buildAdvice(w) {
  const c = w.current;
  const d = w.daily;
  const feels = c.apparent_temperature;
  const todayCode = d.weather_code[0];
  const pop = d.precipitation_probability_max ? d.precipitation_probability_max[0] ?? 0 : 0;
  const wind = c.wind_speed_10m;

  const tier = CLOTHES.find((t) => feels <= t.max);
  const snowing = isSnowCode(c.weather_code) || isSnowCode(todayCode);
  const raining = !snowing && (isRainCode(c.weather_code) || isRainCode(todayCode) || pop >= 60);
  const maybeRain = !raining && !snowing && pop >= 30;

  // Зонт
  let umbrella, umbIcon;
  if (raining) { umbrella = "Возьмите зонт — сегодня ожидается дождь."; umbIcon = "☂️"; }
  else if (snowing) { umbrella = "Ожидается снег: пригодятся шапка и непромокаемая обувь, зонт — по желанию."; umbIcon = "❄️"; }
  else if (maybeRain) { umbrella = `Возможен дождь (шанс ${Math.round(pop)}%) — зонт лучше положить в сумку.`; umbIcon = "🌦️"; }
  else { umbrella = "Зонт не нужен — осадков не ожидается."; umbIcon = "😎"; }

  // Заголовок
  const wx = raining ? " и дождливо" : snowing ? " и снежно" : "";
  const umb = raining ? " и возьмите зонт" : maybeRain ? " и на всякий случай возьмите зонт" : "";
  const head = `Сегодня ${tier.word}${wx} — ${tier.action}${umb}.`;

  // Ветер
  let detail = tier.detail;
  if (wind >= 10) detail += " Сильный ветер — лучше надеть ветрозащитную куртку.";
  else if (wind >= 7 && feels < 18) detail += " Ветрено — застегните куртку.";

  const clothesIcon = feels <= 5 ? "🧥" : feels <= 18 ? "🧶" : feels <= 25 ? "👕" : "🩳";
  return { head: head.charAt(0).toUpperCase() + head.slice(1), detail, umbrella, clothesIcon, umbIcon };
}

function renderAdvice(w) {
  const a = buildAdvice(w);
  els.adviceHead.textContent = a.head;
  els.clothesText.textContent = a.detail;
  els.umbrellaText.textContent = a.umbrella;
  els.clothesIcon.textContent = a.clothesIcon;
  els.umbrellaIcon.textContent = a.umbIcon;
}

/* ---------- Функция 1: фото города ---------- */
async function wikiImage(title) {
  const res = await fetch(WIKI_URL + encodeURIComponent(title.replace(/ /g, "_")) + "?redirect=true");
  if (!res.ok) return null;
  const data = await res.json();
  if (data.type === "disambiguation") return null;
  const src = (data.thumbnail && data.thumbnail.source) || (data.originalimage && data.originalimage.source);
  if (!src) return null;
  // Просим картинку побольше (Wikimedia поддерживает смену ширины в адресе)
  const big = src.replace(/\/\d+px-/, "/1200px-");
  return { big, small: src };
}

async function renderPhoto(place, token) {
  els.photoCard.classList.remove("no-photo");
  els.cityPhoto.classList.add("loading");
  els.photoCaption.textContent = place.name + (place.country ? ", " + place.country : "");

  let img = null;
  const candidates = [place.name, `${place.name} (город)`];
  for (const title of candidates) {
    try { img = await wikiImage(title); } catch (e) { img = null; }
    if (img) break;
  }
  if (token !== loadToken) return; // пользователь уже выбрал другой город

  if (!img) {
    els.photoCard.classList.add("no-photo");
    return;
  }
  els.cityPhoto.onload = () => els.cityPhoto.classList.remove("loading");
  els.cityPhoto.onerror = () => {
    if (els.cityPhoto.src !== img.small) els.cityPhoto.src = img.small;
    else els.photoCard.classList.add("no-photo");
  };
  els.cityPhoto.alt = "Фото: " + place.name;
  els.cityPhoto.src = img.big;
}

/* ---------- Загрузка города целиком ---------- */
async function showCity(query) {
  const token = ++loadToken;
  els.condition.textContent = "Загрузка...";
  try {
    const { place, w } = await loadCity(query);
    if (token !== loadToken) return;
    renderCurrent(place, w);
    renderForecast(w);
    renderAdvice(w);
    renderPhoto(place, token);
    els.cmpA.value = place.name;
    saveCity(place.name);
  } catch (err) {
    if (token !== loadToken) return;
    els.condition.textContent = "—";
    showToast(err.message || "Не удалось получить погоду");
  }
}

/* ---------- Поиск ---------- */
els.searchForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const q = els.cityInput.value.trim();
  if (q) showCity(q);
});

/* ---------- Функция 3: сравнение двух городов ---------- */
function cmpColumn(place, w, better) {
  const c = w.current;
  const info = weatherInfo(c.weather_code, c.is_day);
  const pop = w.daily.precipitation_probability_max ? w.daily.precipitation_probability_max[0] ?? 0 : 0;
  const cls = (key) => (better[key] === place.key ? "win" : better[key] === "tie" ? "" : "lose");
  return `<div class="cmp-col">
    <h4>${esc(place.name)}</h4>
    <div class="c-icon">${iconSVG(info.kind)}</div>
    <div class="c-temp">${deg(c.temperature_2m)}</div>
    <div class="c-cond">${esc(info.text)}</div>
    <div class="cmp-row"><span>Ощущается</span><b class="${cls("feels")}">${deg(c.apparent_temperature)}</b></div>
    <div class="cmp-row"><span>Ветер</span><b class="${cls("wind")}">${c.wind_speed_10m.toFixed(1)} м/с</b></div>
    <div class="cmp-row"><span>Влажность</span><b>${Math.round(c.relative_humidity_2m)}%</b></div>
    <div class="cmp-row"><span>Шанс осадков</span><b class="${cls("pop")}">${Math.round(pop)}%</b></div>
  </div>`;
}

function pickBetter(a, b, key, getter, higherIsBetter) {
  const va = getter(a), vb = getter(b);
  if (Math.abs(va - vb) < 0.05) return "tie";
  return (va > vb) === higherIsBetter ? a.place.key : b.place.key;
}

els.compareForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const qa = els.cmpA.value.trim();
  const qb = els.cmpB.value.trim();
  const out = els.compareResult;
  const btn = els.compareForm.querySelector("button");

  if (!qa || !qb) { out.innerHTML = `<p class="cmp-error">Введите оба города.</p>`; return; }
  if (/[,;]/.test(qa + qb)) {
    out.innerHTML = `<p class="cmp-error">Можно сравнить только два города. Уберите лишний — по одному городу в каждое поле.</p>`;
    return;
  }
  if (qa.toLowerCase() === qb.toLowerCase()) {
    out.innerHTML = `<p class="cmp-error">Выберите два разных города.</p>`;
    return;
  }

  btn.disabled = true;
  out.innerHTML = `<p class="cmp-loading">Сравниваем...</p>`;
  try {
    const [A, B] = await Promise.all([loadCity(qa), loadCity(qb)]);
    A.place.key = "A"; B.place.key = "B";
    const better = {
      feels: pickBetter(A, B, "feels", (x) => x.w.current.apparent_temperature, true),
      wind: pickBetter(A, B, "wind", (x) => x.w.current.wind_speed_10m, false),
      pop: pickBetter(A, B, "pop", (x) => (x.w.daily.precipitation_probability_max || [0])[0] || 0, false),
    };

    const ta = A.w.current.temperature_2m, tb = B.w.current.temperature_2m;
    const diff = Math.abs(ta - tb);
    let summary;
    if (diff < 0.5) summary = `В ${esc(A.place.name)} и ${esc(B.place.name)} сейчас примерно одинаковая температура.`;
    else {
      const warm = ta > tb ? A : B, cold = ta > tb ? B : A;
      summary = `${esc(warm.place.name)} теплее, чем ${esc(cold.place.name)}, на ${Math.round(diff)}°C.`;
    }
    const popA = (A.w.daily.precipitation_probability_max || [0])[0] || 0;
    const popB = (B.w.daily.precipitation_probability_max || [0])[0] || 0;
    if (Math.abs(popA - popB) >= 20) {
      const wetter = popA > popB ? A : B;
      summary += ` Осадки вероятнее в ${esc(wetter.place.name)}.`;
    }

    out.innerHTML = `<div class="cmp-grid">${cmpColumn(A.place, A.w, better)}${cmpColumn(B.place, B.w, better)}</div>
      <p class="cmp-summary">${summary}</p>`;
  } catch (err) {
    out.innerHTML = `<p class="cmp-error">${esc(err.message || "Не удалось сравнить города")}</p>`;
  } finally {
    btn.disabled = false;
  }
});

/* ---------- Старт ---------- */
updateClock();
showCity(loadSavedCity() || DEFAULT_CITY);
/* ---------- Источники данных ---------- */
(function addSources() {
  const footer = document.createElement("footer");
  footer.className = "sources";
  footer.innerHTML =
    `Погода и поиск городов: <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo.com</a> · ` +
    `Фото и описания городов: <a href="https://ru.wikipedia.org/" target="_blank" rel="noopener">Википедия</a>`;
  document.body.appendChild(footer);
})();