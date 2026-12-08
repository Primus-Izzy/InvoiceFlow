# InvoiceFlow

Create, send and track invoices from Google Sheets: itemized PDF invoices, emailed to your clients, with your clients and products kept in your spreadsheet.

**Author:** [Isreal Oyarinde](https://github.com/Primus-Izzy) · **Repository:** https://github.com/Primus-Izzy/InvoiceFlow · **Website:** https://primus-izzy.github.io/InvoiceFlow/

## Features

- **Setup Sheets**: creates *Clients*, *Items*, *Invoices*, *Payments* and *Recurring Invoices* sheets with headers, formats, dropdowns and notes. New Clients and Items sheets start with a few rows marked "example". Running setup again never erases or changes your data; for a sheet you already have it only adds columns that a newer version needs, after your last column.
- **Create invoices in the sidebar**: pick a client and items from your sheets, adjust quantities and prices, and see the subtotal, tax and total update as you type. The invoice date defaults to today and the due date follows the client's payment terms ("Net 15", "Due on receipt"...).
- **Currency per client**: the document has a currency (default NGN, 43 fiat and crypto currencies are supported) and every client can be invoiced in its own. An invoice is totalled and formatted in its client's currency; a currency code InvoiceFlow does not know is an error, not a silent fallback. Totals are never added across currencies.
- **Configurable tax**: presets for many countries (Nigeria, Ghana, Kenya, South Africa, UK, Ireland, Germany, France, Netherlands, UAE, Saudi Arabia, India's GST slabs, Australia, New Zealand, Singapore, Canada, US sales tax) or your own label and rate. The default is **no tax**. Tax applies once to the invoice total, or per line at each line's own rate (the item's Tax Rate in the Items sheet, else the document rate). The label, rate and basis are stored on the invoice and printed on the PDF.
- **Correct invoice math**: each line is quantity x unit price rounded to the currency's smallest unit (cents for most currencies, whole yen for JPY); tax is calculated per tax rate and rounded once per rate; total = subtotal + tax.
- **Sequential invoice numbers** (INV-001, INV-002...) with your own prefix; numbers are never reused, even after you delete an invoice.
- **PDF invoices** saved in an "InvoiceFlow Invoices" folder in your Google Drive, with your business details, the client's billing address, the line items, tax lines, total, payments received, balance due, notes and payment instructions. A new PDF replaces the earlier one of the same invoice.
- **Email invoices** with a fresh PDF attached, sent from your Google account to the client's email address (or any address you enter) with a standard or custom message. Draft invoices become Sent.
- **Payments**: record full or partial payments (sidebar: *Record a payment*, or *Settle in full* on an invoice). Each payment is a row in the *Payments* sheet; the invoice's Paid Amount, Balance and Status (Partly Paid, Paid) are recalculated from those rows. A payment larger than the balance is refused.
- **Outstanding and ageing**: *Ageing Summary* (menu) and the *Outstanding* panel group what is owed into Current, 1-30, 31-60, 61-90 and 90+ days past due, separately for each currency. *Write conversion sheet* adds a sheet that converts each currency's outstanding total with `GOOGLEFINANCE` (indicative: those rates lag the market by 10-20 minutes).
- **Recurring invoices**: define them in the *Recurring Invoices* sheet (weekly, fortnightly, monthly, quarterly or yearly) and run *Generate Due Recurring Invoices*. Each date is issued once, even if you run it twice or a run was interrupted; rows that cannot be billed are reported by name.
- **Cancel an invoice** that has no payments (it stays in the sheet and leaves the outstanding totals).
- **Quick Invoice for Selected Client**: click a client's row in the Clients sheet and open the invoice form with that client already selected.
- **Invoice Settings**: business name, address, email (used as reply-to), phone, tax ID, invoice number prefix, default payment terms, payment instructions and footer.
- **Help** dialog with step-by-step instructions.

Dates are saved and compared in the spreadsheet's time zone (File > Settings).

**Not included:** custom Google Docs invoice templates (the PDF layout is fixed), automatic overdue reminders, and automatic currency conversion of invoices.

## Your sheets

| Sheet | What it holds |
|---|---|
| Clients | One client per row. **Client ID** (e.g. CLT003) and Company Name are needed for a client to appear in the sidebar. Email is the default recipient; Payment Terms such as "Net 30" set the due date; Currency (a dropdown) is the currency the client is invoiced in. |
| Items | Your products and services: **Item Name**, **Unit Price**, Unit, and Tax Rate in percent (used when the tax is set per line; empty = the document rate). Set Active to No to hide an item. |
| Invoices | One row per invoice: number, client, currency, dates, status, subtotal, tax label, rate, basis and amount, total, paid amount, balance, the Drive ID of the last PDF, when it was emailed and paid, notes, the recurring definition it came from, and the line items (JSON). |
| Payments | One row per payment: payment ID, invoice, date, amount, currency, method, reference, notes. |
| Recurring Invoices | One row per recurring definition: client, frequency, start / end / next issue date, days until due, Active, and the lines as text: `Description \| Quantity \| Unit price \| Tax %` (tax optional), one item per line. |

You can edit the Clients and Items sheets directly. The Status column of the Invoices sheet has a dropdown; if you change a status or a paid amount by hand, remember that recording a payment recalculates both from the Payments sheet.

## Install

**Google Workspace Marketplace:** coming soon.

### Try it from source

**(a) Without any tools**

1. Create a new Google Sheets spreadsheet.
2. Open **Extensions > Apps Script**.
3. For each file in [`src/`](src/), create a file with the same name in the Apps Script editor and paste its contents: the script files `Code.gs`, `Currency.gs`, `Tax.gs`, `Payments.gs` and `Recurring.gs`, and the HTML files `sidebar.html`, `settings.html`, `help.html` and `styles.html` (enter the name without `.html`).
4. Open **Project Settings**, tick **Show "appsscript.json" manifest file in editor**, then replace the contents of `appsscript.json` with [`src/appsscript.json`](src/appsscript.json).
5. Save, then reload the spreadsheet. The InvoiceFlow menu appears under **Extensions**.

**(b) With clasp**

```bash
npm install
npm run deploy -- login     # sign in to Google once
npm run deploy -- setup     # creates the Apps Script project and .clasp.json
npm run deploy -- push      # uploads src/
```

Then, in the Apps Script editor (`npm run deploy -- open`), choose **Deploy > Test deployments > Install** and open a spreadsheet to try it.

## Usage

1. **Extensions > InvoiceFlow > Setup Sheets.** The five sheets are created. Replace the example clients and items with your own (keep a Client ID for every client).
2. **Extensions > InvoiceFlow > Invoice Settings**: enter your business name, address, email, tax ID, invoice number prefix and payment instructions.
3. **Extensions > InvoiceFlow > Open InvoiceFlow** opens the sidebar. Open **Currency & tax** to choose the document currency and the tax. (Or click a client's row in the Clients sheet and choose **Quick Invoice for Selected Client**.)
4. **Create an invoice**: choose the client (its currency can be changed with **Save client currency**), check the dates, choose an item in each row (the price comes from the Items sheet and can be changed), use **Add item** / **Remove** as needed, add notes, then click **Create invoice**. It is saved as a Draft with the next invoice number.
5. **Send it**: in the invoice list, click **PDF** to save the invoice in your Drive (the sidebar shows a link), or **Email**, check the address and message, and click **Send invoice**.
6. **Get paid**: use **Record a payment** for a part or all of the balance, or **Settle in full** on the invoice. Overdue invoices are highlighted; the **Outstanding** panel and **Ageing Summary** show what is owed.
7. **Recurring**: add a row to the *Recurring Invoices* sheet, then choose **Generate Due Recurring Invoices** (or use the **Recurring invoices** panel in the sidebar).
8. **Extensions > InvoiceFlow > Help** explains every step.

## Permissions

| Scope | Why |
|---|---|
| `https://www.googleapis.com/auth/spreadsheets.currentonly` | Read your clients and items and save invoices in the spreadsheet where you use InvoiceFlow. It cannot open any other spreadsheet. |
| `https://www.googleapis.com/auth/script.send_mail` | Send invoice emails with the PDF attached, from your Google account, when you click Send invoice. InvoiceFlow cannot read your email. |
| `https://www.googleapis.com/auth/drive.file` | Create the "InvoiceFlow Invoices" folder and save invoice PDFs in it. InvoiceFlow can only access files and folders it created; it cannot see your other Drive files. |
| `https://www.googleapis.com/auth/script.container.ui` | Show the InvoiceFlow menu, the sidebar, the Settings and Help dialogs and messages inside Google Sheets. |

## Privacy

InvoiceFlow works only with the spreadsheet you use it in. Clients, items, invoices, payments and recurring definitions stay in that spreadsheet in your Google account; your business details, currency and tax settings are stored in the spreadsheet's document properties, and the ID of your PDF folder in your user properties. Currency conversion, when you ask for it, is a `GOOGLEFINANCE` formula that Google Sheets itself evaluates; no data leaves Google. PDFs are saved in your own Google Drive. An email is sent only when you click Send invoice, from your Google account to the address you confirm. InvoiceFlow does not call any external service and does not collect, send or share any data.

## Development

```bash
npm install
npm test          # static checks, runtime smoke tests and unit tests (node:test)
npm run test:ui   # renders the sidebar and dialogs in headless Chromium (needs: npx playwright install chromium)
npm run check     # readable static-check report
```

Layout:

- `src/` - the add-on: `Code.gs` (invoices, PDF, email, settings), `Currency.gs`, `Tax.gs`, `Payments.gs`, `Recurring.gs`, `sidebar.html`, `settings.html`, `help.html`, `styles.html` (shared CSS), `appsscript.json`
- `test/` - unit tests (`invoiceflow.test.mjs`) plus the generic static and smoke tests
- `test-ui/` - browser tests: every sidebar and dialog, and the sidebar flows (`invoiceflow-flows.test.mjs`)
- `tools/` - static checker, Apps Script mock runtime, UI harness and clasp deploy helper
- `specs/` - original design notes (they describe more than is implemented: custom Docs templates and automated reminders are not)

See [TESTING.md](TESTING.md) for the test report and [CHANGELOG.md](CHANGELOG.md) for changes.

## Contributing

Issues and pull requests are welcome on GitHub: https://github.com/Primus-Izzy/InvoiceFlow. Please run `npm test` and `npm run test:ui` before opening a pull request.

## License

MIT. See [LICENSE](LICENSE).
