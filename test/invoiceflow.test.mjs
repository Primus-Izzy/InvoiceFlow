// Unit tests for InvoiceFlow: setup, currency and tax, invoice math, numbering, PDF, email, payments,
// ageing and recurring invoices, run against the in-memory Apps Script runtime (spreadsheet time zone:
// America/New_York, so a day that starts at midnight there is the previous day in UTC).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createAddonRuntime } from '../tools/gas-mock/index.mjs';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const TIME_ZONE = 'America/New_York';
const dayKey = (date, timeZone = TIME_ZONE) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(date);
const header = (rt, sheet) => rt.values(sheet)[0];
const column = (rt, sheet, name) => header(rt, sheet).indexOf(name);
const cell = (rt, sheet, row, name) => rt.values(sheet)[row][column(rt, sheet, name)];
/** Midnight at the start of a day in the spreadsheet's time zone, as a sheet date cell holds it. */
const midnight = (rt, key) => new Date(rt.eval(`Utilities.parseDate('${key}', '${TIME_ZONE}', 'yyyy-MM-dd')`).getTime());
const addDays = (key, days) => new Date(Date.parse(key + 'T00:00:00Z') + days * 86400000).toISOString().slice(0, 10);

/** A spreadsheet after Setup Sheets (document currency USD), plus extra catalog items for the tests. */
function setUp(options = {}) {
  const rt = createAddonRuntime(SRC, { timeZone: TIME_ZONE, ...options });
  assert.equal(rt.call('saveMoneySettings', { currencyCode: 'USD', taxPresetId: 'none', taxAppliesTo: 'invoice' }).success, true);
  assert.equal(rt.call('setupInvoiceSheets').success, true);
  rt.setValues('Items', [
    ...rt.values('Items'),
    ['ITM004', 'Widget', 'Small widget', 19.99, 'unit', 'Goods', 7.25, 'Yes', ''],
    ['ITM005', 'Retired service', 'No longer offered', 99, 'hour', 'Services', 0, 'No', ''],
    ['ITM006', 'Hourly design', '', 33.33, 'hour', 'Services', '', '', ''],
    ['ITM007', 'Sticker', '', 0.05, 'unit', 'Goods', 10, 'Yes', ''],
  ]);
  return rt;
}

function setTax(rt, presetId, rate, appliesTo = 'invoice', label = '') {
  const result = rt.call('saveMoneySettings', { taxPresetId: presetId, taxRate: rate, taxAppliesTo: appliesTo, taxLabel: label });
  assert.equal(result.success, true, result.error);
}

function invoice(rt, overrides = {}) {
  return rt.callFromClient('createInvoice', {
    clientId: 'CLT001',
    invoiceDate: '2026-03-10',
    dueDate: '',
    notes: '',
    items: [{ itemId: 'ITM004', quantity: 3, unitPrice: 19.99 }],
    ...overrides,
  });
}

