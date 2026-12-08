/**
 * Recurring invoices for InvoiceFlow.
 *
 * A definition sheet describes what should be issued and how often. Running the
 * generator issues every invoice that has fallen due since the last run and
 * advances the schedule.
 *
 * Running it twice does not produce duplicates: before issuing anything the
 * generator reads back the (Recurring ID, Invoice Date) pairs already on the
 * Invoices sheet and skips any it already finds there. That check is on the
 * invoices themselves rather than on the schedule column, so it still holds if a
 * previous run was interrupted after writing an invoice but before advancing the
 * schedule.
 */

const RECURRING_HEADERS = [
  'Recurring ID', 'Client ID', 'Description', 'Frequency', 'Start Date', 'End Date',
  'Next Issue Date', 'Due In (days)', 'Active', 'Line Items', 'Notes',
  'Last Invoice ID', 'Last Generated'
];

const RECURRING_FREQUENCIES = ['Weekly', 'Fortnightly', 'Monthly', 'Quarterly', 'Yearly'];

// A definition that has been dormant for years should not fire off hundreds of
// invoices in one run. Anything beyond this is reported as still outstanding.
const RECURRING_MAX_PER_RUN = 24;

const RECURRING_LINE_FORMAT =
  'One item per line: Description | Quantity | Unit Price | Tax % (tax optional)';

/**
 * Formats the Recurring Invoices sheet (headers and the sheet itself are created by Setup Sheets,
 * which never clears an existing sheet).
 */
function setupRecurringSheet(sheet) {
  const rows = Math.max(sheet.getMaxRows() - 1, 1);
  sheet.getRange(1, headerIndex_(RECURRING_HEADERS, 'Line Items') + 1).setNote(RECURRING_LINE_FORMAT);
  ['Start Date', 'End Date', 'Next Issue Date'].forEach(name => {
    sheet.getRange(2, headerIndex_(RECURRING_HEADERS, name) + 1, rows, 1).setNumberFormat('yyyy-mm-dd');
  });
  sheet.getRange(1, headerIndex_(RECURRING_HEADERS, 'Next Issue Date') + 1)
    .setNote('The date the next invoice is issued. Leave empty to start at the Start Date.');
  sheet.getRange(1, headerIndex_(RECURRING_HEADERS, 'Due In (days)') + 1)
    .setNote('Days from the issue date to the due date. Leave empty to use the client\'s payment terms.');

  const frequencyRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(RECURRING_FREQUENCIES, true)
    .setAllowInvalid(false)
    .setHelpText('How often this invoice is issued.')
    .build();
  sheet.getRange(2, headerIndex_(RECURRING_HEADERS, 'Frequency') + 1, rows, 1)
    .setDataValidation(frequencyRule);

  const activeRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(['Yes', 'No'], true)
    .setAllowInvalid(false)
    .setHelpText('Only rows set to Yes are generated.')
    .build();
  sheet.getRange(2, headerIndex_(RECURRING_HEADERS, 'Active') + 1, rows, 1)
    .setDataValidation(activeRule);
}

/**
 * Reads the recurring definitions for display. Reports what is wrong with a row
 * rather than quietly ignoring it.
 */
function getRecurringDefinitions() {
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.RECURRING_SHEET_NAME);
    if (!sheet) {
      return { success: false, error: 'Recurring Invoices sheet not found. Please run Setup Sheets first.' };
    }

    const rows = sheet.getDataRange().getValues();
    if (rows.length < 2) {
      return {
        success: true, definitions: [], lineFormat: RECURRING_LINE_FORMAT,
        message: 'No recurring invoices are defined yet. Add a row to the "' +
          CONFIG.RECURRING_SHEET_NAME + '" sheet.'
      };
    }

    const headers = rows[0];
    const cols = {
      id: headerIndex_(headers, 'Recurring ID'),
      client: headerIndex_(headers, 'Client ID'),
      description: headerIndex_(headers, 'Description'),
      frequency: headerIndex_(headers, 'Frequency'),
      next: headerIndex_(headers, 'Next Issue Date'),
      active: headerIndex_(headers, 'Active'),
      lastInvoice: headerIndex_(headers, 'Last Invoice ID')
    };

    const definitions = [];
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      const id = cols.id === -1 ? '' : String(row[cols.id] || '');
      if (!id) continue;
      const next = cols.next === -1 ? '' : toDateKey_(row[cols.next]);
      definitions.push({
        recurringId: id,
        clientId: cols.client === -1 ? '' : String(row[cols.client] || ''),
        description: cols.description === -1 ? '' : String(row[cols.description] || ''),
        frequency: cols.frequency === -1 ? '' : String(row[cols.frequency] || ''),
        nextIssueDate: next || 'not set',
        active: cols.active === -1 ? '' : String(row[cols.active] || ''),
        lastInvoiceId: cols.lastInvoice === -1 ? '' : String(row[cols.lastInvoice] || '')
      });
    }

    return { success: true, definitions: definitions, lineFormat: RECURRING_LINE_FORMAT };
  } catch (error) {
    return { success: false, error: error.toString() };
  }
}

