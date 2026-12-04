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
    await page.getByText('$124,720',{exact:true}).waitFor({timeout:6000});
    await chart.getByText('Median wage $124,720',{exact:true}).waitFor();
    assert.equal(await chart.getByRole('listitem').count(), 1);
    await page.getByRole('button', {name:/^Pin Economists/}).click();
    await page.getByText('Pinned comparison',{exact:true}).waitFor();
    await chart.getByRole('button',{name:/Remove Economists/}).click();
    await page.getByLabel('Typical entry education').selectOption("Master's degree");
    await page.getByText('$124,720',{exact:true}).waitFor();
    await page.getByLabel('Minimum median wage').fill('130000');
    await page.getByText('$124,720',{exact:true}).waitFor({state:'hidden'});
    await page.getByLabel('Minimum median wage').fill('');
    await page.getByLabel('Explore').selectOption('soc');
    await page.getByLabel('Occupation title or SOC').fill('19-3011');
    await page.getByLabel('Occupation title or SOC').press('Enter');
    await page.getByLabel('Geography level').selectOption('2');
    await page.getByLabel('Filter results').fill('Arkansas');
    await page.getByText('$91,560',{exact:true}).waitFor();
    await page.getByLabel('Wage basis').selectOption('adjusted');
    await page.getByText('$91,560',{exact:true}).waitFor({state:'hidden'});
    assert.deepEqual(errors, []);
    assert.deepEqual(external, []);
    console.log('Public Pages subpath, national and Arkansas wages, salary and education filters, purchasing power, and no external requests passed.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
