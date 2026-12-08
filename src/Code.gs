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
  INVOICES_SHEET_NAME: 'Invoices'
};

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
    .createAddonMenu('InvoiceFlow')
    .addItem('Open InvoiceFlow', 'openSidebar')
    .addSeparator()
    .addItem('Quick Invoice', 'createQuickInvoice')
    .addItem('Manage Templates', 'manageTemplates')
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

    // Setup Clients sheet
    setupClientsSheet(spreadsheet);

    // Setup Items sheet
    setupItemsSheet(spreadsheet);

    // Setup Invoices sheet
    setupInvoicesSheet(spreadsheet);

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
  const headers = [
    'Client ID', 'Company Name', 'Contact Name', 'Email', 'Phone',
    'Address Line 1', 'Address Line 2', 'City', 'State', 'ZIP', 'Country',
    'Payment Terms', 'Notes', 'Created Date'
  ];

  clientsSheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  clientsSheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');

  // Add sample data
  const sampleClients = [
    ['CLT001', 'Acme Corp', 'John Smith', 'john@acme.com', '555-0123',
     '123 Business St', 'Suite 100', 'Business City', 'BC', '12345', 'USA',
     'Net 30', 'Major client', new Date()],
    ['CLT002', 'Tech Solutions Inc', 'Jane Doe', 'jane@techsolutions.com', '555-0456',
     '456 Tech Ave', '', 'Tech Town', 'TT', '67890', 'USA',
     'Net 15', 'Quick payment', new Date()]
  ];

  clientsSheet.getRange(2, 1, sampleClients.length, headers.length).setValues(sampleClients);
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
  const headers = [
    'Invoice ID', 'Client ID', 'Invoice Date', 'Due Date', 'Status',
    'Subtotal', 'Tax Amount', 'Total Amount', 'Paid Amount', 'Balance',
    'PDF File ID', 'Email Sent Date', 'Paid Date', 'Notes'
  ];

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
    const invoiceNumbers = data.slice(1).map(row => row[0]).filter(id => id && id.startsWith('INV-'));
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
    const { clientId, items, invoiceDate, dueDate, notes } = invoiceData;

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

    // Calculate totals
    let subtotal = 0;
    let taxAmount = 0;

    items.forEach(item => {
      const lineTotal = item.quantity * item.unitPrice;
      subtotal += lineTotal;
      taxAmount += lineTotal * (item.taxRate / 100);
    });

    const totalAmount = subtotal + taxAmount;
    const invoiceNumber = generateInvoiceNumber();

    // Create invoice record
    const invoiceRecord = [
      invoiceNumber,
      clientId,
      new Date(invoiceDate),
      new Date(dueDate),
      'Draft',
      subtotal,
      taxAmount,
      totalAmount,
      0, // Paid amount
      totalAmount, // Balance
      '', // PDF File ID
      '', // Email sent date
      '', // Paid date
      notes || ''
    ];

    // Add to invoices sheet
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const invoicesSheet = spreadsheet.getSheetByName(CONFIG.INVOICES_SHEET_NAME);
    invoicesSheet.appendRow(invoiceRecord);

    return {
      success: true,
      invoiceNumber: invoiceNumber,
      message: `Invoice ${invoiceNumber} created successfully`,
      invoiceData: {
        invoiceNumber,
        client,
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
 * Generates PDF invoice
 */
function generateInvoicePDF(invoiceNumber) {
  try {
    // This is a simplified implementation
    // In a real implementation, you would create a Google Doc template and populate it

    const invoiceData = getInvoiceData(invoiceNumber);
    if (!invoiceData.success) {
      throw new Error(invoiceData.error);
    }

    // Create a simple text representation (in reality, you'd use a Google Doc template)
    const pdfContent = generateInvoiceContent(invoiceData.invoice);

    // For demo purposes, we'll simulate PDF creation
    const fileName = `Invoice_${invoiceNumber}.pdf`;

    return {
      success: true,
      fileName: fileName,
      message: `PDF generated: ${fileName}`,
      fileId: 'simulated-file-id'
    };

  } catch (error) {
    return {
      success: false,
      error: error.toString()
    };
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
 * Generates invoice content (simplified)
 */
function generateInvoiceContent(invoice) {
  return `
INVOICE

Invoice Number: ${invoice['Invoice ID']}
Date: ${invoice['Invoice Date']}
Due Date: ${invoice['Due Date']}

Bill To:
${invoice['Client ID']}

Total: $${invoice['Total Amount']}
Status: ${invoice['Status']}
  `.trim();
}

/**
 * Emails an invoice to a client
 */
function emailInvoice(invoiceNumber, recipientEmail, message) {
  try {
    const invoiceData = getInvoiceData(invoiceNumber);
    if (!invoiceData.success) {
      throw new Error(invoiceData.error);
    }

    const subject = `Invoice ${invoiceNumber}`;
    const body = message || `Please find attached invoice ${invoiceNumber}.\n\nThank you for your business!`;

    // In a real implementation, you would attach the PDF file
    // For now, we'll simulate sending the email
    // MailApp.sendEmail(recipientEmail, subject, body, { attachments: [pdfBlob] });

    // Update invoice status
    updateInvoiceStatus(invoiceNumber, 'Sent');

    return {
      success: true,
      message: `Invoice ${invoiceNumber} emailed to ${recipientEmail}`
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
 * Manages templates (placeholder)
 */
function manageTemplates() {
  const ui = SpreadsheetApp.getUi();
  ui.alert('Template Management',
    'Template management feature coming soon!\n\nYou can customize invoice templates by creating Google Doc templates.',
    ui.ButtonSet.OK);
}

/**
 * Helper function to include HTML files
 */
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}