test('Setup Sheets creates the five sheets with labelled examples, never erases data and adds missing columns to older sheets', () => {
  const rt = createAddonRuntime(SRC, { timeZone: TIME_ZONE });
  rt.open('FULL');
  rt.call('setupDataSheets');
  assert.equal(rt.state.alerts.at(-1).title, 'Setup complete');
  for (const name of ['Clients', 'Items', 'Invoices', 'Payments', 'Recurring Invoices']) assert.ok(rt.sheetNames().includes(name), name);
  assert.deepEqual(header(rt, 'Invoices').slice(0, 6), ['Invoice ID', 'Client ID', 'Currency', 'Invoice Date', 'Due Date', 'Status']);
  const clients = rt.values('Clients').slice(1);
  assert.equal(clients.length, 2);
  assert.ok(clients.every(row => /example/i.test(row[1]) && /@example\.com$/.test(row[3])), 'example clients are labelled and use example.com addresses');

  rt.setValues('Clients', [...rt.values('Clients'), ['CLT009', 'My real client', '', 'real@example.org']]);
  assert.equal(invoice(rt, { items: [{ itemId: 'ITM001', quantity: 1 }] }).success, true);
  const again = rt.call('setupInvoiceSheets');
  assert.match(again.message, /Kept your existing Clients sheet/);
  assert.ok(rt.values('Clients').some(row => row[1] === 'My real client'), 'running setup again keeps the clients');
  assert.equal(rt.values('Invoices').length, 2, 'and the invoices');

  // A spreadsheet set up by version 1.0 has no Currency or Payments sheets: the column is appended, nothing is erased
  const old = createAddonRuntime(SRC, { timeZone: TIME_ZONE, spreadsheet: { name: 'Old', sheets: {
    Clients: [['Client ID', 'Company Name', 'Email'], ['CLT001', 'Old client', 'old@example.org']],
  } } });
  const result = old.call('setupInvoiceSheets');
  assert.match(result.message, /Kept your existing Clients sheet \(added the columns .*Currency/);
  assert.deepEqual(old.values('Clients')[1].slice(0, 3), ['CLT001', 'Old client', 'old@example.org']);
  assert.ok(header(old, 'Clients').includes('Currency'));
  assert.ok(old.sheetNames().includes('Payments'));
});

test('sidebar data reaches the page as plain JSON: clients with currency and due days, active items, money settings', () => {
  const rt = setUp();
  rt.setValues('Clients', [...rt.values('Clients'), ['', 'No ID Ltd', 'X', 'x@example.com']]);
  const data = rt.callFromClient('getSidebarData');
  assert.ok(data, 'no Date objects in the response');
  assert.deepEqual(data.missingSheets, []);
  assert.equal(data.today, dayKey(new Date()));
  const clients = data.clients.clients;
  assert.deepEqual(clients.map(c => [c.id, c.dueDays, c.currency]), [['CLT001', 30, 'USD'], ['CLT002', 15, 'USD']]);
  assert.deepEqual(clients[0].addressLines, ['123 Business St', 'Suite 100', 'Springfield, IL 62701', 'USA']);
  assert.match(data.clients.warnings[0], /without a Client ID.*row 4/);
  const items = data.items.items;
  assert.ok(items.some(item => item.id === 'ITM006'), 'an empty Active cell counts as active');
  assert.ok(!items.some(item => item.id === 'ITM005'), 'Active = No is hidden');
  assert.equal(items.find(item => item.id === 'ITM004').taxRate, 7.25);
  assert.equal(items.find(item => item.id === 'ITM006').taxRate, null, 'an empty Tax Rate cell means "use the document rate"');
  assert.equal(data.money.currency.code, 'USD');
  assert.equal(data.money.tax.enabled, false);
  assert.deepEqual(data.invoices.invoices, []);
});

test('invoice totals with a document tax once on the total: lines rounded, tax per rate, lines stored with their names', () => {
  const rt = setUp();
  setTax(rt, 'ng-vat', 7.5);
  const result = invoice(rt, {
    items: [
      { itemId: 'ITM004', quantity: 3, unitPrice: 19.99 },
      { itemId: 'ITM003', quantity: 1.5, unitPrice: 200 },
    ],
  });
  assert.equal(result.success, true, result.error);
  assert.deepEqual([result.invoiceData.subtotal, result.invoiceData.taxAmount, result.invoiceData.totalAmount], [359.97, 27, 386.97]);
  assert.deepEqual(result.invoiceData.taxes, [{ rate: 7.5, taxable: 359.97, amount: 27 }]);
  assert.equal(result.invoiceData.currency, 'USD');
  assert.deepEqual(
    ['Currency', 'Status', 'Subtotal', 'Tax Label', 'Tax Rate', 'Tax Basis', 'Tax Amount', 'Total Amount', 'Paid Amount', 'Balance'].map(name => cell(rt, 'Invoices', 1, name)),
    ['USD', 'Draft', 359.97, 'VAT', 7.5, 'Per invoice', 27, 386.97, 0, 386.97]
  );
  const lines = JSON.parse(cell(rt, 'Invoices', 1, 'Line Items'));
  assert.deepEqual(lines.map(line => [line.itemId, line.name, line.description, line.unit, line.quantity, line.unitPrice, line.lineTotal]), [
    ['ITM004', 'Widget', 'Small widget', 'unit', 3, 19.99, 59.97],
    ['ITM003', 'Monthly Maintenance', 'Example item - website maintenance and updates', 'month', 1.5, 200, 300],
  ]);
});

test('invoice totals with the tax set per line use each line\'s rate: typed, else the item\'s, else the document rate', () => {
  const rt = setUp();
  setTax(rt, 'ng-vat', 7.5, 'line');
  const result = invoice(rt, {
    items: [
      { itemId: 'ITM004', quantity: 3, unitPrice: 19.99, taxRate: 7.25 },
      { itemId: 'ITM003', quantity: 1.5, unitPrice: 200, taxRate: 10 },
      { itemId: 'ITM001', quantity: 2, unitPrice: 150 },
      { itemId: 'ITM006', quantity: 1, unitPrice: 100 },
    ],
  });
  assert.equal(result.success, true, result.error);
  assert.deepEqual(result.invoiceData.taxes, [
    { rate: 0, taxable: 0, amount: 0 },
  ].slice(1).concat([
    { rate: 7.25, taxable: 59.97, amount: 4.35 },
    { rate: 7.5, taxable: 100, amount: 7.5 },
    { rate: 10, taxable: 300, amount: 30 },
  ]));
  assert.deepEqual([result.invoiceData.subtotal, result.invoiceData.taxAmount, result.invoiceData.totalAmount], [759.97, 41.85, 801.82]);
  assert.equal(cell(rt, 'Invoices', 1, 'Tax Basis'), 'Per line');
  const lines = JSON.parse(cell(rt, 'Invoices', 1, 'Line Items'));
  assert.deepEqual(lines.map(line => line.taxRate), [7.25, 10, 0, 7.5], 'ITM001 has an explicit 0, ITM006 an empty rate (document rate)');
});

test('rounding edge cases: half cents round up, tax is rounded once per rate, and a currency without decimals stays whole', () => {
  const rt = setUp();
  setTax(rt, 'custom', 10, 'line', 'Tax');
  const halfCent = invoice(rt, { items: [{ itemId: 'ITM006', quantity: 1.5, unitPrice: 33.33, taxRate: 0 }] });
  assert.deepEqual([halfCent.invoiceData.subtotal, halfCent.invoiceData.taxAmount, halfCent.invoiceData.totalAmount], [50, 0, 50]);

  const smallLines = invoice(rt, { items: [{ itemId: 'ITM007', quantity: 1, unitPrice: 0.05 }, { itemId: 'ITM007', quantity: 1, unitPrice: 0.05 }] });
  assert.equal(smallLines.invoiceData.taxAmount, 0.01, '10% of 0.10, not 2 x round(0.005)');
  assert.equal(smallLines.invoiceData.totalAmount, 0.11);

  const binaryFraction = invoice(rt, { items: [{ itemId: 'ITM007', quantity: 1, unitPrice: 1.005, taxRate: 0 }] });
  assert.equal(binaryFraction.invoiceData.totalAmount, 1.01, '1.005 rounds up despite 1.005 * 100 = 100.49999...');

  rt.setValues('Clients', [...rt.values('Clients'), ['CLT003', 'Tokyo KK', '', 'tokyo@example.jp', '', '', '', '', '', '', '', 'JPY', 'Net 30']]);
  const yen = invoice(rt, { clientId: 'CLT003', items: [{ itemId: 'ITM001', quantity: 1.5, unitPrice: 33.3, taxRate: 0 }] });
  assert.equal(yen.success, true, yen.error);
  assert.equal(yen.invoiceData.totalAmount, 50, 'JPY has no decimals: 49.95 -> 50');
  assert.match(yen.message, /¥50, JPY\)/);
});

