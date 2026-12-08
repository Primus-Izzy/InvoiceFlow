/**
 * Payment tracking for InvoiceFlow.
 *
 * Payments are recorded as their own rows rather than as a running total on the
 * invoice, so a partial payment history survives and the amount outstanding is
 * always derived from what was actually recorded. Nothing here estimates: an
 * invoice with no payment rows is reported as unpaid, not as "probably paid".
 *
 * Totals are grouped by currency and never added across currencies — summing
 * naira and dollars would produce a number that means nothing.
 */

const PAYMENT_HEADERS = [
  'Payment ID', 'Invoice ID', 'Payment Date', 'Amount', 'Currency',
  'Method', 'Reference', 'Notes', 'Recorded At'
];

const PAYMENT_SEQ_PROP = 'invoiceflow.paymentSequence';

// Money is compared with a tolerance of half the smallest unit InvoiceFlow
// stores, so floating point cannot leave an invoice a hundredth of a kobo short.
const PAYMENT_EPSILON = 0.005;

const AGEING_BUCKETS = ['Current', '1-30', '31-60', '61-90', '90+'];

/**
 * Formats the Payments sheet (headers and the sheet itself are created by Setup Sheets, which never
 * clears an existing sheet).
 */
function setupPaymentsSheet(sheet) {
  const rows = Math.max(sheet.getMaxRows() - 1, 1);
  sheet.getRange(2, PAYMENT_HEADERS.indexOf('Payment Date') + 1, rows, 1).setNumberFormat('yyyy-mm-dd');
  sheet.getRange(2, PAYMENT_HEADERS.indexOf('Recorded At') + 1, rows, 1).setNumberFormat('yyyy-mm-dd hh:mm');
  sheet.getRange(1, PAYMENT_HEADERS.indexOf('Invoice ID') + 1).setNote('The Invoice ID this payment belongs to. Use the sidebar to record payments; the invoice\'s Paid Amount, Balance and Status are recalculated from these rows.');
}

/**
 * Next payment id. A document-property counter rather than a row count, because
 * a row count reissues an id as soon as a row is deleted.
 */
function nextPaymentId_() {
  const props = PropertiesService.getDocumentProperties();
  const current = parseInt(props.getProperty(PAYMENT_SEQ_PROP), 10);
  const next = (isNaN(current) ? 0 : current) + 1;
  props.setProperty(PAYMENT_SEQ_PROP, String(next));
  return 'PAY-' + (next < 1000 ? ('000' + next).slice(-4) : String(next));
}

/**
 * Every payment recorded against one invoice, oldest first.
 */
function getPaymentsForInvoice_(invoiceId) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.PAYMENTS_SHEET_NAME);
  if (!sheet) return [];

  const data = sheet.getDataRange().getValues();
  if (data.length < 2) return [];

  const headers = data[0];
  const idCol = headerIndex_(headers, 'Invoice ID');
  const dateCol = headerIndex_(headers, 'Payment Date');
  const amountCol = headerIndex_(headers, 'Amount');
  const currencyCol = headerIndex_(headers, 'Currency');
  const methodCol = headerIndex_(headers, 'Method');
  const refCol = headerIndex_(headers, 'Reference');
  const paymentIdCol = headerIndex_(headers, 'Payment ID');
  if (idCol === -1 || amountCol === -1) return [];

  const wanted = String(invoiceId);
  const payments = [];
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][idCol]) !== wanted) continue;
    payments.push({
      paymentId: paymentIdCol === -1 ? '' : String(data[i][paymentIdCol] || ''),
      date: dateCol === -1 ? '' : data[i][dateCol],
      amount: Number(data[i][amountCol]) || 0,
      currency: currencyCol === -1 ? '' : String(data[i][currencyCol] || ''),
      method: methodCol === -1 ? '' : String(data[i][methodCol] || ''),
      reference: refCol === -1 ? '' : String(data[i][refCol] || '')
    });
  }
  return payments;
}

/**
 * Payments against one invoice, for the sidebar.
 */
