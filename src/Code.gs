/**
 * InvoiceFlow - A Google Sheets add-on for creating and managing professional invoices
 * Author: Isreal Oyarinde
 */

// Configuration
const CONFIG = {
  INVOICES_FOLDER_NAME: 'InvoiceFlow Invoices',
  CLIENTS_SHEET_NAME: 'Clients',
  ITEMS_SHEET_NAME: 'Items',
  INVOICES_SHEET_NAME: 'Invoices',
  PAYMENTS_SHEET_NAME: 'Payments',
  RECURRING_SHEET_NAME: 'Recurring Invoices',
  CONVERSION_SHEET_NAME: 'Outstanding (converted)'
};

// Column layout of the Invoices sheet. 'Line Items' stores the JSON line-item
// detail so a real PDF can be rebuilt from the record later. 'Currency' is per
// invoice because it is inherited from the client, so one spreadsheet can hold
// invoices in several currencies without their totals ever being added together.
const INVOICE_HEADERS = [
  'Invoice ID', 'Client ID', 'Currency', 'Invoice Date', 'Due Date', 'Status',
  'Subtotal', 'Tax Label', 'Tax Rate', 'Tax Basis', 'Tax Amount', 'Total Amount',
  'Paid Amount', 'Balance', 'PDF File ID', 'Email Sent Date', 'Paid Date',
  'Notes', 'Recurring ID', 'Line Items'
];

const CLIENT_HEADERS = [
  'Client ID', 'Company Name', 'Contact Name', 'Email', 'Phone',
  'Address Line 1', 'Address Line 2', 'City', 'State', 'ZIP', 'Country',
  'Currency', 'Payment Terms', 'Notes', 'Created Date'
];

const ITEM_HEADERS = [
  'Item ID', 'Item Name', 'Description', 'Unit Price', 'Unit',
  'Category', 'Tax Rate', 'Active', 'Created Date'
];

const REQUIRED_INVOICE_COLUMNS = ['Invoice ID', 'Client ID', 'Invoice Date', 'Due Date', 'Status', 'Subtotal', 'Tax Amount', 'Total Amount'];

// 'Partly Paid' and 'Paid' are set by recording payments; the others by sending or cancelling.
const INVOICE_STATUSES = ['Draft', 'Sent', 'Partly Paid', 'Paid', 'Cancelled'];
const MAX_INVOICE_LINES = 100;
const RECENT_INVOICE_LIMIT = 50;

const SETTINGS_PROPERTY = 'INVOICEFLOW_SETTINGS';
const COUNTER_PROPERTY = 'INVOICEFLOW_LAST_INVOICE_NUMBER';
const FOLDER_PROPERTY = 'INVOICEFLOW_FOLDER_ID';
const DEFAULT_SETTINGS = {
  businessName: '',
  businessAddress: '',
  businessEmail: '',
  businessPhone: '',
  taxId: '',
  invoicePrefix: 'INV-',
  defaultDueDays: 30,
  paymentInstructions: '',
  footerNote: 'Thank you for your business!'
};
const EMAIL_PATTERN = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/;

/**
 * Creates menu when add-on is installed
 */
function onInstall(e) {
  onOpen(e);
}

/**
 * Creates the add-on menu. It only adds menu items, so it also works in AuthMode.NONE.
 */
function onOpen(e) {
  SpreadsheetApp.getUi()
    .createAddonMenu()
    .addItem('Open InvoiceFlow', 'openSidebar')
    .addItem('Quick Invoice for Selected Client', 'createQuickInvoice')
    .addSeparator()
    .addItem('Generate Due Recurring Invoices', 'runRecurringInvoices')
    .addItem('Ageing Summary', 'showAgeingSummary')
    .addSeparator()
    .addItem('Invoice Settings', 'openSettings')
    .addItem('Setup Sheets', 'setupDataSheets')
    .addItem('Help', 'showHelp')
    .addToUi();
}

/**
 * Opens the InvoiceFlow sidebar
 */
function openSidebar() {
  showSidebar_('');
}

/**
 * Opens the sidebar with the client of the selected row of the Clients sheet already chosen.
 */
function createQuickInvoice() {
  const ui = SpreadsheetApp.getUi();
  const sheet = SpreadsheetApp.getActiveSheet();
  let clientId = '';
  if (sheet.getName() === CONFIG.CLIENTS_SHEET_NAME && sheet.getLastRow() > 1) {
    const row = sheet.getActiveRange().getRow();
    const idColumn = headerMap_(sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]).clientid;
    if (row > 1 && idColumn !== undefined) clientId = cellText_(sheet.getRange(row, idColumn + 1).getValue());
  }
  if (!clientId) {
    ui.alert('Quick Invoice', 'Click a client\'s row in the Clients sheet, then choose Quick Invoice for Selected Client again. The invoice form opens with that client selected.', ui.ButtonSet.OK);
    return;
  }
  showSidebar_(clientId);
}

function showSidebar_(clientId) {
  const template = HtmlService.createTemplateFromFile('sidebar');
  template.preselectedClientId = clientId;
  SpreadsheetApp.getUi().showSidebar(template.evaluate().setTitle('InvoiceFlow'));
}

/**
 * Shows the help dialog
 */
function showHelp() {
  const html = HtmlService.createTemplateFromFile('help').evaluate().setWidth(480).setHeight(600);
  SpreadsheetApp.getUi().showModalDialog(html, 'InvoiceFlow Help');
}

function openSettings() {
  const html = HtmlService.createTemplateFromFile('settings').evaluate().setWidth(460).setHeight(620);
  SpreadsheetApp.getUi().showModalDialog(html, 'Invoice Settings');
}

/**
 * Helper function to include HTML files
 */
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

/**
 * Returns the spreadsheet UI, or null when there is no UI context
 * (installable triggers, API executions). Callers must treat null as
 * "cannot ask the user".
 */
