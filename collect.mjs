// Забирає графік погодинних відключень з сайту ДТЕК КРЕМ (Київська область)
// і пише його у out/kyiv-region.json. Сайт закритий антиботом Imperva Incapsula,
// тому сторінку відкриває справжній Chromium, а дані беруться з window.DisconSchedule.
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const URL = 'https://www.dtek-krem.com.ua/ua/shutdowns';
const HEADFUL = process.env.HEADFUL === '1';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

async function once() {
  const browser = await chromium.launch({
    headless: !HEADFUL,
    channel: process.env.CHROME_CHANNEL || undefined,
    args: ['--disable-blink-features=AutomationControlled', '--no-sandbox'],
  });
  try {
    const ctx = await browser.newContext({ userAgent: UA, locale: 'uk-UA', timezoneId: 'Europe/Kyiv', viewport: { width: 1366, height: 800 } });
    await ctx.addInitScript(() => { Object.defineProperty(navigator, 'webdriver', { get: () => undefined }); });
    const page = await ctx.newPage();
    await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
    // перша відповідь буває сторінкою перевірки антибота; дані лежать у тексті сторінки
    // як "DisconSchedule.fact = {...}", тому читаємо HTML, а не window
    for (let k = 0; k < 4; k++) {
      await page.waitForTimeout(4000);
      const html = await page.content();
      // екстрені відключення: ДТЕК прибирає графік і вішає оголошення, що графіки не діють
      if (isEmergency(await page.evaluate(() => document.body ? document.body.innerText : ''))) return { emergency: true };
      const fact = grab(html, 'DisconSchedule.fact');
      if (fact && fact.data) return { fact, names: (grab(html, 'DisconSchedule.preset') || {}).time_type };
      console.log(`  чекаю перевірку, ${(await page.title()) || 'без заголовка'}`);
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
    }
    throw new Error('даних на сторінці немає');
  } finally {
    await browser.close();
  }
}

// оголошення у видимому тексті сторінки: "введені екстрені відключення ... Графіки відключень при цьому не діють"
function isEmergency(text) {
  const t = text.replace(/\s+/g, ' ');
  return /екстрен\S* відключен/i.test(t) && /графіки[^.]{0,60}не діють/i.test(t);
}

// JSON-об'єкт після "name = " у тексті сторінки (рахуємо дужки, враховуючи рядки)
function grab(html, name) {
  const at = html.indexOf(name + ' =');
  if (at < 0) return null;
  const st = html.indexOf('{', at);
  let depth = 0, str = false, esc = false;
  for (let i = st; i < html.length; i++) {
    const c = html[i];
    if (str) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') str = false; continue; }
    if (c === '"') str = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) { try { return JSON.parse(html.slice(st, i + 1)); } catch { return null; } }
  }
  return null;
}

function check(d) {
  const days = Object.keys(d.fact.data || {});
  if (!days.length) throw new Error('у fact.data немає днів');
  for (const k of days) {
    const groups = Object.keys(d.fact.data[k]).filter((g) => /^GPV\d+\.\d+$/.test(g));
    if (groups.length < 6) throw new Error(`день ${k}: лише ${groups.length} черг`);
    for (const g of groups) if (Object.keys(d.fact.data[k][g]).length !== 24) throw new Error(`день ${k}, ${g}: не 24 години`);
  }
  if (!d.fact.update) throw new Error('немає fact.update');
}

let last;
for (let i = 1; i <= 3; i++) {
  try {
    const d = await once();
    if (d.emergency) {
      // днів немає навмисно: старий графік зараз хибний. "emergency" має стояти перед "update", де прошивка зупиняється
      const now = new Date();
      const update = now.toLocaleString('uk-UA', { timeZone: 'Europe/Kyiv', dateStyle: 'short', timeStyle: 'short' });
      mkdirSync('out', { recursive: true });
      writeFileSync('out/kyiv-region.json', JSON.stringify({ fact: { emergency: true, data: {}, update }, checked: now.toISOString(), source: URL }));
      console.log(`ok: екстрені відключення, графіки не діють, спроба ${i}`);
      process.exit(0);
    }
    check(d);
    // "fact" іде першим: прошивка читає файл потоком і зупиняється на "update" всередині fact
    const out = { fact: d.fact, checked: new Date().toISOString(), source: URL, values: d.names };
    mkdirSync('out', { recursive: true });
    writeFileSync('out/kyiv-region.json', JSON.stringify(out));
    console.log(`ok: оновлення ДТЕК ${d.fact.update}, днів ${Object.keys(d.fact.data).length}, спроба ${i}`);
    process.exit(0);
  } catch (e) {
    last = e;
    console.log(`спроба ${i}: ${e.message}`);
    await new Promise((r) => setTimeout(r, 15000 * i));
  }
}
console.error('не вдалося:', last && last.message);
process.exit(1);