test('invalid invoices return a friendly error and write nothing', () => {
  const rt = setUp();
  setTax(rt, 'custom', 10, 'line', 'Tax');
  const cases = [
    [{ clientId: '' }, /Choose a client/],
    [{ clientId: 'CLT404' }, /CLT404" was not found/],
    [{ items: [] }, /Add at least one item/],
    [{ items: [{ itemId: '', quantity: 1 }] }, /choose an item/],
    [{ items: [{ itemId: 'ITM005', quantity: 1 }] }, /not an active item/],
    [{ items: [{ itemId: 'ITM004', quantity: 0 }] }, /quantity must be greater than 0/],
    [{ items: [{ itemId: 'ITM004', quantity: 1, unitPrice: -5 }] }, /unit price must be 0 or more/],
    [{ items: [{ itemId: 'ITM004', quantity: 1, taxRate: 150 }] }, /tax rate must be between 0 and 100/],
    [{ invoiceDate: '2026-02-30' }, /valid invoice date/],
    [{ dueDate: '2026-03-01' }, /due date cannot be before the invoice date/],
  ];
  for (const [overrides, message] of cases) {
    const result = invoice(rt, overrides);
    assert.equal(result.success, false, JSON.stringify(overrides));
    assert.match(result.error, message);
  }
  assert.equal(rt.values('Invoices').length, 1, 'only the header row');
  rt.setValues('Clients', [...rt.values('Clients'), ['CLT005', 'Odd Ltd', '', 'odd@example.com', '', '', '', '', '', '', '', 'XYZ', 'Net 30']]);
  assert.match(invoice(rt, { clientId: 'CLT005' }).error, /currency "XYZ", which InvoiceFlow does not support/);
});

test('dates are saved at midnight in the spreadsheet time zone and the due date follows the client terms', () => {
  const rt = setUp();
  invoice(rt, { clientId: 'CLT002', invoiceDate: '2026-03-10', dueDate: '' });
  const invoiceDate = cell(rt, 'Invoices', 1, 'Invoice Date');
  assert.equal(dayKey(invoiceDate), '2026-03-10');
  assert.equal(dayKey(cell(rt, 'Invoices', 1, 'Due Date')), '2026-03-25', 'Net 15');
  assert.equal(invoiceDate.getTime(), Date.UTC(2026, 2, 10, 4), 'midnight in New York (EDT)');

  invoice(rt, { invoiceDate: '' });
  assert.equal(dayKey(cell(rt, 'Invoices', 2, 'Invoice Date')), dayKey(new Date()), 'the invoice date defaults to today');
});

test('dates also come out right in a time zone east of UTC (day keys, recurring schedule and ageing use the sheet zone)', () => {
  const zone = 'Pacific/Auckland';
  const rt = createAddonRuntime(SRC, { timeZone: zone });
  rt.call('saveMoneySettings', { currencyCode: 'USD', taxPresetId: 'none' });
  rt.call('setupInvoiceSheets');
  const result = rt.callFromClient('createInvoice', { clientId: 'CLT002', invoiceDate: '2026-03-10', items: [{ itemId: 'ITM001', quantity: 1 }] });
  assert.equal(result.success, true, result.error);
  assert.equal(dayKey(cell(rt, 'Invoices', 1, 'Invoice Date'), zone), '2026-03-10');
  assert.equal(dayKey(cell(rt, 'Invoices', 1, 'Due Date'), zone), '2026-03-25');
  const listed = rt.callFromClient('getInvoices').invoices[0];
  assert.deepEqual([listed.invoiceDate, listed.dueDate], ['2026-03-10', '2026-03-25']);
  const pdf = rt.callFromClient('generateInvoicePDF', 'INV-001');
  const html = rt.eval(`DriveApp.getFileById('${pdf.fileId}').getBlob().getDataAsString()`);
  assert.ok(html.includes('Mar 10, 2026') && html.includes('Mar 25, 2026'));
});

test('invoice numbers are sequential, follow the prefix setting and are never reused', () => {
  const rt = setUp();
  assert.equal(invoice(rt).invoiceNumber, 'INV-001');
  assert.equal(invoice(rt).invoiceNumber, 'INV-002');
  rt.eval(`SpreadsheetApp.getActive().getSheetByName('Invoices').deleteRow(3)`);
  assert.equal(invoice(rt).invoiceNumber, 'INV-003', 'the deleted INV-002 is not reused');

  rt.setValues('Invoices', [...rt.values('Invoices'), ['INV-041', 'CLT001']]);
  assert.equal(invoice(rt).invoiceNumber, 'INV-042');
  assert.equal(rt.call('saveInvoiceSettings', { ...rt.call('getInvoiceSettings'), invoicePrefix: 'ACME-2026-' }).success, true);
  assert.equal(invoice(rt).invoiceNumber, 'ACME-2026-043');
});

test('currency: a client is invoiced in its own currency, saved on the Clients sheet, and settings reject unknown codes', () => {
  const rt = setUp();
  assert.equal(rt.call('setClientCurrency', 'CLT002', 'eur').success, true);
  assert.equal(cell(rt, 'Clients', 2, 'Currency'), 'EUR');
  const euro = invoice(rt, { clientId: 'CLT002', items: [{ itemId: 'ITM001', quantity: 1 }] });
  assert.match(euro.message, /€150\.00, EUR\)/);
  assert.equal(cell(rt, 'Invoices', 1, 'Currency'), 'EUR');
  assert.equal(rt.call('setClientCurrency', 'CLT002', '').success, true, 'clearing falls back to the document currency');
  assert.match(invoice(rt, { clientId: 'CLT002', items: [{ itemId: 'ITM001', quantity: 1 }] }).message, /\$150\.00, USD\)/);
  assert.match(rt.call('setClientCurrency', 'CLT002', 'ZZZ').error, /Unsupported currency code/);
  assert.match(rt.call('setClientCurrency', 'CLT404', 'EUR').error, /not found/);
  assert.match(rt.call('saveMoneySettings', { currencyCode: 'ZZZ', taxPresetId: 'none' }).error, /Unsupported currency code/);
  assert.match(rt.call('saveMoneySettings', { currencyCode: 'USD', taxPresetId: 'us-sales' }).error, /no fixed rate/);
  assert.match(rt.call('saveMoneySettings', { currencyCode: 'USD', taxPresetId: 'custom', taxRate: 120 }).error, /between 0 and 100/);
});