function getUiSafe_() {
  try {
    return SpreadsheetApp.getUi();
  } catch (e) {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

/**
 * Menu: creates the data sheets that are missing. Existing sheets and their data are never
 * changed (columns added by a newer version are appended at the end of the header row).
 */
function setupDataSheets() {
  const ui = SpreadsheetApp.getUi();
  const result = setupInvoiceSheets();
  ui.alert(result.success ? 'Setup complete' : 'Setup Error', result.success ? result.message : result.error, ui.ButtonSet.OK);
  return result;
}

/** Sidebar: same as Setup Sheets, without the alert. */
function setupInvoiceSheets() {
  try {
    return withDocumentLock_(() => {
      const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
      const now = new Date();
      const notes = [
        ensureSheet_(spreadsheet, CONFIG.CLIENTS_SHEET_NAME, CLIENT_HEADERS, exampleClients_(now), setupClientsSheet),
        ensureSheet_(spreadsheet, CONFIG.ITEMS_SHEET_NAME, ITEM_HEADERS, exampleItems_(now), setupItemsSheet),
        ensureSheet_(spreadsheet, CONFIG.INVOICES_SHEET_NAME, INVOICE_HEADERS, [], setupInvoicesSheet),
        ensureSheet_(spreadsheet, CONFIG.PAYMENTS_SHEET_NAME, PAYMENT_HEADERS, [], setupPaymentsSheet),
        ensureSheet_(spreadsheet, CONFIG.RECURRING_SHEET_NAME, RECURRING_HEADERS, [], setupRecurringSheet)
      ];
      return { success: true, message: notes.join(' ') };
    });
  } catch (error) {
    console.error('Setup failed:', error);
    return { success: false, error: 'Could not set up the sheets: ' + error.message };
  }
}

/**
 * Creates a sheet with headers and example rows when it is missing or empty. An existing sheet
 * with content is kept as it is; only header columns it lacks are added after its last column.
 */
function ensureSheet_(spreadsheet, name, headers, exampleRows, formatSheet) {
  let sheet = spreadsheet.getSheetByName(name);
  if (sheet && sheet.getLastRow() > 0) {
    const added = addMissingHeaders_(sheet, headers);
    return 'Kept your existing ' + name + ' sheet' + (added.length ? ' (added the column' + (added.length === 1 ? '' : 's') + ' ' + added.join(', ') + ')' : '') + '.';
  }
  if (!sheet) sheet = spreadsheet.insertSheet(name);
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#e6f4ea');
  sheet.setFrozenRows(1);
  if (exampleRows.length) sheet.getRange(2, 1, exampleRows.length, headers.length).setValues(exampleRows);
  formatSheet(sheet);
  sheet.autoResizeColumns(1, headers.length);
  return 'Created the ' + name + ' sheet' + (exampleRows.length ? ' with ' + exampleRows.length + ' example rows.' : '.');
}

/** Appends the headers an older sheet lacks after its last column; returns the names added. */
function addMissingHeaders_(sheet, headers) {
  const lastColumn = Math.max(sheet.getLastColumn(), 1);
  const existing = headerMap_(sheet.getRange(1, 1, 1, lastColumn).getValues()[0]);
  const missing = headers.filter(header => existing[normalizeHeader_(header)] === undefined);
  if (missing.length) {
    sheet.getRange(1, lastColumn + 1, 1, missing.length).setValues([missing]).setFontWeight('bold').setBackground('#e6f4ea');
  }
  return missing;
}

function exampleClients_(now) {
  const code = getSelectedCurrency().code;
  const rows = [
    { 'Client ID': 'CLT001', 'Company Name': 'Acme Corp (example)', 'Contact Name': 'John Smith', 'Email': 'john@example.com', 'Phone': '555-0123',
      'Address Line 1': '123 Business St', 'Address Line 2': 'Suite 100', 'City': 'Springfield', 'State': 'IL', 'ZIP': '62701', 'Country': 'USA',
      'Currency': code, 'Payment Terms': 'Net 30', 'Notes': 'Example client - replace or delete', 'Created Date': now },
    { 'Client ID': 'CLT002', 'Company Name': 'Tech Solutions Inc (example)', 'Contact Name': 'Jane Doe', 'Email': 'jane@example.com', 'Phone': '555-0456',
      'Address Line 1': '456 Tech Ave', 'Address Line 2': '', 'City': 'Austin', 'State': 'TX', 'ZIP': '73301', 'Country': 'USA',
      'Currency': code, 'Payment Terms': 'Net 15', 'Notes': 'Example client - replace or delete', 'Created Date': now }
  ];
  return rows.map(row => CLIENT_HEADERS.map(header => row[header]));
}

function exampleItems_(now) {
  return [
    ['ITM001', 'Consulting Hours', 'Example item - professional consulting services', 150, 'hour', 'Services', 0, 'Yes', now],
    ['ITM002', 'Website Development', 'Example item - custom website development', 5000, 'project', 'Development', 0, 'Yes', now],
    ['ITM003', 'Monthly Maintenance', 'Example item - website maintenance and updates', 200, 'month', 'Services', 0, 'Yes', now]
  ];
}

/** Clients sheet: notes, a currency dropdown (a client is always invoiced in a currency the add-on knows). */
function setupClientsSheet(sheet) {
  const rows = Math.max(sheet.getMaxRows() - 1, 1);
  sheet.getRange(1, CLIENT_HEADERS.indexOf('Client ID') + 1).setNote('Unique ID, e.g. CLT003. Clients without an ID are not listed in the sidebar.');
  sheet.getRange(1, CLIENT_HEADERS.indexOf('Payment Terms') + 1).setNote('For example "Net 30" (due 30 days after the invoice date) or "Due on receipt".');
  sheet.getRange(1, CLIENT_HEADERS.indexOf('Currency') + 1).setNote('The currency this client is invoiced in. Leave empty to use the document currency.');
  const codes = getCurrencies().map(c => c.code);
  const rule = SpreadsheetApp.newDataValidation()
    .requireValueInList(codes, true)
    .setAllowInvalid(false)
    .setHelpText('Pick the currency this client is invoiced in.')
    .build();
  sheet.getRange(2, CLIENT_HEADERS.indexOf('Currency') + 1, rows, 1).setDataValidation(rule);
  sheet.getRange(2, CLIENT_HEADERS.indexOf('Created Date') + 1, rows, 1).setNumberFormat('yyyy-mm-dd');
}

/** Items sheet: notes, number formats and an Active dropdown. */
function setupItemsSheet(sheet) {
  const rows = Math.max(sheet.getMaxRows() - 1, 1);
  sheet.getRange(1, ITEM_HEADERS.indexOf('Tax Rate') + 1).setNote('Tax rate in percent, e.g. 7.5 for 7.5%. Used when the document tax is set to "per line"; leave empty to use the document rate.');
  sheet.getRange(1, ITEM_HEADERS.indexOf('Active') + 1).setNote('Yes to offer the item in the sidebar, No to hide it.');
  sheet.getRange(2, ITEM_HEADERS.indexOf('Unit Price') + 1, rows, 1).setNumberFormat('#,##0.00');
  sheet.getRange(2, ITEM_HEADERS.indexOf('Active') + 1, rows, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['Yes', 'No'], true).build());
  sheet.getRange(2, ITEM_HEADERS.indexOf('Created Date') + 1, rows, 1).setNumberFormat('yyyy-mm-dd');
}

/** Invoices sheet: date formats and a status dropdown. Money formats are set per row (each row has its own currency). */
function setupInvoicesSheet(sheet) {
  const rows = Math.max(sheet.getMaxRows() - 1, 1);
  ['Invoice Date', 'Due Date', 'Paid Date'].forEach(name => {
    sheet.getRange(2, INVOICE_HEADERS.indexOf(name) + 1, rows, 1).setNumberFormat('yyyy-mm-dd');
  });
  sheet.getRange(2, INVOICE_HEADERS.indexOf('Email Sent Date') + 1, rows, 1).setNumberFormat('yyyy-mm-dd hh:mm');
  sheet.getRange(2, INVOICE_HEADERS.indexOf('Status') + 1, rows, 1)
    .setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(INVOICE_STATUSES, true).setAllowInvalid(false).build());
}

// ---------------------------------------------------------------------------
// Sidebar data
// ---------------------------------------------------------------------------

/** Everything the sidebar needs when it opens, as plain data. */
function getSidebarData() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  const names = [CONFIG.CLIENTS_SHEET_NAME, CONFIG.ITEMS_SHEET_NAME, CONFIG.INVOICES_SHEET_NAME, CONFIG.PAYMENTS_SHEET_NAME, CONFIG.RECURRING_SHEET_NAME];
  return {
    missingSheets: names.filter(name => !spreadsheet.getSheetByName(name)),
    today: todayKey_(spreadsheet.getSpreadsheetTimeZone()),
    defaultDueDays: getInvoiceSettings().defaultDueDays,
    money: getMoneySettings(),
    clients: getClients(),
    items: getItems(),
    invoices: getInvoices()
  };
}

/**
 * Gets all clients from the Clients sheet as plain objects.
 */
