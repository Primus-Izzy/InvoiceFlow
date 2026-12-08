// Browser flows for the InvoiceFlow sidebar (headless Chromium, google.script.run wired to the real server code):
// adding and removing item rows in any order, live totals that match what the server saves, per-line tax, creating
// an invoice, the PDF and email forms, settling and partial payments, currency and tax settings, the outstanding
// and recurring panels, and sheet data containing HTML. The generic ui.test.mjs only clicks through sample data.
//
// Requires Playwright with Chromium: npx playwright install chromium
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createAddonRuntime } from '../tools/gas-mock/index.mjs';
import { loadPlaywright } from '../tools/ui-harness.mjs';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const pw = loadPlaywright();

function newRuntime() {
  const rt = createAddonRuntime(SRC, { timeZone: 'America/New_York' });
  rt.call('saveMoneySettings', { currencyCode: 'USD', taxPresetId: 'none', taxAppliesTo: 'invoice' });
  rt.call('setupInvoiceSheets');
  rt.setValues('Items', [...rt.values('Items'), ['ITM004', 'Widget', 'Small widget', 19.99, 'unit', 'Goods', 7.25, 'Yes', '']]);
  return rt;
}

async function openUi(browser, rt, ui, viewport = { width: 300, height: 1600 }) {
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on('pageerror', e => errors.push(`page error: ${e.message}`));
  page.on('console', m => m.type() === 'error' && errors.push(`console.error: ${m.text()}`));
  page.on('dialog', d => {
    errors.push(`unexpected browser dialog: ${d.message()}`);
    d.dismiss();
  });
  let inflight = 0;
  await page.exposeBinding('__gasCall', async (_source, name, argsJson) => {
    inflight++;
    try {
      const value = rt.callFromClient(name, ...JSON.parse(argsJson));
      for (const p of rt.state.clientProblems.splice(0)) errors.push(`unsendable: ${p.problems.join('; ')}`);
      return JSON.stringify({ ok: true, value: value === undefined ? null : value });
    } catch (e) {
      if (/TypeError|ReferenceError|AssertionError|is not a function|is not defined/.test(`${e.name} ${e.message}`)) errors.push(`server bug: ${name}: ${e.message}`);
      return JSON.stringify({ ok: false, error: e.message });
    } finally {
      inflight--;
    }
  });
  const names = JSON.stringify(rt.functionNames().filter(n => !n.endsWith('_')));
  const bridge = `<script>(function () {
    function runner(onOk, onFail) {
      var r = { withSuccessHandler: function (f) { return runner(f, onFail); }, withFailureHandler: function (f) { return runner(onOk, f); } };
      ${names}.forEach(function (n) {
        r[n] = function () {
          window.__gasCall(n, JSON.stringify([].slice.call(arguments))).then(function (raw) {
            var res = JSON.parse(raw);
            setTimeout(function () { if (res.ok) { if (onOk) onOk(res.value); } else if (onFail) { onFail(new Error(res.error)); } }, 0);
          });
        };
      });
      return r;
    }
    window.google = { script: { run: runner(null, null), host: { close: function () {} } } };
  })();</script>`;
  await page.setContent(ui.html.replace(/<head[^>]*>/i, m => m + bridge), { waitUntil: 'load' });
  const settle = async () => {
    await page.waitForTimeout(150);
    for (let i = 0; i < 200 && inflight > 0; i++) await page.waitForTimeout(50);
    await page.waitForTimeout(250);
  };
  await settle();
  return { page, errors, settle };
}

const texts = (page, selector) => page.$$eval(selector, els => els.map(el => el.innerText.replace(/\s+/g, ' ').trim()));

