/* global echarts */

function formatNumber(value, fractionDigits = 1) {
  if (value === null || value === undefined || isNaN(value)) return '-';
  if (value >= 1_000_000) return (value / 1_000_000).toFixed(fractionDigits) + 'M';
  if (value >= 1_000) return (value / 1_000).toFixed(fractionDigits) + 'K';
  return value.toFixed(fractionDigits);
}

async function loadData() {
  const res = await fetch('/api/akamai');
  if (!res.ok) throw new Error('Failed to load data');
  return res.json();
}

function setKPIs(data) {
  document.getElementById('kpi-today').textContent = formatNumber(data.totals.today, 1);
  document.getElementById('kpi-yesterday').textContent = formatNumber(data.totals.yesterday, 1);
  document.getElementById('kpi-mtd').textContent = formatNumber(data.totals.monthToDate, 1);
  const top = data.totals.topBuckets?.[0];
  if (top) {
    document.getElementById('kpi-top-bucket').textContent = top.name;
    document.getElementById('kpi-top-bucket-sub').textContent = formatNumber(top.total, 1) + ' GB';
  }
}

function initLineChart(days, buckets, selectedNames) {
  const chart = echarts.init(document.getElementById('chart-line'));

  const series = buckets
    .filter(b => selectedNames.size === 0 || selectedNames.has(b.name))
    .map(b => ({
      name: b.name,
      type: 'line',
      smooth: true,
      showSymbol: false,
      data: b.values
    }));

  const option = {
    tooltip: { trigger: 'axis' },
    legend: { type: 'scroll' },
    grid: { left: 40, right: 20, top: 30, bottom: 40 },
    xAxis: { type: 'category', data: days, boundaryGap: false },
    yAxis: { type: 'value', name: 'GB' },
    series
  };

  chart.setOption(option);
  return chart;
}

function initBarChart(days, totalsPerDay) {
  const chart = echarts.init(document.getElementById('chart-bar'));
  const option = {
    tooltip: { trigger: 'axis' },
    grid: { left: 30, right: 10, top: 20, bottom: 30 },
    xAxis: { type: 'category', data: days },
    yAxis: { type: 'value', name: 'GB' },
    series: [
      { type: 'bar', data: totalsPerDay, itemStyle: { color: '#4e79a7' } }
    ]
  };
  chart.setOption(option);
  return chart;
}

function populateBucketSelect(buckets) {
  const select = document.getElementById('bucket-select');
  select.innerHTML = '';
  buckets.forEach(b => {
    const opt = document.createElement('option');
    opt.value = b.name;
    opt.textContent = b.name;
    select.appendChild(opt);
  });
}

function buildTable(days, buckets) {
  const thead = document.getElementById('table-head');
  const tbody = document.getElementById('table-body');

  thead.innerHTML = '';
  tbody.innerHTML = '';

  const headRow = document.createElement('tr');
  const thName = document.createElement('th'); thName.textContent = 'Bucket';
  headRow.appendChild(thName);
  days.forEach(d => {
    const th = document.createElement('th'); th.textContent = d; headRow.appendChild(th);
  });
  const thTotal = document.createElement('th'); thTotal.textContent = 'Total (GB)'; headRow.appendChild(thTotal);
  thead.appendChild(headRow);

  buckets.forEach(b => {
    const tr = document.createElement('tr');
    const tdName = document.createElement('td'); tdName.textContent = b.name; tdName.className = 'fw-semibold';
    tr.appendChild(tdName);
    let rowTotal = 0;
    b.values.forEach(v => {
      const td = document.createElement('td'); td.textContent = formatNumber(v, 1); tr.appendChild(td); rowTotal += (v || 0);
    });
    const tdTotal = document.createElement('td'); tdTotal.textContent = formatNumber(rowTotal, 1);
    tr.appendChild(tdTotal);
    tbody.appendChild(tr);
  });
}

function setupSearchFilter() {
  const input = document.getElementById('table-search');
  input.addEventListener('input', () => {
    const q = input.value.toLowerCase();
    document.querySelectorAll('#table-body tr').forEach(tr => {
      const name = tr.firstChild.textContent.toLowerCase();
      tr.style.display = name.includes(q) ? '' : 'none';
    });
  });
}

async function main() {
  try {
    const data = await loadData();
    setKPIs(data);

    populateBucketSelect(data.buckets);

    const selected = new Set();
    const lineChart = initLineChart(data.days, data.buckets, selected);
    const barChart = initBarChart(data.days, data.totals.perDay);

    buildTable(data.days, data.buckets);
    setupSearchFilter();

    const selectEl = document.getElementById('bucket-select');
    selectEl.addEventListener('change', () => {
      selected.clear();
      Array.from(selectEl.selectedOptions).forEach(opt => selected.add(opt.value));
      const series = data.buckets
        .filter(b => selected.size === 0 || selected.has(b.name))
        .map(b => ({ name: b.name, type: 'line', smooth: true, showSymbol: false, data: b.values }));
      lineChart.setOption({ series });
    });

    document.getElementById('reset-selection').addEventListener('click', () => {
      Array.from(selectEl.options).forEach(o => o.selected = false);
      selected.clear();
      const series = data.buckets.map(b => ({ name: b.name, type: 'line', smooth: true, showSymbol: false, data: b.values }));
      lineChart.setOption({ series });
    });

    window.addEventListener('resize', () => {
      lineChart.resize();
      barChart.resize();
    });
  } catch (e) {
    console.error(e);
    alert('Failed to load dashboard data. Please try again later.');
  }
}

main();