function getClients() {
  try {
    const settings = getInvoiceSettings();
    const table = readTable_(CONFIG.CLIENTS_SHEET_NAME, ['Client ID', 'Company Name']);
    const clients = [];
    const withoutId = [];
    table.rows.forEach((row, i) => {
      const id = cellText_(row[table.index.clientid]);
      const company = cellText_(row[table.index.companyname]);
      if (!id && !company) return;
      if (!id) {
        withoutId.push(i + 2);
        return;
      }
      clients.push(clientFromRow_(table, row, settings));
    });
    const warnings = withoutId.length ? ['Clients without a Client ID are not listed (row ' + withoutId.join(', ') + '). Add an ID such as CLT003.'] : [];
    return { success: true, clients: clients, warnings: warnings };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

function clientFromRow_(table, row, settings) {
  const value = key => (table.index[key] === undefined ? '' : cellText_(row[table.index[key]]));
  const cityLine = [value('city'), [value('state'), value('zip')].filter(String).join(' ')].filter(String).join(', ');
  const paymentTerms = value('paymentterms');
  const currency = value('currency').toUpperCase();
  return {
    id: value('clientid'),
    companyName: value('companyname') || value('clientid'),
    contactName: value('contactname'),
    email: value('email'),
    phone: value('phone'),
    addressLines: [value('addressline1'), value('addressline2'), cityLine, value('country')].filter(String),
    paymentTerms: paymentTerms,
    dueDays: dueDaysFromTerms_(paymentTerms, settings.defaultDueDays),
    currency: currency,
    currencySupported: !currency || isKnownCurrency_(currency)
  };
}

/** "Net 30" -> 30, "Due on receipt" -> 0, "45 days" -> 45; anything else uses the default. */
function dueDaysFromTerms_(terms, defaultDays) {
  const text = String(terms || '').toLowerCase();
  const days = /net\s*(\d+)/.exec(text) || /(\d+)\s*days?/.exec(text);
  if (days) return Math.min(Number(days[1]), 365);
  if (/receipt|immediate|cod|upon/.test(text)) return 0;
  return defaultDays;
}

/**
 * Gets all active items from the Items sheet. taxRate is null when the Tax Rate cell is empty.
 */
function getItems() {
  try {
    const table = readTable_(CONFIG.ITEMS_SHEET_NAME, ['Item Name', 'Unit Price']);
    const items = [];
    const invalid = [];
    table.rows.forEach((row, i) => {
      const value = key => (table.index[key] === undefined ? '' : row[table.index[key]]);
      const name = cellText_(value('itemname'));
      if (!name || !isActive_(value('active'))) return;
      const unitPrice = parseNumber_(value('unitprice'));
      const display = table.index.taxrate === undefined ? '' : table.display[i][table.index.taxrate];
      const rateCell = value('taxrate');
      const blankRate = cellText_(rateCell) === '';
      const taxRate = blankRate ? null : (/%\s*$/.test(display) ? parseNumber_(display) : parseNumber_(rateCell));
      if (unitPrice === null || unitPrice < 0 || (!blankRate && (taxRate === null || taxRate < 0 || taxRate > 100))) {
        invalid.push(i + 2);
        return;
      }
      items.push({
        id: cellText_(value('itemid')) || name,
        name: name,
        description: cellText_(value('description')),
        unitPrice: unitPrice,
        unit: cellText_(value('unit')),
        category: cellText_(value('category')),
        taxRate: taxRate
      });
    });
    const warnings = invalid.length ? ['Items with an invalid Unit Price or Tax Rate are not listed (row ' + invalid.join(', ') + ').'] : [];
    return { success: true, items: items, warnings: warnings };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

function isActive_(value) {
  if (value === false) return false;
  return !/^(no|n|false|inactive|0)$/i.test(cellText_(value));
}

// ---------------------------------------------------------------------------
// Currency and tax settings (the currency and tax modules are in Currency.gs and Tax.gs)
// ---------------------------------------------------------------------------

/**
 * Currency and tax configuration for the sidebar, in one call.
 */
function getMoneySettings() {
  try {
    return {
      success: true,
      currency: getSelectedCurrency(),
      currencies: getCurrencies(),
      tax: getTaxSettings(),
      taxPresets: getTaxPresets(),
      taxDescription: describeTax(getTaxSettings()),
      rateNote: 'Any live conversion uses GOOGLEFINANCE inside the sheet, which lags the market by about 10-20 minutes.'
    };
  } catch (error) {
    return { success: false, error: error.toString() };
  }
}

/**
 * Saves the document currency and the tax configuration together.
 */
function saveMoneySettings(settings) {
  try {
    const input = settings || {};

    if (input.currencyCode) {
      if (!isKnownCurrency_(input.currencyCode)) {
        return { success: false, error: 'Unsupported currency code: ' + input.currencyCode };
      }
      setSelectedCurrency(input.currencyCode);
    }

    const taxResult = setTaxSettings({
      presetId: input.taxPresetId,
      label: input.taxLabel,
      rate: input.taxRate,
      appliesTo: input.taxAppliesTo,
      enabled: input.taxPresetId !== 'none'
    });

    if (!taxResult.success) {
      return { success: false, error: taxResult.error };
    }

    return {
      success: true,
      currency: getSelectedCurrency(),
      tax: taxResult.settings,
      taxDescription: describeTax(taxResult.settings),
      message: 'Currency set to ' + getSelectedCurrency().code + '; tax set to ' + describeTax(taxResult.settings) + '.'
    };
  } catch (error) {
    return { success: false, error: error.toString() };
  }
}

/**
 * Sets one client's invoicing currency on the Clients sheet.
 */
function setClientCurrency(clientId, currencyCode) {
  try {
    const wanted = String(currencyCode || '').trim().toUpperCase();
    if (wanted && !isKnownCurrency_(wanted)) {
      return { success: false, error: 'Unsupported currency code: ' + currencyCode };
    }

    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.CLIENTS_SHEET_NAME);
    if (!sheet) {
      return { success: false, error: 'Clients sheet not found. Please run Setup Sheets first.' };
    }

    const data = sheet.getDataRange().getValues();
    if (data.length < 2) {
      return { success: false, error: 'The Clients sheet has no client rows yet.' };
    }

    const currencyCol = headerIndex_(data[0], 'Currency');
    const idCol = headerIndex_(data[0], 'Client ID');
    if (currencyCol === -1 || idCol === -1) {
      return {
        success: false,
        error: 'The Clients sheet has no "Currency" column. Add one, or re-run Setup Sheets.'
      };
    }

    for (let i = 1; i < data.length; i++) {
      if (cellText_(data[i][idCol]).toLowerCase() === cellText_(clientId).toLowerCase()) {
        sheet.getRange(i + 1, currencyCol + 1).setValue(wanted);
        return {
          success: true,
          message: 'Client ' + clientId + ' will be invoiced in ' +
            (wanted || getSelectedCurrency().code + ' (document default)') + '.'
        };
      }
    }

    return { success: false, error: 'Client ' + clientId + ' was not found on the Clients sheet.' };
  } catch (error) {
    return { success: false, error: error.toString() };
  }
}

function isKnownCurrency_(code) {
  const wanted = String(code || '').trim().toUpperCase();
  return getCurrencies().some(c => c.code === wanted);
}

/**
 * The currency an invoice for this client is issued in: the client's own
 * currency when they have one, otherwise the document default. An unrecognised
 * code is an error rather than a silent fallback - billing someone in the wrong
 * currency because of a typo is worse than refusing.
 */
function resolveClientCurrency_(client) {
  const raw = String((client && client.currency) || '').trim();
  if (!raw) {
    return { success: true, currency: getSelectedCurrency(), inherited: true };
  }
  if (!isKnownCurrency_(raw)) {
    return {
      success: false,
      error: 'Client "' + String((client && client.id) || '') + '" has currency "' +
        raw + '", which InvoiceFlow does not support. Set the Currency column to one of the ' +
        'listed codes, or clear it to use the document currency.'
    };
  }
  return { success: true, currency: getCurrency(raw), inherited: false };
}

/** The currency of a stored invoice row; a row without one uses the document currency. */
function invoiceCurrency_(code) {
  const text = cellText_(code);
  return text ? getCurrency(text) : getSelectedCurrency();
}

// ---------------------------------------------------------------------------
// Invoices
// ---------------------------------------------------------------------------

/**
 * Creates a new invoice. invoiceData: { clientId, items, invoiceDate: 'yyyy-MM-dd', dueDate: 'yyyy-MM-dd'
 * (optional), notes }. Each item is either an active item of the Items sheet ({ itemId, quantity, unitPrice,
 * taxRate }, price and rate default to the sheet) or a custom line ({ description, quantity, unitPrice }),
 * which is what recurring invoices use.
 */
function createInvoice(invoiceData) {
  try {
    const input = invoiceData || {};
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const timeZone = spreadsheet.getSpreadsheetTimeZone();
    const settings = getInvoiceSettings();
    const clientId = cellText_(input.clientId);
    if (!clientId) throw new Error('Choose a client.');

    const clientsResult = getClients();
    if (!clientsResult.success) throw new Error(clientsResult.error);
    const client = clientsResult.clients.filter(c => c.id.toLowerCase() === clientId.toLowerCase())[0];
    if (!client) throw new Error('Client "' + clientId + '" was not found in the Clients sheet.');

    // The invoice is issued and totalled in the client's own currency.
    const currencyResult = resolveClientCurrency_(client);
    if (!currencyResult.success) throw new Error(currencyResult.error);
    const currency = currencyResult.currency;

    // Tax is whatever this document is configured for: label, rate and whether it applies to
    // each line or to the invoice as a whole. Default is no tax.
    const tax = getTaxSettings();
    const lines = invoiceLinesFromInput_(input.items, tax);
    const invoiceDateKey = input.invoiceDate ? dateKeyFromInput_(input.invoiceDate) : todayKey_(timeZone);
    if (!invoiceDateKey) throw new Error('Enter a valid invoice date.');
    const dueDateKey = input.dueDate ? dateKeyFromInput_(input.dueDate) : addDaysToKey_(invoiceDateKey, client.dueDays);
    if (!dueDateKey) throw new Error('Enter a valid due date.');
    if (dueDateKey < invoiceDateKey) throw new Error('The due date cannot be before the invoice date.');
    const notes = String(input.notes || '').trim();
    if (notes.length > 2000) throw new Error('Notes can be at most 2000 characters.');
    const totals = calculateInvoiceTotals_(lines, currency, tax);
    const perLine = tax.enabled && tax.appliesTo === 'line';
    const basis = tax.enabled ? (perLine ? 'Per line' : 'Per invoice') : 'None';

    return withDocumentLock_(() => {
      const invoices = readTable_(CONFIG.INVOICES_SHEET_NAME, REQUIRED_INVOICE_COLUMNS);
      const invoiceNumber = nextInvoiceNumber_(invoices, settings.invoicePrefix);
      const values = {
        invoiceid: invoiceNumber,
        clientid: client.id,
        currency: currency.code,
        invoicedate: Utilities.parseDate(invoiceDateKey, timeZone, 'yyyy-MM-dd'),
        duedate: Utilities.parseDate(dueDateKey, timeZone, 'yyyy-MM-dd'),
        status: 'Draft',
        subtotal: totals.subtotal,
        taxlabel: tax.enabled ? tax.label : 'No tax',
        taxrate: tax.enabled ? tax.rate : 0,
        taxbasis: basis,
        taxamount: totals.taxAmount,
        totalamount: totals.total,
        paidamount: 0,
        balance: totals.total,
        notes: textCell_(notes),
        recurringid: textCell_(cellText_(input.recurringId)),
        lineitems: JSON.stringify(lines)
      };
      const writtenRow = appendByHeaders_(invoices, values);

      // Money columns get this invoice's own currency format, because rows in this sheet can
      // legitimately be in different currencies.
      const format = currencyNumberFormat(currency);
      ['subtotal', 'taxamount', 'totalamount', 'paidamount', 'balance'].forEach(key => {
        if (invoices.index[key] !== undefined) invoices.sheet.getRange(writtenRow, invoices.index[key] + 1).setNumberFormat(format);
      });
      PropertiesService.getDocumentProperties().setProperty(COUNTER_PROPERTY, String(trailingNumber_(invoiceNumber)));
      SpreadsheetApp.flush();

      return {
        success: true,
        invoiceNumber: invoiceNumber,
        currency: currency.code,
        taxLabel: values.taxlabel,
        taxBasis: basis,
        message: 'Invoice ' + invoiceNumber + ' created for ' + client.companyName + ' (' + formatMoney(totals.total, currency) + ', ' + currency.code + ').',
        invoiceData: {
          invoiceNumber: invoiceNumber,
          clientId: client.id,
          clientName: client.companyName,
          currency: currency.code,
          invoiceDate: invoiceDateKey,
          dueDate: dueDateKey,
          subtotal: totals.subtotal,
          taxAmount: totals.taxAmount,
          totalAmount: totals.total,
          taxes: totals.taxes
        }
      };
    });
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * Validates the invoice lines. A line with an itemId must be an active item of the Items sheet (the
 * name, description and unit are taken from there); a line without one is a custom line and needs a description.
 * A line's tax rate applies when the document tax is "per line": the typed rate, else the item's
 * own Tax Rate, else the document rate.
 */
function invoiceLinesFromInput_(inputItems, tax) {
  if (!Array.isArray(inputItems) || !inputItems.length) throw new Error('Add at least one item.');
  if (inputItems.length > MAX_INVOICE_LINES) throw new Error('An invoice can have at most ' + MAX_INVOICE_LINES + ' items.');
  let catalog = null;
  const perLine = tax.enabled && tax.appliesTo === 'line';
  return inputItems.map((item, i) => {
    const position = 'Item ' + (i + 1);
    const itemId = cellText_(item && item.itemId);
    let product = null;
    let description = cellText_(item && item.description);
    if (itemId) {
      if (!catalog) {
        catalog = getItems();
        if (!catalog.success) throw new Error(catalog.error);
      }
      product = catalog.items.filter(p => p.id.toLowerCase() === itemId.toLowerCase())[0];
      if (!product) throw new Error(position + ': "' + itemId + '" is not an active item in the Items sheet.');
    } else if (!description) {
      throw new Error(position + ': choose an item.');
    }
    const quantity = parseNumber_(item.quantity);
    const unitPrice = item.unitPrice === undefined || item.unitPrice === null || item.unitPrice === '' ? (product ? product.unitPrice : null) : parseNumber_(item.unitPrice);
    if (quantity === null || quantity <= 0) throw new Error(position + ': the quantity must be greater than 0.');
    if (unitPrice === null || unitPrice < 0) throw new Error(position + ': the unit price must be 0 or more.');
    let taxRate = 0;
    if (perLine) {
      const typed = item.taxRate === undefined || item.taxRate === null || item.taxRate === '' ? null : parseNumber_(item.taxRate);
      if (item.taxRate !== undefined && item.taxRate !== null && item.taxRate !== '' && typed === null) throw new Error(position + ': the tax rate must be a number.');
      taxRate = typed !== null ? typed : (product && product.taxRate !== null ? product.taxRate : tax.rate);
      if (taxRate < 0 || taxRate > 100) throw new Error(position + ': the tax rate must be between 0 and 100 percent.');
    }
    return {
      itemId: product ? product.id : '',
      name: product ? product.name : description,
      description: product ? product.description : '',
      unit: product ? product.unit : '',
      quantity: quantity,
      unitPrice: unitPrice,
      taxRate: taxRate
    };
  });
}

/**
 * Invoice math in the currency's smallest unit (cents for most currencies): each line is
 * quantity x unit price rounded to the unit; tax is calculated per tax rate on the sum of the lines
 * with that rate (one rate for the whole invoice, or each line's own rate when the tax is "per
 * line") and rounded once per rate. Adds lineTotal to every line and returns
 * { subtotal, taxes: [{ rate, taxable, amount }], taxAmount, total }.
 */
function calculateInvoiceTotals_(lines, currency, tax) {
  const unit = Math.pow(10, currency.decimals);
  const perLine = tax.enabled && tax.appliesTo === 'line';
  const taxableByRate = {};
  let subtotal = 0;
  lines.forEach(line => {
    const lineUnits = roundHalfUp_(line.quantity * line.unitPrice * unit);
    line.lineTotal = lineUnits / unit;
    subtotal += lineUnits;
    if (perLine && line.taxRate > 0) taxableByRate[line.taxRate] = (taxableByRate[line.taxRate] || 0) + lineUnits;
  });
  if (tax.enabled && !perLine && Number(tax.rate) > 0) taxableByRate[Number(tax.rate)] = subtotal;
  let taxUnits = 0;
  const taxes = Object.keys(taxableByRate).map(Number).sort((a, b) => a - b).map(rate => {
    const units = roundHalfUp_(taxableByRate[rate] * rate / 100);
    taxUnits += units;
    return { rate: rate, taxable: taxableByRate[rate] / unit, amount: units / unit };
  });
  return { subtotal: subtotal / unit, taxes: taxes, taxAmount: taxUnits / unit, total: (subtotal + taxUnits) / unit };
}

/** Rounds to a whole number, halves away from zero, ignoring floating-point noise such as 4999.4999999. */
function roundHalfUp_(value) {
  const cleaned = Number(Number(value).toFixed(6));
  return cleaned < 0 ? -Math.round(-cleaned) : Math.round(cleaned);
}

/**
 * Rounds to the currency's own precision (2 for most fiat, 0 for JPY, 8 for BTC)
 * so a stored total is never a fraction of a unit that cannot exist.
 */
function roundMoney_(value, currency) {
  const c = currency && currency.code ? currency : getSelectedCurrency();
  const number = Number(value);
  if (!isFinite(number)) return 0;
  const factor = Math.pow(10, c.decimals);
  return roundHalfUp_(number * factor) / factor;
}

/** Formats a numeric value as currency text in the invoice's own currency. */
function formatMoney_(value, currency) {
  return formatMoney(Number(value) || 0, currency || getSelectedCurrency());
}

/** Next number after the highest invoice number ever used (also numbers of deleted invoices). */
function nextInvoiceNumber_(invoices, prefix) {
  let highest = Number(PropertiesService.getDocumentProperties().getProperty(COUNTER_PROPERTY)) || 0;
  invoices.rows.forEach(row => {
    highest = Math.max(highest, trailingNumber_(row[invoices.index.invoiceid]));
  });
  const next = String(highest + 1);
  return prefix + (next.length < 3 ? ('00' + next).slice(-3) : next);
}

function trailingNumber_(value) {
  const match = /(\d+)\s*$/.exec(cellText_(value));
  return match ? Number(match[1]) : 0;
}

/**
 * Lists invoices, newest first, as plain data with display text and a summary of what is
 * outstanding for each currency (amounts in different currencies are never added together).
 */
function getInvoices() {
  try {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const timeZone = spreadsheet.getSpreadsheetTimeZone();
    const today = todayKey_(timeZone);
    const table = readTable_(CONFIG.INVOICES_SHEET_NAME, REQUIRED_INVOICE_COLUMNS);
    const clientsResult = getClients();
    const clientsById = {};
    (clientsResult.clients || []).forEach(client => {
      clientsById[client.id.toLowerCase()] = client;
    });

    const invoices = [];
    table.rows.forEach((row, i) => {
      const value = key => (table.index[key] === undefined ? '' : row[table.index[key]]);
      const invoiceNumber = cellText_(value('invoiceid'));
      if (!invoiceNumber) return;
      const clientId = cellText_(value('clientid'));
      const client = clientsById[clientId.toLowerCase()] || null;
      const currency = invoiceCurrency_(value('currency'));
      const total = roundMoney_(parseNumber_(value('totalamount')) || 0, currency);
      const paid = roundMoney_(parseNumber_(value('paidamount')) || 0, currency);
      const balanceValue = parseNumber_(value('balance'));
      const status = cellText_(value('status')) || 'Draft';
      const dueDate = toDateKey_(value('duedate'), timeZone);
      const open = status !== 'Paid' && status !== 'Cancelled';
      const balance = open ? roundMoney_(balanceValue === null ? total - paid : balanceValue, currency) : 0;
      const pdfFileId = cellText_(value('pdffileid'));
      invoices.push({
        row: i + 2,
        invoiceNumber: invoiceNumber,
        clientId: clientId,
        clientName: client ? client.companyName : clientId,
        clientEmail: client ? client.email : '',
        currency: currency.code,
        invoiceDate: toDateKey_(value('invoicedate'), timeZone),
        dueDate: dueDate,
        status: status,
        isOverdue: open && balance > 0 && !!dueDate && dueDate < today,
        total: total,
        paid: paid,
        balance: balance,
        totalText: formatMoney(total, currency),
        balanceText: formatMoney(balance, currency),
        pdfUrl: /^[\w-]{10,}$/.test(pdfFileId) ? 'https://drive.google.com/file/d/' + pdfFileId + '/view' : '',
        emailSent: formatTimestamp_(value('emailsentdate'), timeZone)
      });
    });

    invoices.sort((a, b) => (a.invoiceDate === b.invoiceDate ? b.row - a.row : a.invoiceDate < b.invoiceDate ? 1 : -1));
    const groups = {};
    invoices.forEach(invoice => {
      if (!(invoice.balance > 0)) return;
      const group = groups[invoice.currency] || (groups[invoice.currency] = { currency: invoice.currency, outstanding: 0, outstandingCount: 0, overdue: 0, overdueCount: 0 });
      group.outstanding += invoice.balance;
      group.outstandingCount += 1;
      if (invoice.isOverdue) {
        group.overdue += invoice.balance;
        group.overdueCount += 1;
      }
    });
    const summary = Object.keys(groups).sort().map(code => {
      const group = groups[code];
      const currency = getCurrency(code);
      return {
        currency: code,
        outstandingText: formatMoney(roundMoney_(group.outstanding, currency), currency),
        outstandingCount: group.outstandingCount,
        overdueText: formatMoney(roundMoney_(group.overdue, currency), currency),
        overdueCount: group.overdueCount
      };
    });
    return { success: true, invoices: invoices.slice(0, RECENT_INVOICE_LIMIT), count: invoices.length, summary: summary };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

// ---------------------------------------------------------------------------
// PDF and email
// ---------------------------------------------------------------------------

/**
 * Generates the invoice PDF and saves it in the "InvoiceFlow Invoices" folder of the user's Drive.
 * An earlier PDF of the same invoice that InvoiceFlow saved is moved to the Drive trash, so the
 * folder holds one current file per invoice.
 */
function generateInvoicePDF(invoiceNumber) {
  try {
    const invoice = buildInvoiceDocument_(invoiceNumber);
    const folder = invoicesFolder_();
    const file = folder.createFile(invoicePdfBlob_(invoice));
    const previousId = invoice.pdfFileId;
    withDocumentLock_(() => {
      const located = findInvoiceRow_(invoice.invoiceNumber);
      setCellByHeader_(located, 'pdffileid', file.getId());
    });
    if (previousId && previousId !== file.getId()) {
      try {
        DriveApp.getFileById(previousId).setTrashed(true);
      } catch (error) {
        // The earlier PDF is already gone or was not created by InvoiceFlow: nothing to clean up.
      }
    }
    return {
      success: true,
      fileName: file.getName(),
      fileId: file.getId(),
      fileUrl: file.getUrl(),
      message: 'Saved "' + file.getName() + '" in the "' + CONFIG.INVOICES_FOLDER_NAME + '" folder of your Google Drive.'
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * Emails the invoice as a PDF attachment (a fresh PDF, so it shows the current payments).
 * recipientEmail defaults to the client's email; message replaces the default email text.
 * The invoice is only marked "Sent" after the mail actually goes out.
 */
function emailInvoice(invoiceNumber, recipientEmail, message) {
  try {
    const invoice = buildInvoiceDocument_(invoiceNumber);
    const recipients = String(recipientEmail || invoice.client.email || '').trim();
    if (!recipients) throw new Error('Enter the email address to send the invoice to.');
    recipients.split(',').map(address => address.trim()).forEach(address => {
      if (!EMAIL_PATTERN.test(address)) throw new Error('"' + address + '" is not a valid email address.');
    });
    const text = String(message || '').trim();
    if (text.length > 5000) throw new Error('The message can be at most 5000 characters.');
    if (MailApp.getRemainingDailyQuota() < 1) {
      throw new Error('Your daily email limit has been reached. Try again tomorrow, or save the PDF and send it yourself.');
    }

    const settings = invoice.settings;
    const options = { attachments: [invoicePdfBlob_(invoice)] };
    if (settings.businessName) options.name = settings.businessName;
    if (EMAIL_PATTERN.test(settings.businessEmail)) options.replyTo = settings.businessEmail;
    const subject = 'Invoice ' + invoice.invoiceNumber + (settings.businessName ? ' from ' + settings.businessName : '');
    MailApp.sendEmail(recipients, subject, text || defaultEmailBody_(invoice), options);

    // Only now - after the send succeeded - is the record updated. Only a Draft becomes Sent: a
    // partly paid, paid or cancelled invoice keeps its status when it is sent again.
    withDocumentLock_(() => {
      const located = findInvoiceRow_(invoice.invoiceNumber);
      setCellByHeader_(located, 'emailsentdate', new Date());
      const status = cellText_(located.values[located.index.status]);
      if (status === 'Draft' || !status) setCellByHeader_(located, 'status', 'Sent');
    });
    return { success: true, message: 'Invoice ' + invoice.invoiceNumber + ' was emailed to ' + recipients + ' with the PDF attached.' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

function defaultEmailBody_(invoice) {
  const settings = invoice.settings;
  const greeting = invoice.client.contactName || invoice.client.companyName;
  const lines = [
    'Hello' + (greeting ? ' ' + greeting : '') + ',',
    '',
    'Please find attached invoice ' + invoice.invoiceNumber + ' for ' + formatMoney_(invoice.balanceDue, invoice.currency) + ' (' + invoice.currency.code + ')' +
      (invoice.dueDate ? ', due on ' + invoice.dueDateText : '') + '.'
  ];
  if (settings.paymentInstructions) lines.push('', settings.paymentInstructions);
  lines.push('', settings.footerNote || 'Thank you for your business!');
  if (settings.businessName) lines.push(settings.businessName);
  return lines.join('\n');
}

/**
 * Updates invoice status. Draft, Sent and Cancelled are set directly. Paid records a payment for
 * what is outstanding (so Paid Amount and Balance stay true); Partly Paid is only reached by
 * recording a payment, and an invoice that has payments cannot be set back to Draft, Sent or Cancelled.
 */
function updateInvoiceStatus(invoiceNumber, status) {
  try {
    if (INVOICE_STATUSES.indexOf(status) === -1) throw new Error('Unknown status "' + status + '". Use ' + INVOICE_STATUSES.join(', ') + '.');
    if (status === 'Partly Paid') throw new Error('An invoice becomes Partly Paid when you record a payment for part of its balance.');
    if (status === 'Paid') return recordFullPayment(invoiceNumber, 'Marked paid in full', '');
    return withDocumentLock_(() => {
      const located = findInvoiceRow_(invoiceNumber);
      const number = cellText_(located.values[located.index.invoiceid]);
      if (getPaymentsForInvoice_(number).length > 0) {
        throw new Error('Invoice ' + number + ' has recorded payments, so its status follows them. Delete the payment rows first if they were entered by mistake.');
      }
      setCellByHeader_(located, 'status', status);
      return { success: true, message: 'Invoice ' + number + ' marked as ' + status + '.' };
    });
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/** Collects everything an invoice PDF or email needs. */
function buildInvoiceDocument_(invoiceNumber) {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  const timeZone = spreadsheet.getSpreadsheetTimeZone();
  const settings = getInvoiceSettings();
  const located = findInvoiceRow_(invoiceNumber);
  const value = key => (located.index[key] === undefined ? '' : located.values[located.index[key]]);
  const number = cellText_(value('invoiceid'));
  const clientId = cellText_(value('clientid'));
  const clientsResult = getClients();
  const client = (clientsResult.clients || []).filter(c => c.id.toLowerCase() === clientId.toLowerCase())[0] ||
    { id: clientId, companyName: clientId, contactName: '', email: '', phone: '', addressLines: [], paymentTerms: '' };
  const currency = invoiceCurrency_(value('currency'));

  const basis = cellText_(value('taxbasis'));
  const lines = parseLineItems_(value('lineitems'));
  const storedTotals = {
    subtotal: roundMoney_(parseNumber_(value('subtotal')) || 0, currency),
    taxAmount: roundMoney_(parseNumber_(value('taxamount')) || 0, currency),
    total: roundMoney_(parseNumber_(value('totalamount')) || 0, currency)
  };
  // The tax breakdown is recomputed from the stored lines; if the figures no longer agree with the
  // sheet (the user edited it), the sheet's own totals are printed with one tax line.
  const recomputed = lines.length ? calculateInvoiceTotals_(lines, currency, {
    enabled: basis === 'Per line' || basis === 'Per invoice',
    appliesTo: basis === 'Per line' ? 'line' : 'invoice',
    rate: Number(parseNumber_(value('taxrate'))) || 0
  }) : null;
  const consistent = recomputed && recomputed.total === storedTotals.total && recomputed.subtotal === storedTotals.subtotal;
  const taxLabel = cellText_(value('taxlabel')) || 'Tax';
  const taxes = consistent ? recomputed.taxes : (storedTotals.taxAmount ? [{ rate: null, taxable: 0, amount: storedTotals.taxAmount }] : []);
  const paid = roundMoney_(parseNumber_(value('paidamount')) || 0, currency);
  const status = cellText_(value('status'));
  const invoiceDate = toDateKey_(value('invoicedate'), timeZone);
  const dueDate = toDateKey_(value('duedate'), timeZone);
  return {
    invoiceNumber: number,
    status: status,
    pdfFileId: cellText_(value('pdffileid')),
    currency: currency,
    invoiceDate: invoiceDate,
    invoiceDateText: invoiceDate ? formatDateKey_(invoiceDate) : '',
    dueDate: dueDate,
    dueDateText: dueDate ? formatDateKey_(dueDate) : '',
    notes: cellText_(value('notes')),
    client: client,
    lines: lines,
    showLineTax: basis === 'Per line',
    taxLabel: taxLabel,
    taxes: taxes,
    totals: storedTotals,
    paid: paid,
    balanceDue: status === 'Cancelled' ? 0 : roundMoney_(Math.max(0, storedTotals.total - paid), currency),
    payments: getPaymentsForInvoice_(number).map(p => ({
      date: p.date ? formatInvoiceDate_(p.date) : '',
      amount: p.amount,
      method: p.method,
      reference: p.reference
    })),
    settings: settings
  };
}

/** The invoice's line items from the JSON stored in its row. */
function parseLineItems_(text) {
  if (!cellText_(text)) return [];
  try {
    const parsed = JSON.parse(String(text));
    if (!Array.isArray(parsed)) return [];
    return parsed.map(line => ({
      itemId: cellText_(line && line.itemId),
      name: cellText_(line && (line.name || line.description || line.itemId)),
      description: cellText_(line && line.name ? line.description : ''),
      unit: cellText_(line && line.unit),
      quantity: Number(line && line.quantity) || 0,
      unitPrice: Number(line && line.unitPrice) || 0,
      taxRate: Number(line && line.taxRate) || 0
    }));
  } catch (error) {
    return [];
  }
}

function invoicePdfBlob_(invoice) {
  const name = 'Invoice ' + invoice.invoiceNumber + (invoice.client.companyName ? ' - ' + invoice.client.companyName : '');
  return Utilities.newBlob(invoiceHtml_(invoice), 'text/html', name + '.html').getAs('application/pdf').setName(name.replace(/[\\\/:*?"<>|]/g, '-') + '.pdf');
}

/** The invoice as a self-contained HTML page (tables only, so the PDF converter lays it out reliably). */
function invoiceHtml_(invoice) {
  const settings = invoice.settings;
  const currency = invoice.currency;
  const money = amount => escapeHtml_(formatMoney(amount, currency));
  const lines = escapedLines_;
  const business = [settings.businessName ? '<div class="business">' + escapeHtml_(settings.businessName) + '</div>' : '']
    .concat(lines(settings.businessAddress.split('\n')), lines([[settings.businessEmail, settings.businessPhone].filter(String).join(' · ')]))
    .concat(settings.taxId ? ['<div>Tax ID: ' + escapeHtml_(settings.taxId) + '</div>'] : [])
    .join('');
  const client = invoice.client;
  const billTo = ['<div class="label">BILL TO</div><div class="strong">' + escapeHtml_(client.companyName) + '</div>']
    .concat(lines([client.contactName].concat(client.addressLines, [client.email])))
    .join('');
  const meta = [['Invoice number', invoice.invoiceNumber], ['Invoice date', invoice.invoiceDateText], ['Due date', invoice.dueDateText]]
    .concat([['Currency', currency.code + ' - ' + currency.name]])
    .concat(client.paymentTerms ? [['Payment terms', client.paymentTerms]] : [])
    .filter(pair => pair[1])
    .map(pair => '<tr><td class="label">' + escapeHtml_(pair[0]) + '</td><td class="num">' + escapeHtml_(pair[1]) + '</td></tr>')
    .join('');

  const columns = invoice.showLineTax ? 5 : 4;
  const rows = invoice.lines.length
    ? invoice.lines.map(line =>
      '<tr><td><div class="strong">' + escapeHtml_(line.name) + '</div>' + (line.description ? '<div class="muted">' + escapeHtml_(line.description) + '</div>' : '') + '</td>' +
      '<td class="num">' + escapeHtml_(formatQuantity_(line.quantity) + (line.unit ? ' ' + line.unit : '')) + '</td>' +
      '<td class="num">' + money(line.unitPrice) + '</td>' +
      (invoice.showLineTax ? '<td class="num">' + (line.taxRate ? escapeHtml_(formatQuantity_(line.taxRate) + '%') : '-') + '</td>' : '') +
      '<td class="num">' + money(roundMoney_(line.quantity * line.unitPrice, currency)) + '</td></tr>').join('')
    : '<tr><td colspan="' + columns + '" class="muted">The line items of this invoice were not recorded.</td></tr>';

  const totalRows = [['Subtotal', invoice.totals.subtotal, '']]
    .concat(invoice.taxes.map(tax => [tax.rate === null ? invoice.taxLabel : invoice.taxLabel + ' (' + formatQuantity_(tax.rate) + '%)', tax.amount, '']))
    .concat([['Total', invoice.totals.total, 'grand']])
    .concat(invoice.paid ? [['Paid', invoice.paid, '']] : [])
    .concat(invoice.paid || invoice.status === 'Cancelled' ? [['Balance due', invoice.balanceDue, 'grand']] : [])
    .map(row => '<tr class="' + row[2] + '"><td>' + escapeHtml_(row[0]) + '</td><td class="num">' + money(row[1]) + '</td></tr>')
    .join('');

  const paymentRows = invoice.payments.length
    ? '<div class="section"><div class="label">PAYMENTS RECEIVED</div><table class="payments">' + invoice.payments.map(p =>
      '<tr><td>' + escapeHtml_(p.date) + '</td><td>' + escapeHtml_([p.method, p.reference].filter(String).join(' · ')) + '</td><td class="num">' + money(p.amount) + '</td></tr>').join('') + '</table></div>'
    : '';
  const extras = [
    paymentRows,
    invoice.notes ? '<div class="section"><div class="label">NOTES</div>' + lines(invoice.notes.split('\n')).join('') + '</div>' : '',
    settings.paymentInstructions ? '<div class="section"><div class="label">HOW TO PAY</div>' + lines(settings.paymentInstructions.split('\n')).join('') + '</div>' : '',
    settings.footerNote ? '<div class="footer">' + escapeHtml_(settings.footerNote) + '</div>' : ''
  ].join('');

  return '<!DOCTYPE html><html><head><meta charset="utf-8"><title>Invoice ' + escapeHtml_(invoice.invoiceNumber) + '</title><style>' +
    'body{font-family:Arial,Helvetica,sans-serif;color:#202124;font-size:11px;margin:32px;}' +
    'table{border-collapse:collapse;}td,th{vertical-align:top;}' +
    '.layout{width:100%;}.business{font-size:16px;font-weight:bold;margin-bottom:4px;}' +
    'h1{color:#28a745;font-size:28px;margin:0 0 8px;letter-spacing:2px;text-align:right;}' +
    '.meta{margin-left:auto;}.meta td{padding:2px 0 2px 16px;}' +
    '.label{color:#5f6368;font-size:9px;letter-spacing:1px;}.strong{font-weight:bold;}.muted{color:#5f6368;}' +
    '.billto{margin-top:24px;}.lines{width:100%;margin-top:24px;}' +
    '.lines th{background:#28a745;color:#ffffff;text-align:left;padding:6px 8px;font-size:10px;}' +
    '.lines td{padding:6px 8px;border-bottom:1px solid #e0e0e0;}' +
    '.payments td{padding:3px 12px 3px 0;}' +
    '.num{text-align:right;white-space:nowrap;}.lines th.num{text-align:right;}' +
    '.totals{margin-left:auto;margin-top:12px;}.totals td{padding:4px 8px;}' +
    '.totals tr.grand td{font-weight:bold;font-size:13px;border-top:2px solid #28a745;}' +
    '.section{margin-top:20px;}.footer{margin-top:32px;text-align:center;color:#5f6368;}' +
    '</style></head><body>' +
    '<table class="layout"><tr><td>' + business + '</td><td><h1>INVOICE</h1><table class="meta">' + meta + '</table></td></tr></table>' +
    '<div class="billto">' + billTo + '</div>' +
    '<table class="lines"><thead><tr><th>Item</th><th class="num">Qty</th><th class="num">Unit price</th>' + (invoice.showLineTax ? '<th class="num">Tax</th>' : '') + '<th class="num">Amount</th></tr></thead>' +
    '<tbody>' + rows + '</tbody></table>' +
    '<table class="totals">' + totalRows + '</table>' + extras +
    '</body></html>';
}

function escapedLines_(texts) {
  return texts.map(text => cellText_(text)).filter(String).map(text => '<div>' + escapeHtml_(text) + '</div>');
}

/**
 * Finds the PDF folder the add-on created earlier, or creates it. The folder id is kept per user
 * (user properties) because with the drive.file scope each user can only open the files and
 * folders InvoiceFlow created for that user.
 */
function invoicesFolder_() {
  const properties = PropertiesService.getUserProperties();
  const folderId = properties.getProperty(FOLDER_PROPERTY);
  if (folderId) {
    try {
      const folder = DriveApp.getFolderById(folderId);
      if (!folder.isTrashed()) return folder;
    } catch (error) {
      // The folder was deleted or is no longer accessible: create a new one below.
    }
  }
  const folder = DriveApp.createFolder(CONFIG.INVOICES_FOLDER_NAME);
  properties.setProperty(FOLDER_PROPERTY, folder.getId());
  return folder;
}

// ---------------------------------------------------------------------------
// Business settings
// ---------------------------------------------------------------------------

function getInvoiceSettings() {
  let stored = {};
  try {
    stored = JSON.parse(PropertiesService.getDocumentProperties().getProperty(SETTINGS_PROPERTY) || '{}') || {};
  } catch (error) {
    stored = {};
  }
  const settings = {};
  Object.keys(DEFAULT_SETTINGS).forEach(key => {
    settings[key] = stored[key] === undefined || stored[key] === null ? DEFAULT_SETTINGS[key] : stored[key];
  });
  settings.defaultDueDays = Number(settings.defaultDueDays) >= 0 ? Number(settings.defaultDueDays) : DEFAULT_SETTINGS.defaultDueDays;
  return settings;
}

/** Validates and saves the business details and invoice options. Returns { success, message | error }. */
function saveInvoiceSettings(input) {
  try {
    const value = key => String(input && input[key] !== undefined && input[key] !== null ? input[key] : '').trim();
    const settings = {
      businessName: value('businessName'),
      businessAddress: value('businessAddress').replace(/\r\n/g, '\n'),
      businessEmail: value('businessEmail'),
      businessPhone: value('businessPhone'),
      taxId: value('taxId'),
      invoicePrefix: value('invoicePrefix'),
      defaultDueDays: Number(value('defaultDueDays')),
      paymentInstructions: value('paymentInstructions').replace(/\r\n/g, '\n'),
      footerNote: value('footerNote')
    };
    if (settings.businessName.length > 100) throw new Error('The business name can be at most 100 characters.');
    if (settings.businessAddress.length > 500 || settings.paymentInstructions.length > 1000 || settings.footerNote.length > 200) {
      throw new Error('The address, payment instructions or footer is too long.');
    }
    if (settings.businessEmail && !EMAIL_PATTERN.test(settings.businessEmail)) throw new Error('Enter a valid business email address, or leave it empty.');
    if (settings.businessPhone.length > 40 || settings.taxId.length > 40) throw new Error('The phone number and tax ID can be at most 40 characters.');
    if (!/^([A-Za-z0-9\-_\/#.]{0,11}[A-Za-z\-_\/#.])?$/.test(settings.invoicePrefix)) {
      throw new Error('The invoice prefix can have up to 12 letters, digits, - _ / # or . and must not end with a digit.');
    }
    if (!(Math.floor(settings.defaultDueDays) === settings.defaultDueDays && settings.defaultDueDays >= 0 && settings.defaultDueDays <= 365)) {
      throw new Error('Default payment terms must be a whole number of days from 0 to 365.');
    }
    PropertiesService.getDocumentProperties().setProperty(SETTINGS_PROPERTY, JSON.stringify(settings));
    return { success: true, message: 'Settings saved.', settings: settings };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

// ---------------------------------------------------------------------------
// Sheet helpers
// ---------------------------------------------------------------------------

/**
 * Reads a sheet as { sheet, width, index (normalized header -> column), rows, display }.
 * Throws a friendly error when the sheet or a required column is missing.
 */
function readTable_(sheetName, requiredColumns) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(sheetName);
  if (!sheet) throw new Error('The ' + sheetName + ' sheet was not found. Run Extensions > InvoiceFlow > Setup Sheets first.');
  if (sheet.getLastRow() === 0) throw new Error('The ' + sheetName + ' sheet is empty. Run Extensions > InvoiceFlow > Setup Sheets to add its headers.');
  const range = sheet.getRange(1, 1, sheet.getLastRow(), sheet.getLastColumn());
  const values = range.getValues();
  const index = headerMap_(values[0]);
  const missing = (requiredColumns || []).filter(name => index[normalizeHeader_(name)] === undefined);
  if (missing.length) throw new Error('The ' + sheetName + ' sheet needs these columns in row 1: ' + missing.join(', ') + '.');
  return {
    sheet: sheet,
    index: index,
    width: values[0].length,
    rows: values.slice(1),
    display: sheetName === CONFIG.ITEMS_SHEET_NAME ? range.getDisplayValues().slice(1) : []
  };
}

/** Appends a row, putting each value in the column whose header matches its key. Returns the row number. */
function appendByHeaders_(table, valuesByKey) {
  const row = new Array(table.width).fill('');
  Object.keys(valuesByKey).forEach(key => {
    if (table.index[key] !== undefined) row[table.index[key]] = valuesByKey[key];
  });
  const rowNumber = table.sheet.getLastRow() + 1;
  table.sheet.getRange(rowNumber, 1, 1, row.length).setValues([row]);
  return rowNumber;
}

function findInvoiceRow_(invoiceNumber) {
  const number = cellText_(invoiceNumber);
  if (!number) throw new Error('Choose an invoice.');
  const table = readTable_(CONFIG.INVOICES_SHEET_NAME, REQUIRED_INVOICE_COLUMNS);
  for (let i = 0; i < table.rows.length; i++) {
    if (cellText_(table.rows[i][table.index.invoiceid]).toLowerCase() === number.toLowerCase()) {
      return { sheet: table.sheet, row: i + 2, index: table.index, values: table.rows[i] };
    }
  }
  throw new Error('Invoice ' + number + ' was not found in the Invoices sheet.');
}

function setCellByHeader_(located, key, value) {
  if (located.index[key] === undefined) return;
  located.sheet.getRange(located.row, located.index[key] + 1).setValue(value);
  located.values[located.index[key]] = value;
}

/** Normalized header name -> column index (first match wins). */
function headerMap_(headerRow) {
  const index = {};
  headerRow.forEach((header, i) => {
    const key = normalizeHeader_(header);
    if (key && index[key] === undefined) index[key] = i;
  });
  return index;
}

/**
 * Index of a header by exact name, or -1. Kept in one place so every sheet read
 * tolerates columns being reordered by the user.
 */
function headerIndex_(headers, name) {
  for (let i = 0; i < headers.length; i++) {
    if (String(headers[i]).trim() === name) return i;
  }
  return -1;
}

function normalizeHeader_(value) {
  return cellText_(value).toLowerCase().replace(/[^a-z0-9]/g, '');
}

// Apps Script gives every execution its own globals, so this counts the locks held by this execution.
let documentLockDepth_ = 0;

/**
 * Runs fn while holding the document lock. Re-entrant within one execution, because recurring
 * invoices take the lock and then create invoices, which take it again.
 */
function withDocumentLock_(fn) {
  if (documentLockDepth_ > 0) return fn();
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(20000)) throw new Error('InvoiceFlow is busy with another change in this spreadsheet. Please try again in a few seconds.');
  documentLockDepth_ += 1;
  try {
    return fn();
  } finally {
    documentLockDepth_ -= 1;
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// Values, dates and formatting
// ---------------------------------------------------------------------------

/**
 * The timezone the user is actually looking at: the spreadsheet's own, not the script's. The script
 * zone is used only where there is no active spreadsheet (an installable trigger, an API execution).
 */
function userTimeZone_() {
  try {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    if (spreadsheet) return spreadsheet.getSpreadsheetTimeZone();
  } catch (error) {
    // no active spreadsheet; fall back below
  }
  return Session.getScriptTimeZone();
}

function cellText_(value) {
  return value === null || value === undefined ? '' : String(value).trim();
}

/** Text that would be read as a formula (starts with = + - @) is stored as plain text. */
function textCell_(text) {
  return /^[=+\-@\t\r]/.test(text) ? "'" + text : text;
}

/** Numbers, or text such as "1,250.50", "$150" or "7.25%". Returns null for anything else. */
function parseNumber_(value) {
  if (typeof value === 'number') return isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const text = value.replace(/[^0-9.-]/g, '');
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(text)) return null;
  return Number(text);
}

function formatQuantity_(value) {
  return String(Math.round(value * 10000) / 10000);
}

function escapeHtml_(value) {
  return String(value === null || value === undefined ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function todayKey_(timeZone) {
  return Utilities.formatDate(new Date(), timeZone || userTimeZone_(), 'yyyy-MM-dd');
}

/** A date cell (or 'yyyy-MM-dd' text) as 'yyyy-MM-dd' in the spreadsheet's time zone, or ''. */
function toDateKey_(value, timeZone) {
  if (Object.prototype.toString.call(value) === '[object Date]') {
    return isNaN(value.getTime()) ? '' : Utilities.formatDate(value, timeZone || userTimeZone_(), 'yyyy-MM-dd');
  }
  return dateKeyFromInput_(value) || '';
}

/** 'yyyy-MM-dd' from the date picker, validated (no February 30). */
function dateKeyFromInput_(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(cellText_(value));
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.getUTCMonth() === Number(match[2]) - 1 && date.getUTCDate() === Number(match[3]) ? match[0] : null;
}

function addDaysToKey_(key, days) {
  const parts = key.split('-').map(Number);
  return Utilities.formatDate(new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + days)), 'UTC', 'yyyy-MM-dd');
}

/** Whole days from key a to key b (positive when b is later). */
function daysBetweenKeys_(a, b) {
  const pa = a.split('-').map(Number);
  const pb = b.split('-').map(Number);
  return Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / 86400000);
}

function formatDateKey_(key) {
  const parts = key.split('-').map(Number);
  return Utilities.formatDate(new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])), 'UTC', 'MMM d, yyyy');
}

/** A sheet date value shown as 'yyyy-MM-dd' in the spreadsheet's time zone. */
function formatInvoiceDate_(value) {
  if (value === null || value === undefined || value === '') return '';
  return toDateKey_(value) || String(value);
}

function formatTimestamp_(value, timeZone) {
  return Object.prototype.toString.call(value) === '[object Date]' && !isNaN(value.getTime())
    ? Utilities.formatDate(value, timeZone, 'MMM d, yyyy')
    : '';
}