test('the sidebar creates invoices: row removal in any order, live totals equal the saved totals, per-line tax, HTML in names', { skip: !pw && 'playwright is not installed', timeout: 180000 }, async () => {
  const rt = newRuntime();
  rt.setValues('Clients', [...rt.values('Clients'), ['CLT003', '<img src=x onerror="window.injected=1"> Ltd', '', 'x@example.com', '', '', '', '', '', '', '', 'EUR', 'Net 7']]);
  rt.setValues('Items', [...rt.values('Items'), ['ITM008', '<b id="injected-item">Bold</b> item', '', 10, 'unit', '', '', 'Yes', '']]);
  rt.call('openSidebar');
  const browser = await pw.chromium.launch();
  try {
    const { page, errors, settle } = await openUi(browser, rt, rt.lastUi());
    const message = () => page.textContent('#create-result');

    // The first item row is there as soon as the items arrive, and HTML in names stays text
    assert.equal((await page.$$('#items-container .item-line')).length, 1);
    assert.ok((await texts(page, '#client-select option')).includes('<img src=x onerror="window.injected=1"> Ltd (EUR)'));
    assert.equal(await page.$('#injected-item'), null);
    assert.equal(await page.evaluate(() => window.injected), undefined);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true, 'no horizontal scroll at 300 px');

    // Empty or invalid forms explain what is missing and send nothing
    await page.click('#create-button');
    assert.equal(await message(), 'Choose a client.');
    await page.selectOption('#client-select', 'CLT001');
    await page.click('#create-button');
    assert.equal(await message(), 'Choose an item in every row, or remove the empty rows.');
    assert.equal(rt.values('Invoices').length, 1);

    // Three rows, remove the first and then the (new) last: the remaining row keeps its own data
    await page.click('text=Add item');
    await page.click('text=Add item');
    const rows = await page.$$('#items-container .item-line');
    await (await rows[0].$('.item-select')).selectOption('ITM001');
    await (await rows[1].$('.item-select')).selectOption('ITM004');
    await (await rows[2].$('.item-select')).selectOption('ITM003');
    await (await rows[1].$('.item-qty')).fill('3');
    await (await rows[0].$('.btn-link')).click();
    let remaining = await page.$$('#items-container .item-line');
    assert.equal(remaining.length, 2);
    assert.equal(await (await remaining[0].$('.item-select')).inputValue(), 'ITM004');
    assert.equal(await (await remaining[0].$('.item-price')).inputValue(), '19.99');
    await (await remaining[1].$('.btn-link')).click();
    remaining = await page.$$('#items-container .item-line');
    assert.equal(remaining.length, 1);
    assert.equal(await (await remaining[0].$('.item-qty')).inputValue(), '3');
    assert.equal(await page.isVisible('#items-container .item-tax-label'), false, 'no tax column while the document has no tax');
    assert.match(await page.textContent('#total-display'), /Subtotal: \$59\.97[\s\S]*No tax: \$0\.00[\s\S]*Total: \$59\.97/);

    // Set the tax per line: the column appears, the item's own rate is filled in and the live total follows the server's math
    await page.click('#money-section summary');
    await page.selectOption('#tax-preset', 'custom');
    await page.fill('#tax-label', 'VAT');
    await page.fill('#tax-rate', '7.5');
    await page.selectOption('#tax-applies', 'line');
    await page.click('text=Save currency & tax');
    await settle();
    assert.match(await page.textContent('#money-result'), /Currency set to USD; tax set to VAT 7.5%/);
    await page.selectOption('#items-container .item-select', 'ITM004');
    assert.equal(await page.isVisible('#items-container .item-tax-label'), true);
    assert.equal(await page.inputValue('#items-container .item-tax'), '7.25');
    await page.click('text=Add item');
    await page.selectOption('#items-container .item-line:nth-child(2) .item-select', 'ITM008');
    assert.equal(await page.inputValue('#items-container .item-line:nth-child(2) .item-tax'), '7.5', 'an item without a Tax Rate uses the document rate');
    const preview = await page.textContent('#total-display');
    assert.match(preview, /Subtotal: \$69\.97[\s\S]*VAT \(7\.25%\): \$4\.35[\s\S]*VAT \(7\.5%\): \$0\.75[\s\S]*Total: \$75\.07/);

    await page.fill('#invoice-notes', 'Thanks <b>a lot</b>');
    await page.click('#create-button');
    await settle();
    assert.match(await message(), /Invoice INV-001 created for Acme Corp \(example\) \(\$75\.07, USD\)\./);
    const saved = rt.values('Invoices')[1];
    assert.equal(saved[rt.values('Invoices')[0].indexOf('Total Amount')], 75.07, 'the saved total equals the preview');
    assert.equal((await page.$$('#items-container .item-line')).length, 1, 'the form is reset with one empty row');

    // The invoice is listed with its actions; emailing uses the inline form (no prompt)
    assert.match((await texts(page, '#invoices-container .invoice-item'))[0], /INV-001 Acme Corp \(example\) Draft \$75\.07 USD/);
    await page.click('#invoices-container >> text=Email');
    assert.equal(await page.inputValue('.email-to'), 'john@example.com');
    await page.fill('.email-message', 'Hello there');
    await page.click('text=Send invoice');
    await settle();
    assert.equal(rt.state.emails.length, 1);
    assert.match(await page.textContent('#page-message'), /INV-001 was emailed to john@example\.com/);
    assert.match((await texts(page, '#invoices-container .invoice-item'))[0], /Sent/);

    await page.click('#invoices-container >> text=PDF');
    await settle();
    assert.match(await page.textContent('.card-message'), /Saved "Invoice INV-001 - Acme Corp \(example\)\.pdf"/);
    assert.ok((await page.getAttribute('.card-message a', 'href')).startsWith('https://drive.google.com/'));

    // A partial payment, its history, and settling the rest
    await page.click('#payments-section summary');
    assert.deepEqual(await texts(page, '#payment-invoice option'), ['Select an invoice…', 'INV-001 - $75.07 outstanding']);
    await page.selectOption('#payment-invoice', 'INV-001');
    await page.click('#payment-button');
    await settle();
    assert.equal(await page.textContent('#payment-result'), 'Enter a payment amount greater than zero.');
    await page.fill('#payment-amount', '25');
    await page.fill('#payment-method', 'Transfer');
    await page.click('#payment-button');
    await settle();
    assert.match(await page.textContent('#payment-result'), /Recorded \$25\.00 against INV-001\. Outstanding is now \$50\.07/);
    assert.match(await page.textContent('#payment-history'), /Received\s*\$25\.00[\s\S]*Outstanding\s*\$50\.07[\s\S]*Transfer/);
    assert.match((await texts(page, '#invoices-container .invoice-item'))[0], /Partly paid \$75\.07 USD/i);
    await page.fill('#payment-amount', '500');
    await page.click('#payment-button');
    await settle();
    assert.match(await page.textContent('#payment-result'), /more than the \$50\.07 outstanding/);
    await page.click('#invoices-container >> text=Settle in full');
    await settle();
    assert.match(await page.textContent('#page-message'), /Outstanding is now \$0\.00/);
    assert.equal(await page.$('#invoices-container >> text=Settle in full'), null);

    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test('the sidebar shows what is outstanding per currency, recurring definitions and their run, and the setup button', { skip: !pw && 'playwright is not installed', timeout: 180000 }, async () => {
  const rt = newRuntime();
  rt.call('setClientCurrency', 'CLT002', 'EUR');
  rt.callFromClient('createInvoice', { clientId: 'CLT001', invoiceDate: '2020-01-01', dueDate: '2020-01-31', items: [{ itemId: 'ITM001', quantity: 1 }] });
  rt.callFromClient('createInvoice', { clientId: 'CLT002', invoiceDate: '2099-01-01', dueDate: '2099-01-31', items: [{ itemId: 'ITM002', quantity: 1 }] });
  const hdr = rt.values('Recurring Invoices')[0];
  rt.setValues('Recurring Invoices', [hdr, hdr.map(name => ({ 'Recurring ID': 'REC-1', 'Client ID': 'CLT001', Frequency: 'Yearly', 'Start Date': rt.eval(`Utilities.parseDate('2024-05-01', 'America/New_York', 'yyyy-MM-dd')`), Active: 'Yes', 'Line Items': 'Retainer | 1 | 100' })[name] ?? '')]);
  rt.call('openSidebar');
  const browser = await pw.chromium.launch();
  try {
    const { page, errors, settle } = await openUi(browser, rt, rt.lastUi());
    assert.match(await page.textContent('#invoice-summary'), /EUR: outstanding €5,000\.00 \(1\) · overdue €0\.00 \(0\)[\s\S]*USD: outstanding \$150\.00 \(1\) · overdue \$150\.00 \(1\)/);

    await page.click('#ageing-section summary');
    await settle();
    const ageing = await page.textContent('#ageing-container');
    assert.match(ageing, /EUR - €5,000\.00 across 1 invoice\(s\)/);
    assert.match(ageing, /USD - \$150\.00 across 1 invoice\(s\)[\s\S]*90\+ \(1\)\s*\$150\.00/);
    await page.selectOption('#convert-target', 'GBP');
    await page.click('text=Write conversion sheet');
    await settle();
    assert.match(await page.textContent('#conversion-result'), /live GBP conversion/);
    assert.ok(rt.sheetNames().includes('Outstanding (converted)'));

    await page.click('#recurring-section summary');
    await settle();
    assert.match(await page.textContent('#recurring-container'), /REC-1[\s\S]*CLT001 · Yearly[\s\S]*active/);
    await page.click('#recurring-button');
    await settle();
    assert.match(await page.textContent('#recurring-result'), /invoices? created\./);
    assert.ok(rt.values('Invoices').length > 3);
    assert.equal(await page.isDisabled('#recurring-button'), false);

    // Cancelling needs a second click and removes the invoice from what is outstanding
    const card = '#invoices-container .invoice-item[data-invoice="INV-001"]';
    await page.click(card + ' >> text=Cancel invoice');
    assert.equal(rt.values('Invoices')[1][rt.values('Invoices')[0].indexOf('Status')], 'Draft', 'one click only asks for confirmation');
    await page.click(card + ' >> text=Click again to cancel');
    await settle();
    assert.equal(rt.values('Invoices')[1][rt.values('Invoices')[0].indexOf('Status')], 'Cancelled');
    assert.match(await page.textContent(card), /Cancelled/);
    assert.equal(await page.$(card + ' >> text=Cancel invoice'), null);
    assert.doesNotMatch(await page.textContent('#invoice-summary'), /USD: outstanding \$150/);

    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test('before setup the sidebar offers to set up the sheets and works afterwards', { skip: !pw && 'playwright is not installed', timeout: 180000 }, async () => {
  const rt = createAddonRuntime(SRC, { timeZone: 'America/New_York' });
  rt.call('openSidebar');
  const browser = await pw.chromium.launch();
  try {
    const { page, errors, settle } = await openUi(browser, rt, rt.lastUi());
    assert.equal(await page.isVisible('#setup-section'), true);
    assert.match(await page.textContent('#missing-sheets'), /Clients, Items, Invoices, Payments, Recurring Invoices/);
    await page.click('#setup-button');
    await settle();
    assert.equal(await page.isVisible('#setup-section'), false);
    assert.match(await page.textContent('#page-message'), /Created the Clients sheet with 2 example rows/);
    assert.deepEqual(await texts(page, '#client-select option'), ['Select a client…', 'Acme Corp (example) (NGN)', 'Tech Solutions Inc (example) (NGN)']);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