/**
 * Parses the line-item cell. Returns an error instead of an empty invoice when
 * the text cannot be read, so nothing is ever billed on a guess.
 */
function parseRecurringLineItems_(text) {
  const raw = String(text == null ? '' : text).trim();
  if (!raw) {
    return { success: false, error: 'the Line Items cell is empty' };
  }

  // JSON is accepted too, because that is what the Invoices sheet stores.
  if (raw.charAt(0) === '[') {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return { success: true, items: parsed };
      }
      return { success: false, error: 'the Line Items JSON contains no items' };
    } catch (e) {
      return { success: false, error: 'the Line Items JSON could not be parsed' };
    }
  }

  const items = [];
  const lines = raw.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const parts = line.split('|').map(p => p.trim());
    if (parts.length < 3) {
      return {
        success: false,
        error: 'line ' + (i + 1) + ' is not in the form "' + RECURRING_LINE_FORMAT + '"'
      };
    }
    if (!parts[0]) {
      return { success: false, error: 'line ' + (i + 1) + ' has no description' };
    }
    const quantity = Number(parts[1]);
    const unitPrice = Number(parts[2]);
    if (!isFinite(quantity) || !isFinite(unitPrice)) {
      return {
        success: false,
        error: 'line ' + (i + 1) + ' has a quantity or unit price that is not a number'
      };
    }
    const taxRate = parts.length > 3 && parts[3] !== '' ? Number(parts[3]) : null;
    if (taxRate !== null && !isFinite(taxRate)) {
      return { success: false, error: 'line ' + (i + 1) + ' has a tax percentage that is not a number' };
    }
    items.push({
      itemId: '',
      description: parts[0],
      quantity: quantity,
      unitPrice: unitPrice,
      taxRate: taxRate
    });
  }

  if (items.length === 0) {
    return { success: false, error: 'no usable item lines were found' };
  }
  return { success: true, items: items };
}

/**
 * Adds whole months to a 'yyyy-MM-dd' day, keeping the schedule anchored to the original day of
 * the month and clamping when that day does not exist (31 January to 28 February).
 */
function addMonthsAnchored_(key, months, anchorDay) {
  const parts = key.split('-').map(Number);
  const month = parts[1] - 1 + months;
  const lastDay = new Date(Date.UTC(parts[0], month + 1, 0)).getUTCDate();
  return Utilities.formatDate(new Date(Date.UTC(parts[0], month, Math.min(anchorDay, lastDay))), 'UTC', 'yyyy-MM-dd');
}

/**
 * The next issue day after `key` ('yyyy-MM-dd') for a frequency, or null for an unknown frequency.
 */
function advanceSchedule_(key, frequency, anchorDay) {
  switch (frequency) {
    case 'Weekly':
      return addDaysToKey_(key, 7);
    case 'Fortnightly':
      return addDaysToKey_(key, 14);
    case 'Monthly':
      return addMonthsAnchored_(key, 1, anchorDay);
    case 'Quarterly':
      return addMonthsAnchored_(key, 3, anchorDay);
    case 'Yearly':
      return addMonthsAnchored_(key, 12, anchorDay);
    default:
      return null;
  }
}

/**
 * Issues every recurring invoice that has fallen due, and advances the schedule.
 * Safe to run repeatedly: invoices already generated for a given date are
 * skipped, not reissued.
 */
function generateRecurringInvoices() {
  try {
    return withDocumentLock_(generateRecurringInvoicesLocked_);
  } catch (error) {
    return { success: false, error: error.message };
  }
}