function getInvoicePayments(invoiceId) {
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.PAYMENTS_SHEET_NAME);
    if (!sheet) {
      return { success: false, error: 'Payments sheet not found. Please run Setup Sheets first.' };
    }

    const located = findInvoiceRow_(invoiceId);
    const currency = invoiceCurrency_(cellValue_(located, 'currency'));
    const payments = getPaymentsForInvoice_(invoiceId).map(p => ({
      paymentId: p.paymentId,
      date: formatInvoiceDate_(p.date),
      amount: p.amount,
      amountText: formatMoney(p.amount, currency),
      method: p.method,
      reference: p.reference
    }));

    const paid = payments.reduce((sum, p) => sum + p.amount, 0);
    const total = parseNumber_(cellValue_(located, 'totalamount')) || 0;

    return {
      success: true,
      invoiceId: String(invoiceId),
      currencyCode: currency.code,
      payments: payments,
      paidText: formatMoney(roundMoney_(paid, currency), currency),
      totalText: formatMoney(roundMoney_(total, currency), currency),
      outstandingText: formatMoney(roundMoney_(total - paid, currency), currency)
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/** The value of a column (by normalized header name) of a located invoice row. */
function cellValue_(located, key) {
  return located.index[key] === undefined ? '' : located.values[located.index[key]];
}

/**
 * Records a payment - full or partial - against an invoice, then rewrites that
 * invoice's paid amount, balance and status from the payment rows themselves.
 *
 * Refuses an amount larger than the outstanding balance rather than quietly
 * creating a negative balance, and names the actual balance in the error.
 */
function recordPayment(payment) {
  try {
    return withDocumentLock_(() => {
      const input = payment || {};
      const invoiceId = String(input.invoiceId || '').trim();
      if (!invoiceId) {
        return { success: false, error: 'An invoice must be chosen before a payment can be recorded.' };
      }

      const amount = parseNumber_(input.amount);
      if (amount === null || amount <= 0) {
        return { success: false, error: 'Enter a payment amount greater than zero.' };
      }

      const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
      const timeZone = spreadsheet.getSpreadsheetTimeZone();
      const paymentsSheet = spreadsheet.getSheetByName(CONFIG.PAYMENTS_SHEET_NAME);
      if (!paymentsSheet) {
        return { success: false, error: 'Payments sheet not found. Please run Setup Sheets first.' };
      }

      const located = findInvoiceRow_(invoiceId);
      if (located.index.balance === undefined || located.index.paidamount === undefined) {
        return {
          success: false,
          error: 'The Invoices sheet is missing the Paid Amount or Balance column. Run Setup Sheets to add it.'
        };
      }
      const number = cellText_(cellValue_(located, 'invoiceid'));
      if (cellText_(cellValue_(located, 'status')) === 'Cancelled') {
        return { success: false, error: 'Invoice ' + number + ' is cancelled, so no payment can be recorded against it.' };
      }

      const currency = invoiceCurrency_(cellValue_(located, 'currency'));
      const total = parseNumber_(cellValue_(located, 'totalamount')) || 0;
      const alreadyPaid = getPaymentsForInvoice_(number).reduce((sum, p) => sum + p.amount, 0);
      const outstanding = roundMoney_(total - alreadyPaid, currency);

      if (amount > outstanding + PAYMENT_EPSILON) {
        return {
          success: false,
          error: 'That payment of ' + formatMoney(amount, currency) + ' is more than the ' +
            formatMoney(outstanding, currency) + ' outstanding on invoice ' + number +
            '. Record the outstanding amount, or correct the invoice total first.'
        };
      }

      const dateKey = input.date ? dateKeyFromInput_(input.date) : todayKey_(timeZone);
      if (!dateKey) {
        return { success: false, error: 'The payment date could not be read. Use the date picker.' };
      }
      const paymentDate = Utilities.parseDate(dateKey, timeZone, 'yyyy-MM-dd');

      const method = String(input.method || '').trim();
      const reference = String(input.reference || '').trim();
      const notes = String(input.notes || '').trim();
      if (method.length > 100 || reference.length > 200 || notes.length > 500) {
        return { success: false, error: 'The method, reference or notes are too long.' };
      }

      const paymentId = nextPaymentId_();
      const rounded = roundMoney_(amount, currency);
      paymentsSheet.appendRow([
        paymentId,
        number,
        paymentDate,
        rounded,
        currency.code,
        textCell_(method),
        textCell_(reference),
        textCell_(notes),
        new Date()
      ]);

      const amountColumn = headerIndex_(PAYMENT_HEADERS, 'Amount') + 1;
      paymentsSheet.getRange(paymentsSheet.getLastRow(), amountColumn)
        .setNumberFormat(currencyNumberFormat(currency));

      // Recompute from the payment rows rather than incrementing, so a manually
      // edited or deleted payment row is reflected instead of drifting.
      const paid = roundMoney_(
        getPaymentsForInvoice_(number).reduce((sum, p) => sum + p.amount, 0), currency);
      const balance = roundMoney_(total - paid, currency);
      const settled = balance <= PAYMENT_EPSILON;

      setCellByHeader_(located, 'paidamount', paid);
      setCellByHeader_(located, 'balance', balance);
      setCellByHeader_(located, 'status', settled ? 'Paid' : 'Partly Paid');
      setCellByHeader_(located, 'paiddate', settled ? paymentDate : '');
      SpreadsheetApp.flush();

      return {
        success: true,
        paymentId: paymentId,
        message: 'Recorded ' + formatMoney(rounded, currency) + ' against ' + number +
          '. Outstanding is now ' + formatMoney(balance, currency) + '.',
        paidText: formatMoney(paid, currency),
        balanceText: formatMoney(balance, currency),
        fullySettled: settled
      };
    });
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * Settles an invoice by recording a payment for exactly what is outstanding.
 *
 * "Mark paid" used to only change the status word, leaving Paid Amount and
 * Balance untouched, so the sheet said Paid while still showing money owed.
 * Going through the payments ledger keeps the two consistent.
 */
function recordFullPayment(invoiceId, method, reference) {
  try {
    const located = findInvoiceRow_(invoiceId);
    const number = cellText_(cellValue_(located, 'invoiceid'));
    const currency = invoiceCurrency_(cellValue_(located, 'currency'));
    const total = parseNumber_(cellValue_(located, 'totalamount'));
    if (total === null) {
      return { success: false, error: 'Invoice ' + number + ' has no readable total, so it cannot be settled.' };
    }

    const paid = getPaymentsForInvoice_(number).reduce((sum, p) => sum + p.amount, 0);
    const outstanding = roundMoney_(total - paid, currency);

    if (outstanding <= PAYMENT_EPSILON) {
      return {
        success: false,
        error: 'Invoice ' + number + ' already has nothing outstanding (' +
          formatMoney(outstanding, currency) + ').'
      };
    }

    return recordPayment({
      invoiceId: number,
      amount: outstanding,
      date: todayKey_(),
      method: method || 'Marked paid in full',
      reference: reference || '',
      notes: ''
    });
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * Which ageing bucket an unpaid invoice falls in, from days past its due date.
 */
function ageingBucketFor_(daysOverdue) {
  if (daysOverdue <= 0) return 'Current';
  if (daysOverdue <= 30) return '1-30';
  if (daysOverdue <= 60) return '31-60';
  if (daysOverdue <= 90) return '61-90';
  return '90+';
}

/**
 * Amount outstanding per invoice, bucketed by how overdue it is, grouped by
 * currency. Invoices whose due date cannot be read are listed separately rather
 * than being assigned to a bucket on a guess.
 */
function getAgeingReport() {
  try {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const invoicesSheet = spreadsheet.getSheetByName(CONFIG.INVOICES_SHEET_NAME);
    if (!invoicesSheet) {
      return { success: false, error: 'Invoices sheet not found. Please run Setup Sheets first.' };
    }

    const rows = invoicesSheet.getDataRange().getValues();
    if (rows.length < 2) {
      return {
        success: true, generatedAt: new Date().toISOString(), currencies: [],
        undatedInvoices: [], message: 'No invoices have been created yet.'
      };
    }

    const headers = rows[0];
    const idCol = headerIndex_(headers, 'Invoice ID');
    const clientCol = headerIndex_(headers, 'Client ID');
    const dueCol = headerIndex_(headers, 'Due Date');
    const balanceCol = headerIndex_(headers, 'Balance');
    const currencyCol = headerIndex_(headers, 'Currency');
    const statusCol = headerIndex_(headers, 'Status');

    if (idCol === -1 || balanceCol === -1) {
      return {
        success: false,
        error: 'The Invoices sheet is missing an Invoice ID or Balance column, so ageing cannot be calculated.'
      };
    }

    const today = todayKey_();
    const groups = {};
    const undated = [];

    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      const invoiceId = String(row[idCol] || '');
      if (!invoiceId) continue;
      if (statusCol !== -1 && cellText_(row[statusCol]) === 'Cancelled') continue;

      const balance = Number(row[balanceCol]);
      if (!isFinite(balance) || balance <= PAYMENT_EPSILON) continue;

      const code = invoiceCurrency_(currencyCol === -1 ? '' : row[currencyCol]).code;
      if (!groups[code]) {
        groups[code] = { currencyCode: code, buckets: {}, invoices: [], outstanding: 0, count: 0 };
        AGEING_BUCKETS.forEach(b => { groups[code].buckets[b] = { amount: 0, count: 0 }; });
      }
      const group = groups[code];

      const due = dueCol === -1 ? '' : toDateKey_(row[dueCol]);
      if (!due) {
        undated.push({
          invoiceId: invoiceId,
          clientId: clientCol === -1 ? '' : String(row[clientCol] || ''),
          currencyCode: code,
          balance: balance
        });
        continue;
      }

      const daysOverdue = daysBetweenKeys_(due, today);
      const bucket = ageingBucketFor_(daysOverdue);
      group.buckets[bucket].amount += balance;
      group.buckets[bucket].count += 1;
      group.outstanding += balance;
      group.count += 1;
      group.invoices.push({
        invoiceId: invoiceId,
        clientId: clientCol === -1 ? '' : String(row[clientCol] || ''),
        status: statusCol === -1 ? '' : String(row[statusCol] || ''),
        dueDate: formatInvoiceDate_(row[dueCol]),
        daysOverdue: daysOverdue > 0 ? daysOverdue : 0,
        bucket: bucket,
        balance: balance
      });
    }

    const currencies = Object.keys(groups).sort().map(code => {
      const group = groups[code];
      const currency = getCurrency(code);
      return {
        currencyCode: code,
        currencyName: currency.name,
        invoiceCount: group.count,
        outstandingText: formatMoney(roundMoney_(group.outstanding, currency), currency),
        buckets: AGEING_BUCKETS.map(name => ({
          name: name,
          count: group.buckets[name].count,
          amountText: formatMoney(roundMoney_(group.buckets[name].amount, currency), currency)
        })),
        invoices: group.invoices
          .sort((a, b) => b.daysOverdue - a.daysOverdue)
          .slice(0, 25)
          .map(inv => ({
            invoiceId: inv.invoiceId,
            clientId: inv.clientId,
            status: inv.status,
            dueDate: inv.dueDate,
            daysOverdue: inv.daysOverdue,
            bucket: inv.bucket,
            balanceText: formatMoney(roundMoney_(inv.balance, currency), currency)
          }))
      };
    });

    return {
      success: true,
      generatedAt: new Date().toISOString(),
      currencies: currencies,
      undatedInvoices: undated.map(u => ({
        invoiceId: u.invoiceId,
        clientId: u.clientId,
        balanceText: formatMoney(roundMoney_(u.balance, getCurrency(u.currencyCode)), getCurrency(u.currencyCode))
      })),
      message: currencies.length === 0
        ? 'Nothing is outstanding — every invoice with a balance has been settled.'
        : 'Outstanding balances are grouped by currency and never added across currencies.'
    };
  } catch (error) {
    return { success: false, error: error.toString() };
  }
}

/**
 * Writes the outstanding total for each currency into a sheet alongside a live
 * GOOGLEFINANCE conversion into one chosen currency.
 *
 * The conversion is a formula the spreadsheet evaluates itself, so no request
 * leaves the add-on and no extra permission is needed. The sheet states plainly
 * that those rates lag the market by 10-20 minutes; the converted figures are
 * therefore indicative, and the per-currency totals above them are the real ones.
 */
function writeOutstandingConversion(targetCurrencyCode) {
  try {
    const report = getAgeingReport();
    if (!report.success) {
      return { success: false, error: report.error };
    }
    if (!report.currencies || report.currencies.length === 0) {
      return { success: false, error: 'There is nothing outstanding to convert.' };
    }

    if (!isKnownCurrency_(targetCurrencyCode)) {
      return { success: false, error: 'Unsupported currency code: ' + targetCurrencyCode };
    }
    const target = getCurrency(targetCurrencyCode);
    const sheetName = CONFIG.CONVERSION_SHEET_NAME;
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    let sheet = spreadsheet.getSheetByName(sheetName);
    if (sheet) {
      sheet.clear();
    } else {
      sheet = spreadsheet.insertSheet(sheetName);
    }

    sheet.getRange(1, 1, 1, 2).setValues([['Outstanding by currency', '']]);
    sheet.getRange(1, 1).setFontWeight('bold');
    sheet.getRange(2, 1, 1, 2).setValues([['Currency', 'Outstanding']]);
    sheet.getRange(2, 1, 1, 2).setFontWeight('bold');

    // Raw amounts (everything with a balance, including invoices whose due date cannot be read).
    const rows = report.currencies.map(group => [group.currencyCode, outstandingAmountFor_(group.currencyCode)]);
    sheet.getRange(3, 1, rows.length, 2).setValues(rows);
    rows.forEach((pair, i) => {
      sheet.getRange(3 + i, 2).setNumberFormat(currencyNumberFormat(getCurrency(pair[0])));
    });

    let row = 3 + rows.length + 1;
    report.currencies.forEach(group => {
      const amount = outstandingAmountFor_(group.currencyCode);
      row = writeConversionBlock(sheet, row, amount, group.currencyCode, target.code);
    });

    sheet.getRange(row, 1)
      .setValue('Converted figures are indicative. The per-currency totals above are the amounts actually owed.')
      .setFontStyle('italic').setFontSize(9).setFontColor('#666666');

    sheet.autoResizeColumns(1, 2);

    return {
      success: true,
      sheetName: sheetName,
      message: 'Wrote outstanding totals and a live ' + target.code +
        ' conversion to the "' + sheetName + '" sheet. Those rates lag the market by about 10-20 minutes.'
    };
  } catch (error) {
    return { success: false, error: error.toString() };
  }
}

/**
 * Raw outstanding total for one currency, unformatted.
 */
function outstandingAmountFor_(currencyCode) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.INVOICES_SHEET_NAME);
  if (!sheet) return 0;

  const rows = sheet.getDataRange().getValues();
  if (rows.length < 2) return 0;

  const headers = rows[0];
  const balanceCol = headerIndex_(headers, 'Balance');
  const currencyCol = headerIndex_(headers, 'Currency');
  const statusCol = headerIndex_(headers, 'Status');
  if (balanceCol === -1) return 0;

  let total = 0;
  const wanted = String(currencyCode).toUpperCase();
  for (let i = 1; i < rows.length; i++) {
    const code = invoiceCurrency_(currencyCol === -1 ? '' : rows[i][currencyCol]).code;
    if (code !== wanted) continue;
    if (statusCol !== -1 && cellText_(rows[i][statusCol]) === 'Cancelled') continue;
    const balance = Number(rows[i][balanceCol]);
    if (isFinite(balance) && balance > PAYMENT_EPSILON) total += balance;
  }
  return roundMoney_(total, getCurrency(wanted));
}

/**
 * Menu entry: the same ageing figures in a dialog-free alert.
 */
function showAgeingSummary() {
  const ui = getUiSafe_();
  const report = getAgeingReport();

  if (!report.success) {
    if (ui) ui.alert('Ageing', report.error, ui.ButtonSet.OK);
    return report;
  }

  const lines = [];
  if (report.currencies.length === 0) {
    lines.push(report.message);
  } else {
    report.currencies.forEach(group => {
      lines.push(group.currencyCode + ' — ' + group.outstandingText + ' outstanding across ' +
        group.invoiceCount + ' invoice' + (group.invoiceCount === 1 ? '' : 's'));
      group.buckets.forEach(b => {
        lines.push('   ' + b.name + ': ' + b.amountText + ' (' + b.count + ')');
      });
    });
    lines.push('');
    lines.push('Currencies are reported separately and never totalled together.');
  }

  if (report.undatedInvoices.length > 0) {
    lines.push('');
    lines.push(report.undatedInvoices.length + ' invoice(s) have no readable due date and could not be aged.');
  }

  if (ui) ui.alert('Amount outstanding', lines.join('\n'), ui.ButtonSet.OK);
  return report;
}
