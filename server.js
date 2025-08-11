import express from 'express';
import morgan from 'morgan';
import { load as loadHtml } from 'cheerio';
import NodeCache from 'node-cache';

const app = express();
const PORT = process.env.PORT || 3000;
const REMOTE_URL = 'https://recognizer.multitvsolution.com/akamai_consumption/';

const cache = new NodeCache({ stdTTL: 5 * 60, checkperiod: 120 });

app.use(morgan('dev'));
app.use(express.static('public'));

function parseHtmlToJson(html) {
  const $ = loadHtml(html);

  const monthHeader = $('thead tr.head').first();
  let monthLabel = '';
  let dayLabels = [];

  if (monthHeader.length) {
    // First th is Name, then there is an h4 with month, then many ths with dates
    const ths = monthHeader.find('th');
    const h4 = monthHeader.find('h4').first();
    monthLabel = h4.text().trim();

    ths.each((i, el) => {
      const text = $(el).text().trim();
      if (text && text.toLowerCase() !== 'name') {
        dayLabels.push(text);
      }
    });
  }

  // Rows
  const buckets = [];
  $('tbody tr').each((_, row) => {
    const cells = $(row).find('td');
    if (!cells.length) return;

    const name = $(cells[0]).text().trim();
    const values = [];

    for (let i = 1; i < cells.length; i += 1) {
      const raw = $(cells[i]).text().trim();
      // Expect like "14121 GB" or "14123.2 GB"
      const value = parseFloat(raw.replace(/[^0-9.\-]/g, ''));
      values.push(Number.isFinite(value) ? value : 0);
    }

    if (name) {
      buckets.push({ name, values });
    }
  });

  // Align dayLabels length with values count if needed
  const maxLen = buckets.reduce((m, b) => Math.max(m, b.values.length), 0);
  dayLabels = dayLabels.slice(0, maxLen);
  if (dayLabels.length < maxLen) {
    // Create generic labels if header is shorter
    const pad = Array.from({ length: maxLen - dayLabels.length }, (_, i) => `Day ${i + 1 + dayLabels.length}`);
    dayLabels = [...dayLabels, ...pad];
  }

  // Aggregates
  const perDayTotals = dayLabels.map((_, dayIdx) => buckets.reduce((sum, b) => sum + (b.values[dayIdx] || 0), 0));
  const todayIdx = dayLabels.length - 1;
  const todayTotal = perDayTotals[todayIdx] || 0;
  const yesterdayTotal = perDayTotals[todayIdx - 1] || 0;
  const monthToDateTotal = perDayTotals.reduce((a, b) => a + b, 0);

  const bucketTotals = buckets.map(b => ({ name: b.name, total: b.values.reduce((a, v) => a + (v || 0), 0) }));
  bucketTotals.sort((a, b) => b.total - a.total);

  return {
    meta: {
      source: REMOTE_URL,
      monthLabel,
      generatedAt: new Date().toISOString()
    },
    days: dayLabels,
    buckets,
    totals: {
      perDay: perDayTotals,
      today: todayTotal,
      yesterday: yesterdayTotal,
      monthToDate: monthToDateTotal,
      topBuckets: bucketTotals.slice(0, 5)
    }
  };
}

async function fetchRemoteHtml() {
  const res = await fetch(REMOTE_URL, { headers: { 'User-Agent': 'DashboardBot/1.0' } });
  if (!res.ok) throw new Error(`Upstream error: ${res.status} ${res.statusText}`);
  const html = await res.text();
  return html;
}

app.get('/api/akamai', async (req, res) => {
  try {
    const cacheKey = 'akamai_html';
    let html = cache.get(cacheKey);
    if (!html) {
      html = await fetchRemoteHtml();
      cache.set(cacheKey, html);
    }

    const data = parseHtmlToJson(html);
    res.json(data);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch or parse data' });
  }
});

app.get('/healthz', (req, res) => {
  res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
});