function generateRecurringInvoicesLocked_() {
  try {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const timeZone = spreadsheet.getSpreadsheetTimeZone();
    const sheet = spreadsheet.getSheetByName(CONFIG.RECURRING_SHEET_NAME);
    if (!sheet) {
      return { success: false, error: 'Recurring Invoices sheet not found. Please run Setup Sheets first.' };
    }

    const invoicesSheet = spreadsheet.getSheetByName(CONFIG.INVOICES_SHEET_NAME);
    if (!invoicesSheet) {
      return { success: false, error: 'Invoices sheet not found. Please run Setup Sheets first.' };
    }

    const rows = sheet.getDataRange().getValues();
    if (rows.length < 2) {
      return {
        success: true, created: [], skipped: [], problems: [], stillDue: 0,
        message: 'No recurring invoices are defined yet.'
      };
    }

    const headers = rows[0];
    const cols = {
      id: headerIndex_(headers, 'Recurring ID'),
      client: headerIndex_(headers, 'Client ID'),
      frequency: headerIndex_(headers, 'Frequency'),
      start: headerIndex_(headers, 'Start Date'),
      end: headerIndex_(headers, 'End Date'),
      next: headerIndex_(headers, 'Next Issue Date'),
      dueIn: headerIndex_(headers, 'Due In (days)'),
      active: headerIndex_(headers, 'Active'),
      lineItems: headerIndex_(headers, 'Line Items'),
      notes: headerIndex_(headers, 'Notes'),
      lastInvoice: headerIndex_(headers, 'Last Invoice ID'),
      lastGenerated: headerIndex_(headers, 'Last Generated')
    };

    const required = [
      { key: 'id', header: 'Recurring ID' },
      { key: 'client', header: 'Client ID' },
      { key: 'frequency', header: 'Frequency' },
      { key: 'next', header: 'Next Issue Date' },
      { key: 'lineItems', header: 'Line Items' }
    ];
    const missing = required.filter(r => cols[r.key] === -1).map(r => r.header);
    if (missing.length > 0) {
      return {
        success: false,
        error: 'The Recurring Invoices sheet is missing these columns: ' + missing.join(', ') +
          '. Re-run Setup Sheets, or restore the original headers.'
      };
    }

    // Everything already issued, so a second run cannot duplicate it.
    const alreadyIssued = existingRecurringKeys_(invoicesSheet);

    // Client payment terms, read once rather than per definition.
    const defaultDays = getInvoiceSettings().defaultDueDays;
    const clientsResult = getClients();
    const clientTerms = {};
    if (clientsResult.success) {
      clientsResult.clients.forEach(c => {
        clientTerms[c.id.toLowerCase()] = c.dueDays;
      });
    }

    const today = todayKey_(timeZone);
    const created = [];
    const skipped = [];
    const problems = [];
    let stillDue = 0;

    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      const recurringId = cellText_(row[cols.id]);
      if (!recurringId) continue;

      if (cols.active !== -1 && cellText_(row[cols.active]).toLowerCase() !== 'yes') {
        skipped.push(recurringId + ': not active');
        continue;
      }

      const frequency = cellText_(row[cols.frequency]);
      if (RECURRING_FREQUENCIES.indexOf(frequency) === -1) {
        problems.push(recurringId + ': frequency "' + frequency + '" is not one of ' +
          RECURRING_FREQUENCIES.join(', '));
        continue;
      }

      const start = cols.start === -1 ? '' : toDateKey_(row[cols.start], timeZone);
      let nextIssue = toDateKey_(row[cols.next], timeZone) || start;
      if (!nextIssue) {
        problems.push(recurringId + ': neither Next Issue Date nor Start Date could be read');
        continue;
      }

      const end = cols.end === -1 ? '' : toDateKey_(row[cols.end], timeZone);
      const anchorDay = Number((start || nextIssue).slice(8, 10));

      const parsed = parseRecurringLineItems_(row[cols.lineItems]);
      if (!parsed.success) {
        problems.push(recurringId + ': ' + parsed.error);
        continue;
      }

      // An empty "Due In (days)" follows the client's payment terms; an explicit 0 means due on issue.
      const dueCell = cols.dueIn === -1 ? '' : cellText_(row[cols.dueIn]);
      let dueInDays = dueCell === '' ? null : Number(dueCell);
      if (dueInDays !== null && (!isFinite(dueInDays) || dueInDays < 0 || dueInDays > 365)) {
        problems.push(recurringId + ': "Due In (days)" must be a number from 0 to 365');
        continue;
      }
      if (dueInDays === null) {
        const termDays = clientTerms[cellText_(row[cols.client]).toLowerCase()];
        dueInDays = termDays === undefined ? defaultDays : termDays;
      }

      let issuedForThisRow = 0;
      let lastInvoiceId = cols.lastInvoice === -1 ? '' : cellText_(row[cols.lastInvoice]);
      let rowChanged = false;

      while (nextIssue && nextIssue <= today) {
        if (end && nextIssue > end) {
          skipped.push(recurringId + ': schedule ended ' + end);
          break;
        }
        if (issuedForThisRow >= RECURRING_MAX_PER_RUN) {
          stillDue++;
          problems.push(recurringId + ': ' + RECURRING_MAX_PER_RUN +
            ' invoices issued this run, more are still due - run again to continue');
          break;
        }

        const key = recurringId + '|' + nextIssue;
        if (alreadyIssued[key]) {
          skipped.push(recurringId + ': ' + nextIssue + ' was already issued as ' + alreadyIssued[key]);
          nextIssue = advanceSchedule_(nextIssue, frequency, anchorDay);
          rowChanged = true;
          continue;
        }

        const result = createInvoice({
          clientId: cellText_(row[cols.client]),
          items: parsed.items,
          invoiceDate: nextIssue,
          dueDate: addDaysToKey_(nextIssue, dueInDays),
          notes: cols.notes === -1 ? '' : cellText_(row[cols.notes]),
          recurringId: recurringId
        });

        if (!result.success) {
          problems.push(recurringId + ' (' + nextIssue + '): ' + result.error);
          break;
        }

        alreadyIssued[key] = result.invoiceNumber;
        lastInvoiceId = result.invoiceNumber;
        created.push({
          recurringId: recurringId,
          invoiceId: result.invoiceNumber,
          invoiceDate: nextIssue,
          currency: result.currency
        });
        issuedForThisRow++;
        rowChanged = true;
        nextIssue = advanceSchedule_(nextIssue, frequency, anchorDay);
      }

      // Only the cells that changed are written, so formulas and formats elsewhere in the row stay.
      if (rowChanged) {
        const rowNumber = i + 1;
        if (nextIssue) sheet.getRange(rowNumber, cols.next + 1).setValue(Utilities.parseDate(nextIssue, timeZone, 'yyyy-MM-dd'));
        if (cols.lastInvoice !== -1) sheet.getRange(rowNumber, cols.lastInvoice + 1).setValue(lastInvoiceId);
        if (cols.lastGenerated !== -1 && issuedForThisRow > 0) sheet.getRange(rowNumber, cols.lastGenerated + 1).setValue(new Date());
      }
    }
    SpreadsheetApp.flush();

    return {
      success: true,
      created: created,
      skipped: skipped,
      problems: problems,
      stillDue: stillDue,
      message: created.length === 0
        ? 'Nothing was due. No invoices were created.'
        : created.length + ' invoice' + (created.length === 1 ? '' : 's') + ' created.'
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * Map of "recurringId|yyyy-MM-dd" to the invoice id already issued for it.
 */
function existingRecurringKeys_(invoicesSheet) {
  const keys = {};
  const rows = invoicesSheet.getDataRange().getValues();
  if (rows.length < 2) return keys;

  const headers = rows[0];
  const idCol = headerIndex_(headers, 'Invoice ID');
  const recurringCol = headerIndex_(headers, 'Recurring ID');
  const dateCol = headerIndex_(headers, 'Invoice Date');
  if (recurringCol === -1 || dateCol === -1) return keys;

  const timeZone = userTimeZone_();
  for (let i = 1; i < rows.length; i++) {
    const recurringId = cellText_(rows[i][recurringCol]);
    if (!recurringId) continue;
    const date = toDateKey_(rows[i][dateCol], timeZone);
    if (!date) continue;
    keys[recurringId + '|' + date] =
      idCol === -1 ? 'an earlier invoice' : String(rows[i][idCol] || 'an earlier invoice');
  }
  return keys;
}

/**
 * Menu entry. Reports exactly what was created, skipped and refused.
 */
function runRecurringInvoices() {
  const ui = getUiSafe_();
  const result = generateRecurringInvoices();

  if (!result.success) {
    if (ui) ui.alert('Recurring invoices', result.error, ui.ButtonSet.OK);
    return result;
  }

  const lines = [result.message];
  if (result.created.length > 0) {
    lines.push('');
    result.created.slice(0, 12).forEach(c => {
      lines.push('• ' + c.invoiceId + ' — ' + c.recurringId + ' dated ' + c.invoiceDate + ' (' + c.currency + ')');
    });
    if (result.created.length > 12) lines.push('…and ' + (result.created.length - 12) + ' more.');
  }
  if (result.skipped.length > 0) {
    lines.push('');
    lines.push('Skipped:');
    result.skipped.slice(0, 8).forEach(s => lines.push('• ' + s));
  }
  if (result.problems.length > 0) {
    lines.push('');
    lines.push('Not generated:');
    result.problems.slice(0, 8).forEach(p => lines.push('• ' + p));
  }

  if (ui) ui.alert('Recurring invoices', lines.join('\n'), ui.ButtonSet.OK);
  return result;
}
