const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {chromium} = require(process.env.FAIRGAME_PLAYWRIGHT || 'playwright');
const directory = path.resolve(process.argv[2]);
const url = 'https://example.test/fairgame-market/';
const types = {'.html':'text/html','.js':'application/javascript','.css':'text/css','.gz':'application/gzip'};

(async () => {
  const browser = await chromium.launch({executablePath: process.env.FAIRGAME_CHROMIUM});
  try {
    const page = await browser.newPage({viewport:{width:390,height:844}});
    const errors = [], external = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', async route => {
      const requested = route.request().url();
      if (!requested.startsWith(url)) { external.push(requested); await route.abort(); return; }
      const name = requested.slice(url.length) || 'index.html';
      const file = path.join(directory, name);
      await route.fulfill({body:await fs.readFile(file),contentType:types[path.extname(file)]});
    });
    await page.goto(url);
    const chart = page.getByRole('region', {name:'Market comparison chart'});
    await chart.getByRole('listitem').nth(7).waitFor();
    assert.equal(await chart.getByRole('listitem').count(), 8);
    await page.getByLabel('Filter results').fill('Economists');
    await page.locator('tbody').getByText('$124,720',{exact:true}).waitFor({timeout:6000});
    await chart.getByText('$124,720',{exact:true}).waitFor();
    assert.equal(await chart.getByRole('listitem').count(), 1);
    const selectedMetric = page.getByLabel('Rank and chart by');
    await selectedMetric.selectOption('p90');
    const table = page.getByRole('table');
    await table.getByRole('columnheader', {name:'90th percentile wage'}).waitFor();
    await chart.getByText('$238,060',{exact:true}).waitFor();
    assert.equal(await table.locator('tbody td').nth(1).innerText(), await chart.locator('strong').innerText());
    await page.getByRole('button', {name:'Show all columns'}).click();
    await table.getByRole('columnheader', {name:'25th',exact:true}).waitFor();
    await page.getByRole('button', {name:'Compact table'}).click();
    await selectedMetric.selectOption('median');
    for (const width of [390,810,1280]) {
      await page.setViewportSize({width,height:844});
      const layout = page.locator('.market-layout');
      const overflow = await layout.evaluate(node => node.scrollWidth > node.clientWidth + 1);
      assert.equal(overflow, false, 'Unexpected horizontal overflow at '+width);
      const position = await page.locator('.market-chart').boundingBox();
      const tablePosition = await table.boundingBox();
      if (width === 1280) assert.ok(position.x > tablePosition.x && position.y < tablePosition.y);
      else assert.ok(position.y < tablePosition.y && Math.abs(position.x-tablePosition.x) < 2);
    }
    await page.getByRole('button', {name:/^Pin Economists/}).click();
    await page.getByText('Pinned comparison',{exact:true}).waitFor();
    await chart.getByRole('button',{name:/Remove Economists/}).click();
    await page.getByLabel('Typical entry education').selectOption("Master's degree");
    await page.locator('tbody').getByText('$124,720',{exact:true}).waitFor();
    await page.getByLabel('Minimum median wage').fill('130000');
    await page.locator('tbody').getByText('$124,720',{exact:true}).waitFor({state:'hidden'});
    await page.getByLabel('Minimum median wage').fill('');
    await page.getByLabel('Explore').selectOption('soc');
    await page.getByLabel('Occupation title or SOC').fill('19-3011');
    await page.getByLabel('Occupation title or SOC').press('Enter');
    await page.getByLabel('Geography level').selectOption('2');
    await page.getByLabel('Filter results').fill('Arkansas');
    await page.locator('tbody').getByText('$91,560',{exact:true}).waitFor();
    await page.getByLabel('Wage basis').selectOption('adjusted');
    await page.locator('tbody').getByText('$91,560',{exact:true}).waitFor({state:'hidden'});
    assert.deepEqual(errors, []);
    assert.deepEqual(external, []);
    console.log('Public Pages subpath, national and Arkansas wages, salary and education filters, purchasing power, and no external requests passed.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
