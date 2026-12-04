function renderLaborMarket(root, catalog) {
  const geographyTypes = {'1':'United States','2':'State / DC','3':'Territory','4':'Metro','6':'Nonmetro'};
  const ownership = {'1235':'All ownerships','123':'Federal, state and local government',
    '1':'Federal government','2':'State government','3':'Local government','5':'Private sector',
    '235':'Private, state and local government','35':'Private and local government',
    '57':'Private and local government gambling','58':'Private and government hospitals',
    '59':'Private and Postal Service'};
  const national = '1:99:000000:cross-industry:1235';
  const scopeById = new Map(catalog.scopes.map(scope => [scope.id, scope]));
  const scopes = catalog.scopes.slice().sort((a,b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const controls = el('div', undefined, 'formgrid');
  root.append(controls);
  function select(label, options) {
    const wrap = el('label', undefined, 'field'), input = el('select');
    input.setAttribute('aria-label', label);
    wrap.append(el('span', label), input);
    controls.append(wrap);
    changeOptions(input, options);
    return input;
  }
  function changeOptions(input, options) {
    const current = input.value;
    input.replaceChildren(...options.map(([value, title]) => {
      const option = el('option', title);
      option.value = value;
      return option;
    }));
    if (options.some(([value]) => value === current)) input.value = current;
  }
  const mode = select('Explore', [['scope','Occupations in a market'],['soc','Markets for an occupation']]);
  const viewKind = select('Market type', [['geography','Geography'],['industry','Industry']]);
  const type = select('Geography level', Object.entries(geographyTypes));
  const level = select('Industry level', []);
  const market = select('Market', []);
  const occupation = field(controls, 'Occupation title or SOC');
  const suggestions = el('datalist');
  suggestions.id = 'labor-occupation-suggestions';
  const detailedSoc = Object.entries(catalog.occupations).sort((a,b) => a[1].localeCompare(b[1]));
  const bySuggestion = new Map();
  for (const [code, title] of detailedSoc) {
    const option = el('option');
    option.value = title + ' (' + code + ')';
    bySuggestion.set(option.value.toLowerCase(), code);
    suggestions.append(option);
  }
  occupation.setAttribute('list', suggestions.id);
  root.append(suggestions);
  const term = field(controls, 'Filter results');
  const education = select('Typical entry education', [['','Any education'],
    ...Array.from(new Set(Object.values(catalog.education).map(x => x[0]))).sort().map(x => [x,x]),
    ['unknown','Unmatched education']]);
  const unit = select('Wage basis', [['annual','Annual nominal'],['adjusted','Annual purchasing power'],['hourly','Hourly nominal']]);
  const wageIndices = {mean:0, p10:1, p25:2, median:3, p75:4, p90:5};
  const metric = select('Rank and chart by', [['median','Median wage'],['mean','Mean wage'],
    ['p10','10th percentile wage'],['p25','25th percentile wage'],['p75','75th percentile wage'],
    ['p90','90th percentile wage'],['employment','Employment'],
    ['growth','Projected national growth'],['openings','Projected annual openings']]);
  const group = select('Occupation level', [['detailed','Detailed'],['all','All levels'],['total','All occupations total'],
    ['major','Major'],['minor','Minor'],['broad','Broad']]);
  const minimum = field(controls, 'Minimum median wage');
  minimum.type = 'number';
  minimum.min = '0';
  minimum.step = 'any';
  const note = el('p', '', 'muted');
  note.setAttribute('role', 'status');
  const layout = el('div', undefined, 'market-layout');
  const results = el('div');
  const chart = el('details', undefined, 'market-chart');
  const chartTitle = el('summary', 'Comparison chart');
  const chartBody = el('div');
  chartBody.setAttribute('role', 'region');
  chartBody.setAttribute('aria-label', 'Market comparison chart');
  chart.open = true;
  chart.append(chartTitle, chartBody);
  layout.append(results, chart);
  root.append(note, layout);
  root.append(el('p', 'Purchasing power divides annual pay by the BEA all-items price index (U.S. = 100). ' +
    'Only exact state and metro matches are used. BLS industry levels and ownership groups may overlap. ' +
    'Projected openings and growth are national estimates, and typical entry education is a BLS classification.', 'muted'));

  const selected = new Map(), cache = new Map();
  let sequence = 0, page = 0, rows = [], loaded = false, detailed = false;
  const pageSize = 25;
  const dollars = (value, hourly = false) => new Intl.NumberFormat('en-US', {
    style:'currency', currency:'USD', maximumFractionDigits: hourly ? 2 : 0
  }).format(value);
  const isNum = value => typeof value === 'number' && Number.isFinite(value);
  function wages(row) {
    if (unit.value === 'hourly') return row.slice(10, 16);
    const annual = row.slice(4, 10);
    if (unit.value !== 'adjusted') return annual;
    const rpp = catalog.geography[scopeById.get(row[1]).geo][3];
    return annual.map(value => rpp == null ? null : isNum(value) ? value * 100 / rpp : value === '#' ? 239200 * 100 / rpp + ' floor' : value);
  }
  function wageFloor(value) {
    if (isNum(value)) return value;
    if (value === '#') return unit.value === 'hourly' ? 115 : 239200;
    if (typeof value === 'string' && value.endsWith(' floor')) return Number(value.split(' ')[0]);
    return null;
  }
  function wageLabel(value) {
    const floor = wageFloor(value);
    return floor == null ? '—' : dollars(floor, unit.value === 'hourly') + (isNum(value) ? '' : '+');
  }
  function label(row, showCode = true) {
    if (mode.value === 'scope') return catalog.occupations[row[0]] + (showCode ? ' (' + row[0] + ')' : '');
    const scope = scopeById.get(row[1]);
    return scope.code === '000000' ? catalog.geography[scope.geo][0] :
      scope.name + ' (' + scope.code + ' · ' + scope.level + ' · ' + (ownership[scope.owner] || scope.owner) + ')';
  }
  function sortValue(row) {
    if (metric.value === 'employment') return isNum(row[3]) ? row[3] : null;
    const projection = catalog.education[row[0]];
    if (metric.value === 'growth') return projection?.[1] ?? null;
    if (metric.value === 'openings') return projection?.[2] ?? null;
    const value = wages(row);
    return wageFloor(value[wageIndices[metric.value]]);
  }
  function formatMetric(row) {
    if (Object.hasOwn(wageIndices, metric.value)) return wageLabel(wages(row)[wageIndices[metric.value]]);
    const value = sortValue(row);
    return value == null ? '—' : value.toLocaleString() +
      (metric.value === 'growth' ? '%' : metric.value === 'openings' ? ' thousand' : '');
  }
  function drawComparison(filtered) {
    chartBody.replaceChildren();
    const pinned = selected.size > 0;
    const metricName = metric.selectedOptions[0].textContent;
    const entries = pinned ? Array.from(selected, ([id, entry]) => ({id, ...entry})) :
      filtered.filter(row => sortValue(row) != null).slice(0, 8)
        .map(row => ({row, title: label(row, false)}));
    chartTitle.textContent = pinned ? 'Pinned comparison' : 'Top results';
    const wageMetric = Object.hasOwn(wageIndices, metric.value);
    const context = wageMetric ? ' · ' + unit.selectedOptions[0].textContent : '';
    chartBody.append(el('p', metricName + context, 'muted'));
    if (!entries.length) {
      chartBody.append(el('p', 'No chartable estimates for these filters.', 'muted'));
      return;
    }
    const values = entries.map(({row}) => sortValue(row));
    const low = Math.min(0, ...values.filter(isNum));
    const high = Math.max(0, ...values.filter(isNum));
    const span = high - low || 1;
    const position = value => 100 * (value - low) / span;
    const zero = position(0);
    const list = el('ol');
    entries.forEach(({row, title, id}, index) => {
      const value = values[index];
      const item = el('li');
      const line = el('div', undefined, 'market-chart-line');
      line.append(el('span', title), el('strong', formatMetric(row)));
      item.append(line);
      if (isNum(value)) {
        const track = el('div', undefined, 'market-chart-track');
        track.setAttribute('aria-hidden', 'true');
        const fill = el('span');
        fill.style.left = Math.min(zero, position(value)) + '%';
        fill.style.width = Math.abs(position(value) - zero) + '%';
        if (value < 0) fill.setAttribute('data-negative', '');
        if (low < 0) {
          const axis = el('i');
          axis.style.left = zero + '%';
          track.append(axis);
        }
        track.append(fill);
        item.append(track);
      }
      if (pinned) {
        const remove = el('button', 'Remove');
        remove.setAttribute('aria-label', 'Remove ' + title);
        remove.onclick = () => { selected.delete(id); draw(); };
        item.append(remove);
      }
      list.append(item);
    });
    chartBody.append(list);
    if (!pinned) chartBody.append(el('p', 'Pin up to four rows to compare them.', 'muted'));
    if (wageMetric) chartBody.append(el('p', '+ marks a reported wage floor.', 'muted'));
  }
  function scopeAllowed(scope) {
    return viewKind.value === 'geography' ? scope.code === '000000' && scope.owner === '1235' &&
      catalog.geography[scope.geo][1] === type.value :
      scope.code !== '000000' && (!level.value || scope.level === level.value);
  }
  function draw() {
    results.replaceChildren();
    if (!loaded) {
      drawComparison([]);
      return;
    }
    const cutoff = Number(minimum.value);
    const search = term.value.trim().toLowerCase();
    const filtered = rows.filter(row => {
      const ed = catalog.education[row[0]]?.[0] || 'unknown';
      return (group.value === 'all' || row[2] === group.value) &&
        (mode.value !== 'soc' || scopeAllowed(scopeById.get(row[1]))) &&
        (!education.value || education.value === ed) &&
        (!search || label(row).toLowerCase().includes(search)) &&
        (!cutoff || (wageFloor(wages(row)[3]) ?? -Infinity) >= cutoff);
    }).sort((a,b) => (sortValue(b) ?? -Infinity) - (sortValue(a) ?? -Infinity) || label(a).localeCompare(label(b)));
    drawComparison(filtered);
    const last = Math.max(0, Math.ceil(filtered.length / pageSize) - 1);
    page = Math.min(page, last);
    const toolbar = el('div', undefined, 'market-table-controls');
    toolbar.append(el('p', filtered.length ? (page * pageSize + 1) + '–' +
      Math.min((page + 1) * pageSize, filtered.length) + ' of ' + filtered.length + ' estimates' : 'No estimates match these filters.', 'muted'));
    results.append(toolbar);
    if (!filtered.length) return;
    const toggle = el('button', detailed ? 'Compact table' : 'Show all columns');
    toggle.type = 'button';
    toggle.onclick = () => {
      detailed = !detailed;
      draw();
      results.querySelector('.market-table-controls button').focus();
    };
    toolbar.append(toggle);
    const scroll = el('div', undefined, 'market-table-scroll');
    const table = el('table', undefined, detailed ? 'market-table is-detailed' : 'market-table');
    const head = el('thead'), body = el('tbody'), header = el('tr');
    const firstHeading = mode.value === 'soc' ? 'Market' : 'Occupation';
    const headings = detailed ? [firstHeading, 'Level', 'Employment', 'Mean', '10th',
      '25th', 'Median', '75th', '90th', 'Price index', 'Entry education', 'U.S. growth', 'U.S. openings (thousands)', 'Compare'] :
      [firstHeading, metric.selectedOptions[0].textContent, 'Compare'];
    for (const name of headings) {
      const th = el('th', name);
      th.scope = 'col';
      header.append(th);
    }
    head.append(header);
    table.append(head, body);
    for (const row of filtered.slice(page * pageSize, (page + 1) * pageSize)) {
      const tr = el('tr'), scope = scopeById.get(row[1]), area = catalog.geography[scope.geo];
      const [ed, growth, openings] = catalog.education[row[0]] || [];
      const id = row.slice(0, 3).join('|');
      const cells = detailed ? [label(row), row[2], isNum(row[3]) ? row[3].toLocaleString() : '—',
        ...wages(row).map(wageLabel), area[3]?.toLocaleString() ?? '—', ed || '—',
        growth == null ? '—' : growth + '%', openings ?? '—'] : [label(row, false), formatMetric(row)];
      for (const value of cells) tr.append(el('td', value));
      const button = el('button', selected.has(id) ? 'Unpin' : 'Pin');
      button.disabled = !selected.has(id) && selected.size >= 4;
      button.setAttribute('aria-label', button.textContent + ' ' + label(row));
      button.onclick = () => {
        if (selected.has(id)) selected.delete(id);
        else selected.set(id, {row, title: catalog.occupations[row[0]] + ' · ' + area[0] + ' · ' +
          (scope.code === '000000' ? scope.name : scope.name + ' · ' + scope.level + ' · ' + (ownership[scope.owner] || scope.owner)) + ' · ' + row[2]});
        draw();
      };
      const cell = el('td');
      cell.append(button);
      tr.append(cell);
      body.append(tr);
    }
    scroll.append(table);
    results.append(scroll, el('p', '— unavailable · + at or above the BLS reporting threshold', 'muted'));
    if (last) {
      const previous = el('button', 'Previous page'), next = el('button', 'Next page');
      previous.disabled = page === 0;
      next.disabled = page === last;
      previous.onclick = () => { page--; draw(); };
      next.onclick = () => { page++; draw(); };
      results.append(previous, next);
    }
  }
  function query() {
    const token = ++sequence;
    const validCode = occupation.value.trim().match(/^\d{2}-\d{4}$/)?.[0];
    const key = mode.value === 'soc' ? bySuggestion.get(occupation.value.toLowerCase()) || validCode : market.value;
    loaded = false;
    rows = [];
    page = 0;
    draw();
    if (!key || (mode.value === 'soc' && !Object.hasOwn(catalog.occupations, key))) {
      note.textContent = mode.value === 'soc' ? 'Choose an occupation from the suggestions or enter its SOC code.' : 'No market exists at this level.';
      return;
    }
    const cacheKey = mode.value + '|' + key;
    const done = value => {
      if (token !== sequence) return;
      if (cache.size >= 24 && !cache.has(cacheKey)) cache.delete(cache.keys().next().value);
      cache.set(cacheKey, value);
      loaded = true;
      rows = value;
      note.textContent = '';
      draw();
    };
    if (cache.has(cacheKey)) { done(cache.get(cacheKey)); return; }
    note.textContent = 'Loading estimates…';
    getLaborRows(mode.value, key, catalog.buckets).then(done).catch(error => {
      if (token !== sequence) return;
      note.textContent = error.message;
    });
  }
  function setMarket() {
    const crossIndustry = viewKind.value === 'geography';
    type.parentElement.hidden = !crossIndustry;
    level.parentElement.hidden = crossIndustry;
    market.parentElement.hidden = mode.value === 'soc';
    occupation.parentElement.hidden = mode.value !== 'soc';
    changeOptions(market, scopes.filter(scopeAllowed).map(scope => [scope.id, crossIndustry ?
      catalog.geography[scope.geo][0] : scope.name + ' (' + scope.code + ' · ' + scope.level + ' · ' + (ownership[scope.owner] || scope.owner) + ')']));
    query();
  }
  changeOptions(level, [['','All industry levels'], ...Array.from(new Set(scopes.filter(s => s.code !== '000000')
    .map(s => s.level))).sort().map(x => [x,x])]);
  market.append(new Option('United States', national));
  mode.onchange = viewKind.onchange = type.onchange = level.onchange = setMarket;
  market.onchange = occupation.onchange = query;
  occupation.onkeydown = event => { if (event.key === 'Enter') query(); };
  for (const control of [term, education, minimum, unit, metric, group]) control.oninput = () => { page = 0; draw(); };
  setMarket();
}

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function field(parent, label) {
  const wrapper = el('label', undefined, 'field');
  const input = el('input');
  wrapper.append(el('span', label), input);
  parent.append(wrapper);
  return input;
}

async function snapshot(name) {
  const response = await fetch(new URL('data/' + name, location.href));
  if (!response.ok || !response.body) throw Error('The market snapshot could not be loaded.');
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).json();
}

async function getLaborRows(axis, key, buckets) {
  let bucket = 0;
  for (const char of key) bucket = (bucket * 31 + char.charCodeAt(0)) % buckets;
  const shard = await snapshot(axis + '-' + bucket + '.json.gz');
  if (!Object.hasOwn(shard, key) || !Array.isArray(shard[key])) throw Error('This estimate is unavailable.');
  return shard[key];
}

const status = document.querySelector('#load-status');
snapshot('catalog.json.gz').then(catalog => {
  status.hidden = true;
  const scopes = Object.entries(catalog.industry).map(([id, [name, code, level, owner, geo]]) =>
    ({id, name, code, level, owner, geo}));
  renderLaborMarket(document.querySelector('#explorer'), {
    buckets: catalog.buckets, geography: catalog.geo, scopes, occupations: catalog.occupation,
    education: catalog.education
  });
}).catch(error => { status.textContent = error.message; status.hidden = false; });
