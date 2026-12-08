/**
 * InvoiceFlow - A Google Sheets add-on for creating and managing professional invoices
 * Author: Isreal Oyarinde
 */

// Configuration
const CONFIG = {
  TEMPLATE_FOLDER_NAME: 'InvoiceFlow Templates',
  INVOICES_FOLDER_NAME: 'InvoiceFlow Invoices',
  DEFAULT_TEMPLATE_NAME: 'Default Invoice Template',
  CLIENTS_SHEET_NAME: 'Clients',
  ITEMS_SHEET_NAME: 'Items',
  INVOICES_SHEET_NAME: 'Invoices',
  PAYMENTS_SHEET_NAME: 'Payments',
  RECURRING_SHEET_NAME: 'Recurring Invoices',
  INVOICES_FOLDER_PROP: 'invoiceflow.invoicesFolderId'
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

/**
 * Creates menu when add-on is installed
 */
function onInstall(e) {
  onOpen(e);
}

/**
 * Creates custom menu in the spreadsheet
 */
function onOpen() {
  SpreadsheetApp.getUi()
    .createAddonMenu()
    .addItem('Open InvoiceFlow', 'openSidebar')
    .addSeparator()
    .addItem('Quick Invoice', 'createQuickInvoice')
    .addItem('Manage Templates', 'manageTemplates')
    .addSeparator()
    .addItem('Generate Due Recurring Invoices', 'runRecurringInvoices')
    .addItem('Ageing Summary', 'showAgeingSummary')
    .addSeparator()
    .addItem('Setup Sheets', 'setupDataSheets')
    .addItem('Help', 'showHelp')
    .addToUi();
}

/**
 * Opens the InvoiceFlow sidebar
 */
function openSidebar() {
  const html = HtmlService.createTemplateFromFile('sidebar')
    .evaluate()
    .setTitle('InvoiceFlow')
    .setWidth(400);

  SpreadsheetApp.getUi().showSidebar(html);
}

/**
 * Shows help dialog
 */
function showHelp() {
  const ui = SpreadsheetApp.getUi();
  ui.alert('InvoiceFlow Help',
    'InvoiceFlow helps you create professional invoices:\n\n' +
    '• Generate PDF invoices from your spreadsheet data\n' +
    '• Manage clients and items databases\n' +
    '• Email invoices directly to clients\n' +
    '• Track invoice status and payments\n\n' +
    'Use "Setup Sheets" to create the required data sheets first.',
    ui.ButtonSet.OK);
}

/**
 * Sets up the required data sheets
 */
function setupDataSheets() {
  try {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();

    const confirmation = confirmDestructiveSetup_(spreadsheet,
      [CONFIG.CLIENTS_SHEET_NAME, CONFIG.ITEMS_SHEET_NAME, CONFIG.INVOICES_SHEET_NAME,
       CONFIG.PAYMENTS_SHEET_NAME, CONFIG.RECURRING_SHEET_NAME]);
    if (!confirmation.proceed) {
      return { success: false, cancelled: true, error: confirmation.message, message: confirmation.message };
    }

    // Setup Clients sheet
    setupClientsSheet(spreadsheet);

    // Setup Items sheet
    setupItemsSheet(spreadsheet);

    // Setup Invoices sheet
    setupInvoicesSheet(spreadsheet);

    // Payment records, so partial payments and ageing have somewhere to live
    setupPaymentsSheet(spreadsheet);

    // Recurring invoice definitions
    setupRecurringSheet(spreadsheet);

    SpreadsheetApp.getUi().alert('Setup Complete',
      'InvoiceFlow data sheets have been created successfully!',
      SpreadsheetApp.getUi().ButtonSet.OK);

    return { success: true, message: 'Data sheets setup completed' };

  } catch (error) {
    SpreadsheetApp.getUi().alert('Setup Error', error.toString(), SpreadsheetApp.getUi().ButtonSet.OK);
    return { success: false, error: error.toString() };
  }
}

/**
 * Sets up the Clients sheet
 */
function setupClientsSheet(spreadsheet) {
  let clientsSheet;

  try {
    clientsSheet = spreadsheet.getSheetByName(CONFIG.CLIENTS_SHEET_NAME);
    clientsSheet.clear();
  } catch (e) {
    clientsSheet = spreadsheet.insertSheet(CONFIG.CLIENTS_SHEET_NAME);
  }

  // Set up headers
  const headers = CLIENT_HEADERS;

  clientsSheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  clientsSheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');

  // Two starter rows so the sheet's shape is obvious. Their currency is the
  // document's own currency rather than an assumed one.
  const defaultCode = getSelectedCurrency().code;
  const sampleClients = [
    ['CLT001', 'Acme Corp', 'John Smith', 'john@acme.com', '555-0123',
     '123 Business St', 'Suite 100', 'Business City', 'BC', '12345', 'USA',
     defaultCode, 'Net 30', 'Major client', new Date()],
    ['CLT002', 'Tech Solutions Inc', 'Jane Doe', 'jane@techsolutions.com', '555-0456',
     '456 Tech Ave', '', 'Tech Town', 'TT', '67890', 'USA',
     defaultCode, 'Net 15', 'Quick payment', new Date()]
  ];

  clientsSheet.getRange(2, 1, sampleClients.length, headers.length).setValues(sampleClients);

  // A dropdown means a client's currency is always one the add-on can price in.
  const codes = getCurrencies().map(function (c) { return c.code; });
  const rule = SpreadsheetApp.newDataValidation()
    .requireValueInList(codes, true)
    .setAllowInvalid(false)
    .setHelpText('Pick the currency this client is invoiced in.')
    .build();
  clientsSheet.getRange(2, headers.indexOf('Currency') + 1, 500, 1).setDataValidation(rule);

  clientsSheet.autoResizeColumns(1, headers.length);
}

/**
 * Sets up the Items sheet
 */
function setupItemsSheet(spreadsheet) {
  let itemsSheet;

  try {
    itemsSheet = spreadsheet.getSheetByName(CONFIG.ITEMS_SHEET_NAME);
    itemsSheet.clear();
  } catch (e) {
    itemsSheet = spreadsheet.insertSheet(CONFIG.ITEMS_SHEET_NAME);
  }

  // Set up headers
  const headers = [
    'Item ID', 'Item Name', 'Description', 'Unit Price', 'Unit',
    'Category', 'Tax Rate', 'Active', 'Created Date'
  ];

  itemsSheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  itemsSheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');

  // Add sample data
  const sampleItems = [
    ['ITM001', 'Consulting Hours', 'Professional consulting services', 150, 'hour',
     'Services', 0, 'Yes', new Date()],
    ['ITM002', 'Website Development', 'Custom website development', 5000, 'project',
     'Development', 0, 'Yes', new Date()],
    ['ITM003', 'Monthly Maintenance', 'Website maintenance and updates', 200, 'month',
     'Services', 0, 'Yes', new Date()]
  ];

  itemsSheet.getRange(2, 1, sampleItems.length, headers.length).setValues(sampleItems);
  itemsSheet.autoResizeColumns(1, headers.length);
}

/**
 * Sets up the Invoices sheet
 */
function setupInvoicesSheet(spreadsheet) {
  let invoicesSheet;

  try {
    invoicesSheet = spreadsheet.getSheetByName(CONFIG.INVOICES_SHEET_NAME);
    invoicesSheet.clear();
  } catch (e) {
    invoicesSheet = spreadsheet.insertSheet(CONFIG.INVOICES_SHEET_NAME);
  }

  // Set up headers
  const headers = INVOICE_HEADERS;

  invoicesSheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  invoicesSheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  invoicesSheet.autoResizeColumns(1, headers.length);
}

/**
 * Gets all clients from the Clients sheet
 */
function getClients() {
  try {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const clientsSheet = spreadsheet.getSheetByName(CONFIG.CLIENTS_SHEET_NAME);

    if (!clientsSheet) {
      return { success: false, error: 'Clients sheet not found. Please run Setup Sheets first.' };
    }

    const data = clientsSheet.getDataRange().getValues();
    if (data.length <= 1) {
      return { success: true, clients: [] };
    }

    const headers = data[0];
    const clients = data.slice(1).map(row => {
      const client = {};
      headers.forEach((header, index) => {
        client[header] = row[index];
      });
      return client;
    });

    return { success: true, clients: clients };

  } catch (error) {
    return { success: false, error: error.toString() };
  }
}

/**
 * Gets all items from the Items sheet
 */
function getItems() {
  try {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const itemsSheet = spreadsheet.getSheetByName(CONFIG.ITEMS_SHEET_NAME);

    if (!itemsSheet) {
      return { success: false, error: 'Items sheet not found. Please run Setup Sheets first.' };
    }

    const data = itemsSheet.getDataRange().getValues();
    if (data.length <= 1) {
      return { success: true, items: [] };
    }

    const headers = data[0];
    const items = data.slice(1).map(row => {
      const item = {};
      headers.forEach((header, index) => {
        item[header] = row[index];
      });
      return item;
    }).filter(item => item['Active'] === 'Yes');

    return { success: true, items: items };

  } catch (error) {
    return { success: false, error: error.toString() };
  }
}

/**
 * Generates the next invoice number
 */
function generateInvoiceNumber() {
  try {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const invoicesSheet = spreadsheet.getSheetByName(CONFIG.INVOICES_SHEET_NAME);

    if (!invoicesSheet) {
      return 'INV-001';
    }

    const data = invoicesSheet.getDataRange().getValues();
    if (data.length <= 1) {
      return 'INV-001';
    }

    // Find the highest invoice number
    const invoiceNumbers = data.slice(1)
      .map(row => String(row[0] == null ? '' : row[0]))
      .filter(id => id.indexOf('INV-') === 0);
    if (invoiceNumbers.length === 0) {
      return 'INV-001';
    }

    const numbers = invoiceNumbers.map(id => parseInt(id.split('-')[1])).filter(num => !isNaN(num));
    const maxNumber = Math.max(...numbers);

    return `INV-${String(maxNumber + 1).padStart(3, '0')}`;

  } catch (error) {
    return 'INV-001';
  }
}

/**
 * Creates a new invoice
 */
function createInvoice(invoiceData) {
  try {
    const data = invoiceData || {};
    const { clientId, items, invoiceDate, dueDate, notes } = data;

    // Validate input
    if (!clientId || !items || items.length === 0) {
      throw new Error('Client and items are required');
    }

    // Get client information
    const clientsResult = getClients();
    if (!clientsResult.success) {
      throw new Error(clientsResult.error);
    }

    const client = clientsResult.clients.find(c => c['Client ID'] === clientId);
    if (!client) {
      throw new Error('Client not found');
    }

    // The invoice is issued and totalled in the client's own currency.
    const currencyResult = resolveClientCurrency_(client);
    if (!currencyResult.success) {
      throw new Error(currencyResult.error);
    }
    const currency = currencyResult.currency;

    // Tax is whatever this document is configured for — label, rate and whether
    // it applies to each line or to the invoice as a whole. Default is no tax.
    const tax = getTaxSettings();
    const perLine = tax.enabled && tax.appliesTo === 'line';

    let subtotal = 0;
    let taxAmount = 0;

    items.forEach(item => {
      const quantity = Number(item.quantity) || 0;
      const unitPrice = Number(item.unitPrice) || 0;
      const lineTotal = quantity * unitPrice;
      subtotal += lineTotal;
      if (perLine) {
        const lineRate = (item.taxRate === '' || item.taxRate == null)
          ? tax.rate
          : Number(item.taxRate);
        taxAmount += taxAmountFor(lineTotal, lineRate);
      }
    });

    if (tax.enabled && !perLine) {
      taxAmount = taxAmountFor(subtotal, tax.rate);
    }

    subtotal = roundMoney_(subtotal, currency);
    taxAmount = roundMoney_(taxAmount, currency);
    const totalAmount = roundMoney_(subtotal + taxAmount, currency);

    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const invoicesSheet = spreadsheet.getSheetByName(CONFIG.INVOICES_SHEET_NAME);
    if (!invoicesSheet) {
      throw new Error('Invoices sheet not found. Please run Setup Sheets first.');
    }

    const values = {
      'Invoice ID': '',
      'Client ID': clientId,
      'Currency': currency.code,
      'Invoice Date': new Date(invoiceDate),
      'Due Date': new Date(dueDate),
      'Status': 'Draft',
      'Subtotal': subtotal,
      'Tax Label': tax.enabled ? tax.label : 'No tax',
      'Tax Rate': tax.enabled ? tax.rate : 0,
      'Tax Basis': tax.enabled ? (perLine ? 'Per line' : 'Per invoice') : 'None',
      'Tax Amount': taxAmount,
      'Total Amount': totalAmount,
      'Paid Amount': 0,
      'Balance': totalAmount,
      'PDF File ID': '',
      'Email Sent Date': '',
      'Paid Date': '',
      'Notes': notes || '',
      'Recurring ID': data.recurringId || '',
      'Line Items': JSON.stringify(items)
    };

    // Number allocation and the append must be atomic, otherwise two concurrent
    // editors can both read the same highest number and mint duplicate IDs.
    const lock = LockService.getDocumentLock();
    if (!lock.tryLock(30000)) {
      throw new Error('Another invoice is being created right now. Please try again in a moment.');
    }

    let invoiceNumber;
    try {
      invoiceNumber = generateInvoiceNumber();
      values['Invoice ID'] = invoiceNumber;

      const lastCol = invoicesSheet.getLastColumn();
      const headers = lastCol > 0
        ? invoicesSheet.getRange(1, 1, 1, lastCol).getValues()[0]
        : INVOICE_HEADERS;
      const row = headers.map(header => (header in values ? values[header] : ''));
      invoicesSheet.appendRow(row);

      // Money columns get this invoice's own currency format, because rows in
      // this sheet can legitimately be in different currencies.
      const writtenRow = invoicesSheet.getLastRow();
      const format = currencyNumberFormat(currency);
      ['Subtotal', 'Tax Amount', 'Total Amount', 'Paid Amount', 'Balance'].forEach(name => {
        const col = headers.indexOf(name);
        if (col !== -1) invoicesSheet.getRange(writtenRow, col + 1).setNumberFormat(format);
      });

      SpreadsheetApp.flush();
    } finally {
      lock.releaseLock();
    }

    return {
      success: true,
      invoiceNumber: invoiceNumber,
      currency: currency.code,
      taxLabel: values['Tax Label'],
      taxBasis: values['Tax Basis'],
      message: `Invoice ${invoiceNumber} created for ${formatMoney(totalAmount, currency)} (${currency.code})`,
      invoiceData: {
        invoiceNumber,
        client,
        currency: currency.code,
        items,
        subtotal,
        taxAmount,
        totalAmount,
        invoiceDate,
        dueDate,
        notes
      }
    };

  } catch (error) {
    return {
      success: false,
      error: error.toString()
    };
  }
}

/**
 * Returns (creating on first use) the Drive folder that holds generated PDFs.
 * The id is remembered in document properties so only drive.file access is
 * needed — the add-on never has to search the user's whole Drive.
 */
function getInvoicesFolder_() {
  const props = PropertiesService.getDocumentProperties();
  const savedId = props.getProperty(CONFIG.INVOICES_FOLDER_PROP);

  if (savedId) {
    try {
      const folder = DriveApp.getFolderById(savedId);
      if (!folder.isTrashed()) {
        return folder;
      }
    } catch (e) {
      // Folder was deleted or is no longer reachable — recreate it below.
    }
  }

  const folder = DriveApp.createFolder(CONFIG.INVOICES_FOLDER_NAME);
  props.setProperty(CONFIG.INVOICES_FOLDER_PROP, folder.getId());
  return folder;
}

/**
 * Stores the generated PDF's Drive file id on the invoice row
 */
function setInvoicePdfFileId_(invoiceNumber, fileId) {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  const invoicesSheet = spreadsheet.getSheetByName(CONFIG.INVOICES_SHEET_NAME);
  if (!invoicesSheet) return;

  const data = invoicesSheet.getDataRange().getValues();
  const pdfColIndex = data[0].indexOf('PDF File ID');
  if (pdfColIndex === -1) return;

  for (let i = 1; i < data.length; i++) {
    if (data[i][0] === invoiceNumber) {
      invoicesSheet.getRange(i + 1, pdfColIndex + 1).setValue(fileId);
      return;
    }
  }
}

/**
 * Builds a real PDF for an invoice: lays the invoice out in a temporary Google
 * Doc, exports that Doc as PDF into the InvoiceFlow folder, then discards the
 * temporary Doc. Returns the Drive file id of the saved PDF.
 */
function generateInvoicePDF(invoiceNumber) {
  let tempDocId = null;

  try {
    const invoiceData = getInvoiceData(invoiceNumber);
    if (!invoiceData.success) {
      throw new Error(invoiceData.error);
    }

    const invoice = invoiceData.invoice;
    const clientsResult = getClients();
    const client = clientsResult.success
      ? clientsResult.clients.find(c => c['Client ID'] === invoice['Client ID'])
      : null;

    let lineItems = [];
    if (invoice['Line Items']) {
      try {
        lineItems = JSON.parse(invoice['Line Items']) || [];
      } catch (e) {
        lineItems = [];
      }
    }

    const fileName = `Invoice_${invoiceNumber}.pdf`;
    const doc = DocumentApp.create(`InvoiceFlow temp ${invoiceNumber} ${Date.now()}`);
    tempDocId = doc.getId();

    writeInvoiceDoc_(doc, invoice, client, lineItems);
    doc.saveAndClose();

    const pdfBlob = DriveApp.getFileById(tempDocId).getAs(MimeType.PDF).setName(fileName);
    const folder = getInvoicesFolder_();

    // Replace any previous PDF for this invoice so the folder holds one current file.
    const existingId = invoice['PDF File ID'];
    if (existingId) {
      try {
        DriveApp.getFileById(existingId).setTrashed(true);
      } catch (e) {
        // Previous file already gone — nothing to clean up.
      }
    }

    const file = folder.createFile(pdfBlob);
    setInvoicePdfFileId_(invoiceNumber, file.getId());

    return {
      success: true,
      fileName: fileName,
      fileId: file.getId(),
      fileUrl: file.getUrl(),
      message: `PDF saved to Drive folder "${CONFIG.INVOICES_FOLDER_NAME}": ${fileName}`
    };

  } catch (error) {
    return {
      success: false,
      error: error.toString()
    };
  } finally {
    if (tempDocId) {
      try {
        DriveApp.getFileById(tempDocId).setTrashed(true);
      } catch (e) {
        // Temp doc cleanup is best-effort.
      }
    }
  }
}

/**
 * Lays the invoice out in a Google Doc body
 */
function writeInvoiceDoc_(doc, invoice, client, lineItems) {
  const body = doc.getBody();
  body.clear();
  const currency = getCurrency(invoice['Currency']);

  body.appendParagraph('INVOICE').setHeading(DocumentApp.ParagraphHeading.HEADING1);

  const meta = [
    ['Invoice Number', String(invoice['Invoice ID'] || '')],
    ['Invoice Date', formatInvoiceDate_(invoice['Invoice Date'])],
    ['Due Date', formatInvoiceDate_(invoice['Due Date'])],
    ['Currency', currency.code + ' — ' + currency.name],
    ['Status', String(invoice['Status'] || '')]
  ];
  body.appendTable(meta);

  body.appendParagraph('Bill To').setHeading(DocumentApp.ParagraphHeading.HEADING2);
  if (client) {
    const address = [
      client['Company Name'],
      client['Contact Name'],
      client['Address Line 1'],
      client['Address Line 2'],
      [client['City'], client['State'], client['ZIP']].filter(String).join(', '),
      client['Country'],
      client['Email'],
      client['Phone']
    ].filter(part => part !== '' && part != null);
    address.forEach(line => body.appendParagraph(String(line)));
  } else {
    body.appendParagraph(String(invoice['Client ID'] || 'Unknown client'));
  }

  if (lineItems.length > 0) {
    body.appendParagraph('Items').setHeading(DocumentApp.ParagraphHeading.HEADING2);
    const rows = [['Description', 'Qty', 'Unit Price', 'Tax %', 'Line Total']];
    lineItems.forEach(item => {
      const quantity = Number(item.quantity) || 0;
      const unitPrice = Number(item.unitPrice) || 0;
      rows.push([
        String(item.description || item.name || item.itemId || ''),
        String(quantity),
        formatMoney_(unitPrice, currency),
        String(Number(item.taxRate) || 0),
        formatMoney_(quantity * unitPrice, currency)
      ]);
    });
    body.appendTable(rows);
  }

  const taxLabel = String(invoice['Tax Label'] || 'Tax');
  const taxRate = Number(invoice['Tax Rate']) || 0;
  const taxHeading = taxRate > 0
    ? taxLabel + ' (' + taxRate + '%, ' + String(invoice['Tax Basis'] || 'Per invoice').toLowerCase() + ')'
    : 'Tax (none applied)';

  body.appendParagraph('Totals').setHeading(DocumentApp.ParagraphHeading.HEADING2);
  body.appendTable([
    ['Subtotal', formatMoney_(invoice['Subtotal'], currency)],
    [taxHeading, formatMoney_(invoice['Tax Amount'], currency)],
    ['Total', formatMoney_(invoice['Total Amount'], currency)],
    ['Paid', formatMoney_(invoice['Paid Amount'], currency)],
    ['Balance Due', formatMoney_(invoice['Balance'], currency)]
  ]);

  const payments = getPaymentsForInvoice_(String(invoice['Invoice ID'] || ''));
  if (payments.length > 0) {
    body.appendParagraph('Payments received').setHeading(DocumentApp.ParagraphHeading.HEADING2);
    const paymentRows = [['Date', 'Amount', 'Method', 'Reference']];
    payments.forEach(p => {
      paymentRows.push([
        formatInvoiceDate_(p.date),
        formatMoney_(p.amount, currency),
        String(p.method || ''),
        String(p.reference || '')
      ]);
    });
    body.appendTable(paymentRows);
  }

  if (invoice['Notes']) {
    body.appendParagraph('Notes').setHeading(DocumentApp.ParagraphHeading.HEADING2);
    body.appendParagraph(String(invoice['Notes']));
  }
}

/**
 * Formats a sheet date value for display
 */
function formatInvoiceDate_(value) {
  if (value instanceof Date) {
    return Utilities.formatDate(value, userTimeZone_(), 'yyyy-MM-dd');
  }
  return String(value == null ? '' : value);
}

/**
 * Formats a numeric value as currency text in the invoice's own currency.
 */
function formatMoney_(value, currency) {
  const number = Number(value) || 0;
  return formatMoney(number, currency || getSelectedCurrency());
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
  return Math.round(number * factor) / factor;
}

/**
 * The currency an invoice for this client is issued in: the client's own
 * currency when they have one, otherwise the document default. An unrecognised
 * code is an error rather than a silent fallback — billing someone in the wrong
 * currency because of a typo is worse than refusing.
 */
function resolveClientCurrency_(client) {
  const raw = String((client && client['Currency']) || '').trim();
  if (!raw) {
    return { success: true, currency: getSelectedCurrency(), inherited: true };
  }

  const code = raw.toUpperCase();
  const match = getCurrencies().filter(c => c.code === code);
  if (match.length === 0) {
    return {
      success: false,
      error: 'Client "' + String((client && client['Client ID']) || '') + '" has currency "' +
        raw + '", which InvoiceFlow does not support. Set the Currency column to one of the ' +
        'listed codes, or clear it to use the document currency.'
    };
  }

  return { success: true, currency: getCurrency(code), inherited: false };
}

/**
 * Index of a header by name, or -1. Kept in one place so every sheet read
 * tolerates columns being reordered by the user.
 */
function headerIndex_(headers, name) {
  for (let i = 0; i < headers.length; i++) {
    if (String(headers[i]).trim() === name) return i;
  }
  return -1;
}

/**
 * Midnight of the given date, so date comparisons are not thrown off by a time
 * component the user never entered.
 */
function dateOnly_(value) {
  const d = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  if (isNaN(d.getTime())) return null;
  d.setHours(0, 0, 0, 0);
  return d;
}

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
    const known = getCurrencies().filter(c => c.code === wanted);
    if (wanted && known.length === 0) {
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
    if (currencyCol === -1) {
      return {
        success: false,
        error: 'The Clients sheet has no "Currency" column. Add one, or re-run Setup Sheets.'
      };
    }

    for (let i = 1; i < data.length; i++) {
      if (String(data[i][0]) === String(clientId)) {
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

/**
 * Gets invoice data by invoice number
 */
function getInvoiceData(invoiceNumber) {
  try {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const invoicesSheet = spreadsheet.getSheetByName(CONFIG.INVOICES_SHEET_NAME);

    if (!invoicesSheet) {
      throw new Error('Invoices sheet not found');
    }

    const data = invoicesSheet.getDataRange().getValues();
    const headers = data[0];
    const invoiceRow = data.slice(1).find(row => row[0] === invoiceNumber);

    if (!invoiceRow) {
      throw new Error('Invoice not found');
    }

    const invoice = {};
    headers.forEach((header, index) => {
      invoice[header] = invoiceRow[index];
    });

    return { success: true, invoice: invoice };

  } catch (error) {
    return { success: false, error: error.toString() };
  }
}

/**
 * Emails an invoice to a client with the PDF attached.
 * The invoice is only marked "Sent" after the mail actually goes out.
 */
function emailInvoice(invoiceNumber, recipientEmail, message) {
  try {
    const invoiceData = getInvoiceData(invoiceNumber);
    if (!invoiceData.success) {
      throw new Error(invoiceData.error);
    }

    const email = String(recipientEmail || '').trim();
    if (!/^[^@\s]+@[^@\s.]+\.[^@\s]+$/.test(email)) {
      throw new Error('A valid recipient email address is required');
    }

    if (MailApp.getRemainingDailyQuota() < 1) {
      throw new Error('Daily email quota exhausted — the invoice was not sent.');
    }

    // Attach the current PDF, generating it if the invoice has none yet.
    let pdfFileId = invoiceData.invoice['PDF File ID'];
    let pdfBlob = null;

    if (pdfFileId) {
      try {
        pdfBlob = DriveApp.getFileById(pdfFileId).getBlob();
      } catch (e) {
        pdfFileId = '';
      }
    }

    if (!pdfBlob) {
      const pdfResult = generateInvoicePDF(invoiceNumber);
      if (!pdfResult.success) {
        throw new Error('Could not build the invoice PDF: ' + pdfResult.error);
      }
      pdfFileId = pdfResult.fileId;
      pdfBlob = DriveApp.getFileById(pdfFileId).getBlob();
    }

    const subject = `Invoice ${invoiceNumber}`;
    const body = message || `Please find attached invoice ${invoiceNumber}.\n\nThank you for your business!`;

    MailApp.sendEmail({
      to: email,
      subject: subject,
      body: body,
      attachments: [pdfBlob]
    });

    // Only now — after the send succeeded — is the record updated. A partly paid
    // or settled invoice keeps its payment status; sending it again does not undo
    // money that has already been received.
    const currentStatus = String(invoiceData.invoice['Status'] || '');
    if (currentStatus !== 'Paid' && currentStatus !== 'Partly Paid') {
      updateInvoiceStatus(invoiceNumber, 'Sent');
    }

    return {
      success: true,
      message: `Invoice ${invoiceNumber} emailed to ${email}`
    };

  } catch (error) {
    return {
      success: false,
      error: error.toString()
    };
  }
}

/**
 * Updates invoice status
 */
function updateInvoiceStatus(invoiceNumber, status) {
  try {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const invoicesSheet = spreadsheet.getSheetByName(CONFIG.INVOICES_SHEET_NAME);

    const data = invoicesSheet.getDataRange().getValues();
    const headers = data[0];
    const statusColIndex = headers.indexOf('Status') + 1;

    for (let i = 1; i < data.length; i++) {
      if (data[i][0] === invoiceNumber) {
        invoicesSheet.getRange(i + 1, statusColIndex).setValue(status);

        if (status === 'Sent') {
          const emailSentColIndex = headers.indexOf('Email Sent Date') + 1;
          invoicesSheet.getRange(i + 1, emailSentColIndex).setValue(new Date());
        } else if (status === 'Paid') {
          const paidDateColIndex = headers.indexOf('Paid Date') + 1;
          invoicesSheet.getRange(i + 1, paidDateColIndex).setValue(new Date());
        }

        break;
      }
    }

    return { success: true };

  } catch (error) {
    return { success: false, error: error.toString() };
  }
}

/**
 * Gets all invoices
 */
function getInvoices() {
  try {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const invoicesSheet = spreadsheet.getSheetByName(CONFIG.INVOICES_SHEET_NAME);

    if (!invoicesSheet) {
      return { success: false, error: 'Invoices sheet not found' };
    }

    const data = invoicesSheet.getDataRange().getValues();
    if (data.length <= 1) {
      return { success: true, invoices: [] };
    }

    const headers = data[0];
    const invoices = data.slice(1).map(row => {
      const invoice = {};
      headers.forEach((header, index) => {
        invoice[header] = row[index];
      });
      return invoice;
    });

    return { success: true, invoices: invoices };

  } catch (error) {
    return { success: false, error: error.toString() };
  }
}

/**
 * Creates a quick invoice (for menu action)
 */
function createQuickInvoice() {
  const ui = SpreadsheetApp.getUi();
  ui.alert('Quick Invoice',
    'Please use the InvoiceFlow sidebar to create detailed invoices.\n\nClick "Open InvoiceFlow" to get started.',
    ui.ButtonSet.OK);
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

/**
 * Guards setup routines that rebuild sheets from scratch.
 * Returns { proceed: boolean, message: string }. Setup is silent on first
 * run (nothing to lose). When sheets already hold data the user must
 * confirm; without a UI context we never destroy data.
 */
function confirmDestructiveSetup_(spreadsheet, sheetNames) {
  const populated = [];

  sheetNames.forEach(function(name) {
    const sheet = spreadsheet.getSheetByName(name);
    if (!sheet) return;
    const rows = sheet.getLastRow() - 1;
    if (rows > 0) {
      populated.push('• ' + name + ' — ' + rows + ' row' + (rows === 1 ? '' : 's'));
    }
  });

  if (populated.length === 0) {
    return { proceed: true, message: '' };
  }

  const ui = getUiSafe_();
  if (!ui) {
    return {
      proceed: false,
      message: 'Setup aborted: existing data was found and there is no UI ' +
        'available to confirm erasing it. Run Setup from the InvoiceFlow menu.'
    };
  }

  const response = ui.alert('Existing data will be erased',
    'Setup rebuilds these sheets from scratch. The following data will be ' +
    'permanently erased and replaced with sample rows:\n\n' +
    populated.join('\n') +
    '\n\nThis cannot be undone. Continue?',
    ui.ButtonSet.YES_NO);

  if (response !== ui.Button.YES) {
    return { proceed: false, message: 'Setup cancelled. No data was changed.' };
  }

  return { proceed: true, message: '' };
}

/**
 * Helper function to include HTML files
 */
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

/**
 * The timezone the user is actually looking at.
 *
 * Session.getScriptTimeZone() returns whatever the manifest pins, which is one
 * fixed zone for everyone. Rendering a date with it shows the wrong time to
 * every user outside that zone, and near midnight the wrong DAY — a wrong
 * invoice date, a wrong due date. The spreadsheet's own timezone is the one the
 * user set and the one the sheet displays, so dates are rendered in that.
 *
 * The script zone is used only where there is no active spreadsheet at all (an
 * installable trigger, an API execution), because nothing better exists there.
 */
function userTimeZone_() {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    if (ss) return ss.getSpreadsheetTimeZone();
  } catch (error) {
    // no active spreadsheet; fall back below
  }
  return Session.getScriptTimeZone();
}

/**
 * The Drive folder holding invoice templates, created on first use.
 *
 * Mirrors getInvoicesFolder_: the id is remembered so the folder is not
 * recreated on every call, and a folder the user has deleted is replaced
 * rather than throwing.
 */
function getTemplatesFolder_() {
  var props = PropertiesService.getDocumentProperties();
  var key = 'IF_TEMPLATES_FOLDER_ID';
  var savedId = props.getProperty(key);

  if (savedId) {
    try {
      var existing = DriveApp.getFolderById(savedId);
      if (!existing.isTrashed()) return existing;
    } catch (e) {
      // deleted or unreachable; recreated below
    }
  }

  var folder = DriveApp.createFolder(CONFIG.TEMPLATE_FOLDER_NAME);
  props.setProperty(key, folder.getId());
  return folder;
}

/**
 * Lists the invoice templates, creating the folder if this is the first time.
 *
 * This used to be an alert announcing template management as unavailable and
 * then explaining that the user could make Google Doc templates themselves,
 * without saying where to put them or what the add-on would look for. The
 * folder name was already in CONFIG; nothing created it or read it.
 */
function listInvoiceTemplates() {
  try {
    var folder = getTemplatesFolder_();
    var files = folder.getFilesByType(MimeType.GOOGLE_DOCS);
    var templates = [];

    while (files.hasNext()) {
      var file = files.next();
      templates.push({ id: file.getId(), name: file.getName(), url: file.getUrl() });
    }

    templates.sort(function (a, b) { return a.name.localeCompare(b.name); });

    return {
      success: true,
      folderName: folder.getName(),
      folderUrl: folder.getUrl(),
      templates: templates,
      defaultName: CONFIG.DEFAULT_TEMPLATE_NAME
    };

  } catch (error) {
    return { success: false, error: error.message || error.toString() };
  }
}

/**
 * Manages invoice templates.
 *
 * Google Docs cannot be edited from inside a sidebar, so the honest thing this
 * can do is put the user in front of the folder, say what is in it, and name
 * the file the add-on will look for. That is the whole job.
 */
function manageTemplates() {
  var ui = SpreadsheetApp.getUi();
  var result;

  try {
    result = listInvoiceTemplates();
  } catch (error) {
    ui.alert('Invoice Templates', 'That did not finish: ' + (error && error.message ? error.message : error), ui.ButtonSet.OK);
    return;
  }

  if (!result.success) {
    ui.alert('Invoice Templates', String(result.error || 'The templates folder could not be opened.'), ui.ButtonSet.OK);
    return;
  }

  var lines = [];
  lines.push('Templates live in the Drive folder "' + result.folderName + '":');
  lines.push(result.folderUrl);
  lines.push('');

  if (result.templates.length) {
    lines.push(result.templates.length + ' template(s) found:');
    result.templates.slice(0, 15).forEach(function (t) { lines.push('  ' + t.name); });
    if (result.templates.length > 15) {
      lines.push('  and ' + (result.templates.length - 15) + ' more');
    }
  } else {
    lines.push('The folder is empty. Put a Google Doc in it to use as a template.');
  }

  lines.push('');
  lines.push('A template named "' + result.defaultName + '" is used when no other is chosen.');
  lines.push('Use {{ClientName}}, {{InvoiceNumber}}, {{Total}} and the other merge fields in the document.');

  ui.alert('Invoice Templates', lines.join('\n'), ui.ButtonSet.OK);
}