test('PDF: rendered with business, client, currency, lines, taxes and payments, and saved in a per-user folder', () => {
  const rt = setUp();
  setTax(rt, 'custom', 10, 'line', 'Sales tax');
  rt.call('saveInvoiceSettings', {
    businessName: 'Bright Studio', businessAddress: '1 Main St\nPortland, OR', businessEmail: 'billing@bright.example',
    businessPhone: '555-0199', taxId: 'US-123', invoicePrefix: 'INV-', defaultDueDays: 30,
    paymentInstructions: 'Bank transfer to 12345', footerNote: 'Thanks!',
  });
  invoice(rt, {
    notes: '<script>alert(1)</script> & thanks',
    items: [
      { itemId: 'ITM004', quantity: 3, unitPrice: 19.99, taxRate: 7.25 },
      { itemId: 'ITM003', quantity: 1, unitPrice: 200, taxRate: 10 },
    ],
  });
  assert.equal(rt.call('recordPayment', { invoiceId: 'INV-001', amount: 100, date: '2026-03-12', method: 'Transfer', reference: 'REF-9' }).success, true);
  const first = rt.callFromClient('generateInvoicePDF', 'INV-001');
  assert.equal(first.success, true, first.error);
  assert.match(first.fileUrl, /^https:\/\/drive\.google\.com\//);
  const second = rt.callFromClient('generateInvoicePDF', 'inv-001');
  assert.equal(second.success, true);

  const folders = rt.state.created.filter(entry => entry.type === 'driveFolder');
  const files = rt.state.created.filter(entry => entry.type === 'driveFile');
  assert.deepEqual(folders.map(folder => folder.name), ['InvoiceFlow Invoices'], 'the folder is created once and reused');
  assert.equal(rt.state.properties.user.get('INVOICEFLOW_FOLDER_ID'), folders[0].id, 'the folder id is a user property (each user only sees the files InvoiceFlow created for them)');
  assert.equal(rt.state.properties.document.has('INVOICEFLOW_FOLDER_ID'), false);
  assert.deepEqual(files.map(file => [file.name, file.mimeType]), [
    ['Invoice INV-001 - Acme Corp (example).pdf', 'application/pdf'],
    ['Invoice INV-001 - Acme Corp (example).pdf', 'application/pdf'],
  ]);
  assert.equal(cell(rt, 'Invoices', 1, 'PDF File ID'), files[1].id);
  assert.equal(rt.eval(`DriveApp.getFileById('${files[0].id}').isTrashed()`), true, 'the earlier PDF of the same invoice is moved to the trash');

  const html = rt.eval(`DriveApp.getFileById('${files[1].id}').getBlob().getDataAsString()`);
  for (const text of ['Bright Studio', 'Portland, OR', 'Tax ID: US-123', 'Acme Corp (example)', 'Springfield, IL 62701', 'Widget', 'Sales tax (7.25%)', '$4.35',
    'Sales tax (10%)', '$20.00', '$259.97', '$284.32', 'Paid', '$100.00', 'Balance due', '$184.32', 'PAYMENTS RECEIVED', 'Transfer · REF-9',
    'USD - US Dollar', 'Bank transfer to 12345', 'Mar 10, 2026', 'Apr 9, 2026']) {
    assert.ok(html.includes(text), `PDF contains ${text}`);
  }
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt; &amp; thanks'), 'notes are escaped');
  assert.ok(!html.includes('<script>'));
});

test('email: sends a fresh PDF to the client with MailApp, marks only a draft as Sent and validates the address', () => {
  const rt = setUp();
  rt.call('saveInvoiceSettings', { ...rt.call('getInvoiceSettings'), businessName: 'Bright Studio', businessEmail: 'billing@bright.example' });
  invoice(rt);

  const bad = rt.callFromClient('emailInvoice', 'INV-001', 'not-an-email', '');
  assert.equal(bad.success, false);
  assert.match(bad.error, /not a valid email address/);
  assert.equal(rt.state.emails.length, 0);
  assert.equal(cell(rt, 'Invoices', 1, 'Status'), 'Draft', 'a failed send changes nothing');

  const sent = rt.callFromClient('emailInvoice', 'INV-001', '', '');
  assert.equal(sent.success, true, sent.error);
  assert.equal(rt.state.emails.length, 1);
  const email = rt.state.emails[0];
  assert.deepEqual(
    [email.service, email.to, email.subject, email.attachments, email.name, email.replyTo],
    ['MailApp', 'john@example.com', 'Invoice INV-001 from Bright Studio', 1, 'Bright Studio', 'billing@bright.example']
  );
  assert.match(email.body, /Hello John Smith,[\s\S]*invoice INV-001 for \$59\.97 \(USD\), due on Apr 9, 2026/);
  assert.equal(cell(rt, 'Invoices', 1, 'Status'), 'Sent');
  assert.equal(Object.prototype.toString.call(cell(rt, 'Invoices', 1, 'Email Sent Date')), '[object Date]');

  rt.callFromClient('recordFullPayment', 'INV-001', '', '');
  rt.callFromClient('emailInvoice', 'INV-001', 'accounts@example.com', 'Copy for your records');
  assert.equal(rt.state.emails[1].body, 'Copy for your records');
  assert.equal(cell(rt, 'Invoices', 1, 'Status'), 'Paid', 'emailing a paid invoice keeps it Paid');

  const noQuota = setUp({ mailQuota: 0 });
  invoice(noQuota);
  assert.match(noQuota.callFromClient('emailInvoice', 'INV-001', '', '').error, /daily email limit/);
  assert.equal(cell(noQuota, 'Invoices', 1, 'Status'), 'Draft');
});

test('payments: partial and full payments are recorded in the ledger and the invoice is recalculated from them', () => {
  const rt = setUp();
  invoice(rt, { items: [{ itemId: 'ITM001', quantity: 4 }] });
  const statusOf = () => ['Status', 'Paid Amount', 'Balance', 'Paid Date'].map(name => cell(rt, 'Invoices', 1, name));

  const partial = rt.callFromClient('recordPayment', { invoiceId: 'INV-001', amount: '250.5', date: '2026-03-12', method: '=HYPERLINK("x")', reference: 'R1' });
  assert.equal(partial.success, true, partial.error);
  assert.match(partial.message, /Recorded \$250\.50 against INV-001\. Outstanding is now \$349\.50/);
  assert.deepEqual(statusOf(), ['Partly Paid', 250.5, 349.5, '']);
  const payment = rt.values('Payments')[1];
  assert.deepEqual([payment[0], payment[1], payment[3], payment[4], payment[6]], ['PAY-0001', 'INV-001', 250.5, 'USD', 'R1']);
  assert.equal(dayKey(payment[2]), '2026-03-12', 'the payment date is the chosen day in the spreadsheet time zone');
  assert.equal(payment[5], '=HYPERLINK("x")', 'the method is kept as typed');
  assert.equal(rt.eval(`SpreadsheetApp.getActive().getSheetByName('Payments').getRange('F2').getFormula()`), '', 'but it is text, not a formula');

  assert.match(rt.callFromClient('recordPayment', { invoiceId: 'INV-001', amount: 400 }).error, /more than the \$349\.50 outstanding/);
  assert.match(rt.callFromClient('recordPayment', { invoiceId: 'INV-001', amount: 0 }).error, /greater than zero/);
  assert.match(rt.callFromClient('recordPayment', { invoiceId: 'INV-001', amount: 5, date: '2026-13-40' }).error, /payment date/);
  assert.match(rt.callFromClient('recordPayment', { invoiceId: 'INV-404', amount: 5 }).error, /INV-404 was not found/);

  const history = rt.callFromClient('getInvoicePayments', 'INV-001');
  assert.deepEqual([history.paidText, history.outstandingText, history.payments.length, history.payments[0].date], ['$250.50', '$349.50', 1, '2026-03-12']);

  const settled = rt.callFromClient('recordFullPayment', 'INV-001', '', '');
  assert.equal(settled.fullySettled, true);
  const row = statusOf();
  assert.deepEqual(row.slice(0, 3), ['Paid', 600, 0]);
  assert.equal(dayKey(row[3]), dayKey(new Date()));
  assert.equal(rt.values('Payments')[2][0], 'PAY-0002');
  assert.match(rt.callFromClient('recordFullPayment', 'INV-001', '', '').error, /nothing outstanding/);

  // Changing the status: Paid goes through the ledger, Partly Paid and statuses of an invoice with payments are refused
  assert.match(rt.callFromClient('updateInvoiceStatus', 'INV-001', 'Sent').error, /has recorded payments/);
  assert.match(rt.callFromClient('updateInvoiceStatus', 'INV-001', 'Partly Paid').error, /record a payment/);
  assert.match(rt.callFromClient('updateInvoiceStatus', 'INV-001', 'Lost').error, /Unknown status/);
  assert.match(rt.callFromClient('updateInvoiceStatus', 'INV-999', 'Sent').error, /INV-999 was not found/);
  invoice(rt);
  assert.equal(rt.callFromClient('updateInvoiceStatus', 'INV-002', 'Cancelled').success, true);
  assert.match(rt.callFromClient('recordPayment', { invoiceId: 'INV-002', amount: 5 }).error, /is cancelled/);
  assert.equal(rt.callFromClient('updateInvoiceStatus', 'INV-002', 'Draft').success, true);
  assert.equal(rt.callFromClient('updateInvoiceStatus', 'INV-002', 'Paid').success, true, 'Paid records the full payment');
  assert.equal(cell(rt, 'Invoices', 2, 'Balance'), 0);
});

test('invoice list: newest first, client names, overdue detection and a summary per currency', () => {
  const rt = setUp();
  rt.call('setClientCurrency', 'CLT002', 'EUR');
  invoice(rt, { invoiceDate: '2026-01-05', dueDate: '2026-01-31' });
  invoice(rt, { clientId: 'CLT002', invoiceDate: '2026-02-01', dueDate: '2099-01-01', items: [{ itemId: 'ITM001', quantity: 2 }] });
  invoice(rt, { invoiceDate: '2026-01-20', dueDate: '2026-02-20', items: [{ itemId: 'ITM001', quantity: 1 }] });
  rt.callFromClient('recordFullPayment', 'INV-003', '', '');

  const result = rt.callFromClient('getInvoices');
  assert.ok(result, 'plain JSON');
  assert.deepEqual(result.invoices.map(i => [i.invoiceNumber, i.clientName, i.currency, i.isOverdue, i.balance]), [
    ['INV-002', 'Tech Solutions Inc (example)', 'EUR', false, 300],
    ['INV-003', 'Acme Corp (example)', 'USD', false, 0],
    ['INV-001', 'Acme Corp (example)', 'USD', true, 59.97],
  ]);
  assert.deepEqual(result.summary, [
    { currency: 'EUR', outstandingText: '€300.00', outstandingCount: 1, overdueText: '€0.00', overdueCount: 0 },
    { currency: 'USD', outstandingText: '$59.97', outstandingCount: 1, overdueText: '$59.97', overdueCount: 1 },
  ]);
});

test('ageing buckets what is owed by days past due, per currency, and the conversion sheet uses GOOGLEFINANCE', () => {
  const rt = setUp();
  rt.call('setClientCurrency', 'CLT002', 'EUR');
  const today = dayKey(new Date());
  const create = (clientId, dueDays) => invoice(rt, { clientId, invoiceDate: addDays(today, dueDays - 1), dueDate: addDays(today, dueDays), items: [{ itemId: 'ITM001', quantity: 1 }] });
  create('CLT001', 5);
  create('CLT001', -10);
  create('CLT001', -45);
  create('CLT002', -100);
  rt.callFromClient('updateInvoiceStatus', 'INV-004', 'Cancelled');
  create('CLT002', -70);

  const report = rt.callFromClient('getAgeingReport');
  assert.equal(report.success, true, report.error);
  assert.deepEqual(report.currencies.map(c => [c.currencyCode, c.outstandingText]), [['EUR', '€150.00'], ['USD', '$450.00']]);
  assert.deepEqual(report.currencies[1].buckets.map(b => [b.name, b.count]), [['Current', 1], ['1-30', 1], ['31-60', 1], ['61-90', 0], ['90+', 0]]);
  assert.deepEqual(report.currencies[0].buckets.map(b => [b.name, b.count]), [['Current', 0], ['1-30', 0], ['31-60', 0], ['61-90', 1], ['90+', 0]], 'the cancelled invoice is not counted');

  const conversion = rt.callFromClient('writeOutstandingConversion', 'GBP');
  assert.equal(conversion.success, true, conversion.error);
  const sheet = rt.values('Outstanding (converted)');
  assert.deepEqual(sheet.slice(2, 4), [['EUR', 150], ['USD', 450]]);
  assert.ok(rt.eval(`SpreadsheetApp.getActive().getSheetByName('Outstanding (converted)').getRange('B7').getFormula()`).includes('GOOGLEFINANCE("CURRENCY:EURGBP")'));
  assert.match(rt.callFromClient('writeOutstandingConversion', 'ZZZ').error, /Unsupported currency/);

  rt.open('FULL');
  rt.call('showAgeingSummary');
  assert.match(rt.state.alerts.at(-1).prompt, /EUR [^\n]*€150\.00 outstanding[\s\S]*USD [^\n]*\$450\.00 outstanding[\s\S]*never totalled together/);
});

test('recurring invoices: issued once per date, advance the schedule, and are reported when they cannot be billed', () => {
  const rt = setUp();
  const today = dayKey(new Date());
  const start = addDays(today, -65);
  const date = key => midnight(rt, key);
  const hdr = header(rt, 'Recurring Invoices');
  const row = values => hdr.map(name => (name in values ? values[name] : ''));
  rt.setValues('Recurring Invoices', [
    hdr,
    row({ 'Recurring ID': 'REC-1', 'Client ID': 'CLT001', Description: 'Retainer', Frequency: 'Monthly', 'Start Date': date(start), Active: 'Yes', 'Line Items': 'Retainer | 1 | 500 | \nHosting | 2 | 12.5' }),
    row({ 'Recurring ID': 'REC-2', 'Client ID': 'CLT002', Frequency: 'Weekly', 'Start Date': date(addDays(today, 10)), Active: 'Yes', 'Line Items': 'Later | 1 | 5' }),
    row({ 'Recurring ID': 'REC-3', 'Client ID': 'CLT001', Frequency: 'Monthly', 'Start Date': date(start), Active: 'Yes', 'Line Items': 'broken line' }),
    row({ 'Recurring ID': 'REC-4', 'Client ID': 'CLT001', Frequency: 'Monthly', 'Start Date': date(start), Active: 'No', 'Line Items': 'Paused | 1 | 5' }),
    row({ 'Recurring ID': 'REC-5', 'Client ID': 'CLT404', Frequency: 'Monthly', 'Start Date': date(start), Active: 'Yes', 'Due In (days)': 0, 'Line Items': 'Orphan | 1 | 5' }),
  ]);
  const listed = rt.callFromClient('getRecurringDefinitions');
  assert.equal(listed.success, true);
  assert.deepEqual(listed.definitions.map(d => [d.recurringId, d.nextIssueDate, d.active]), [
    ['REC-1', 'not set', 'Yes'], ['REC-2', 'not set', 'Yes'], ['REC-3', 'not set', 'Yes'], ['REC-4', 'not set', 'No'], ['REC-5', 'not set', 'Yes'],
  ]);

  const run = rt.callFromClient('generateRecurringInvoices');
  assert.equal(run.success, true, run.error);
  assert.equal(run.created.length, 3, 'a monthly invoice dated 65 days ago, 35 days ago and 5 days ago (or the same months)');
  assert.ok(run.created.every(c => c.recurringId === 'REC-1'));
  assert.ok(run.problems.some(p => /^REC-3: line 1 is not in the form/.test(p)));
  assert.ok(run.problems.some(p => /^REC-5 \(.*\): Client "CLT404" was not found/.test(p)));
  assert.ok(run.skipped.includes('REC-4: not active'));
  const invoices = rt.values('Invoices').slice(1);
  assert.equal(invoices.length, 3);
  const first = JSON.parse(invoices[0][column(rt, 'Invoices', 'Line Items')]);
  assert.deepEqual(first.map(line => [line.name, line.quantity, line.unitPrice]), [['Retainer', 1, 500], ['Hosting', 2, 12.5]]);
  assert.equal(invoices[0][column(rt, 'Invoices', 'Recurring ID')], 'REC-1');
  assert.equal(dayKey(invoices[0][column(rt, 'Invoices', 'Invoice Date')]), start, 'issued on the scheduled day in the spreadsheet time zone');
  assert.equal(dayKey(invoices[0][column(rt, 'Invoices', 'Due Date')]), addDays(start, 30), 'due date from the client\'s Net 30');
  const next = dayKey(cell(rt, 'Recurring Invoices', 1, 'Next Issue Date'));
  assert.ok(next > today, `the next issue date ${next} is in the future`);
  assert.equal(cell(rt, 'Recurring Invoices', 1, 'Last Invoice ID'), run.created.at(-1).invoiceId);

  const again = rt.callFromClient('generateRecurringInvoices');
  assert.equal(again.created.length, 0, 'running it twice issues nothing twice');
  assert.equal(rt.values('Invoices').length, 4);
});

test('recurring invoices cannot be duplicated even when the schedule cell was not advanced', () => {
  const rt = setUp();
  const today = dayKey(new Date());
  const hdr = header(rt, 'Recurring Invoices');
  const startDate = midnight(rt, addDays(today, -1));
  rt.setValues('Recurring Invoices', [hdr, hdr.map(name => ({ 'Recurring ID': 'REC-1', 'Client ID': 'CLT001', Frequency: 'Yearly', 'Start Date': startDate, Active: 'Yes', 'Line Items': 'Fee | 1 | 10', 'Due In (days)': 0 })[name] ?? '')]);
  assert.equal(rt.callFromClient('generateRecurringInvoices').created.length, 1);
  const invoicedDue = dayKey(cell(rt, 'Invoices', 1, 'Due Date'));
  assert.equal(invoicedDue, addDays(today, -1), 'an explicit "Due In (days)" of 0 is due on the issue date');
  // Put the schedule back to the issued date, as if the run had been interrupted after writing the invoice
  rt.setValues('Recurring Invoices', [hdr, hdr.map(name => ({ 'Recurring ID': 'REC-1', 'Client ID': 'CLT001', Frequency: 'Yearly', 'Start Date': startDate, 'Next Issue Date': startDate, Active: 'Yes', 'Line Items': 'Fee | 1 | 10', 'Due In (days)': 0 })[name] ?? '')]);
  const run = rt.callFromClient('generateRecurringInvoices');
  assert.equal(run.created.length, 0);
  assert.match(run.skipped[0], /was already issued as INV-001/);
  assert.equal(rt.values('Invoices').length, 2);
});

test('the sheet\'s own data is escaped or neutralised: notes that look like formulas are stored as text', () => {
  const rt = setUp();
  const result = invoice(rt, { notes: '=HYPERLINK("http://evil.example","pay here")' });
  assert.equal(result.success, true, result.error);
  assert.equal(cell(rt, 'Invoices', 1, 'Notes'), '=HYPERLINK("http://evil.example","pay here")', 'the text is kept as typed');
  assert.equal(rt.eval(`SpreadsheetApp.getActive().getSheetByName('Invoices').getRange('R2').getFormula()`), '', 'but it is not a formula');
});

test('settings are validated and saved; missing sheets and Quick Invoice explain what to do', () => {
  const rt = createAddonRuntime(SRC, { timeZone: TIME_ZONE });
  const base = rt.call('getInvoiceSettings');
  assert.equal(base.invoicePrefix, 'INV-');
  assert.match(rt.call('saveInvoiceSettings', { ...base, businessEmail: 'nope' }).error, /valid business email/);
  assert.match(rt.call('saveInvoiceSettings', { ...base, invoicePrefix: 'INV2026' }).error, /must not end with a digit/);
  assert.match(rt.call('saveInvoiceSettings', { ...base, defaultDueDays: 400 }).error, /0 to 365/);
  assert.equal(rt.callFromClient('saveInvoiceSettings', { ...base, businessName: 'Bright', defaultDueDays: '14' }).success, true);
  assert.deepEqual([rt.call('getInvoiceSettings').businessName, rt.call('getInvoiceSettings').defaultDueDays], ['Bright', 14]);

  assert.match(rt.callFromClient('getClients').error, /Clients sheet was not found.*Setup Sheets/);
  assert.match(rt.callFromClient('createInvoice', { clientId: 'CLT001', items: [] }).error, /Setup Sheets/);
  assert.match(rt.callFromClient('generateInvoicePDF', 'INV-001').error, /Invoices sheet was not found/);
  assert.match(rt.callFromClient('recordPayment', { invoiceId: 'INV-001', amount: 1 }).error, /Payments sheet not found/);
  assert.match(rt.callFromClient('getAgeingReport').error, /Invoices sheet not found/);
  assert.match(rt.callFromClient('generateRecurringInvoices').error, /Recurring Invoices sheet not found/);
  assert.deepEqual(rt.callFromClient('getSidebarData').missingSheets, ['Clients', 'Items', 'Invoices', 'Payments', 'Recurring Invoices']);

  rt.call('createQuickInvoice');
  assert.match(rt.state.alerts.at(-1).prompt, /Click a client's row in the Clients sheet/);
  rt.call('setupInvoiceSheets');
  rt.select('Clients!B3');
  rt.call('createQuickInvoice');
  assert.equal(rt.lastUi().type, 'sidebar');
  assert.match(rt.lastUi().html, /data-client-id="CLT002"/);
});

test('Help and Invoice Settings open as dialogs with real content, and the menu has no template feature', () => {
  const rt = createAddonRuntime(SRC);
  rt.call('showHelp');
  assert.equal(rt.lastUi().type, 'modal');
  assert.equal(rt.lastUi().title, 'InvoiceFlow Help');
  assert.match(rt.lastUi().html, /Setup Sheets[\s\S]*Create invoice[\s\S]*Settle in full[\s\S]*Recurring invoices/);
  rt.call('openSettings');
  assert.equal(rt.lastUi().title, 'Invoice Settings');
  assert.match(rt.lastUi().html, /Business name[\s\S]*Invoice number prefix[\s\S]*Payment instructions/);
  assert.doesNotMatch(rt.lastUi().html, /<\?/);
  rt.call('onOpen', rt.openEvent());
  assert.deepEqual(rt.menuItems().map(item => item.caption), [
    'Open InvoiceFlow', 'Quick Invoice for Selected Client', 'Generate Due Recurring Invoices', 'Ageing Summary', 'Invoice Settings', 'Setup Sheets', 'Help',
  ]);
});
