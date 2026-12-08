# Changelog

## 1.1.0 - 2026-12-08

### Fixed

- **The sidebar could not load anything**: the client, item and invoice lists and the result of **Create invoice** contained `Date` objects, which `google.script.run` turns into `null`, so the sidebar failed even though an invoice had been saved (inviting duplicates). All responses are now plain data (dates as `yyyy-MM-dd` text, money as numbers and display text).
- **Setup Sheets erased your data** when you answered Yes (Clients, Items, Invoices, and now Payments and Recurring Invoices too). It now only creates missing sheets; for a sheet you already have it appends the columns a newer version needs after your last column and changes nothing else.
- Invoice, due and payment dates were saved at midnight UTC, so they showed one day early west of UTC; "today", the ageing buckets and the recurring schedule used the script's time zone instead of the spreadsheet's. Every date is now read and written in the spreadsheet's time zone, and the manifest no longer pins a time zone (`Etc/UTC`).
- Invoice numbers could repeat after the last invoice was deleted and were fixed to `INV-`. Numbering now continues from the highest number ever used and follows the prefix you choose in Invoice Settings.
- Invoice math: lines were not rounded to the currency's smallest unit (1.5 x 33.33 became 49.99, not 50.00), quantities and prices were not validated, and unit prices typed in the sidebar were not checked. Lines are now rounded per line, tax once per rate, in the client's currency decimals, with clear error messages.
- The sidebar's **Remove** button threw "Cannot read properties of undefined" after another row had been removed and the item data got out of step with the rows; the price went into the wrong row. Rows are now handled by element. Rows without an item were silently dropped; the sidebar now asks you to choose an item or remove the row.
- With the tax set **per line**, every line was taxed at 0% unless you typed a rate (the item's Tax Rate was never used). The item's own rate (else the document rate) is now filled in.
- Only the exact text "Yes" counted as an active item, hiding items marked "yes", TRUE or left empty.
- Status handling: any status text and unknown invoice numbers were accepted ("Paid" without a paid amount); emailing a cancelled invoice marked it Sent. Statuses are validated, Paid goes through the payments ledger, and only a Draft becomes Sent when emailed.
- The invoice PDF folder id was stored for the whole spreadsheet, but with the `drive.file` scope each user can only open folders InvoiceFlow created for them, so a second user created a new folder every time. It is now stored per user. Emails attached a PDF saved earlier, which could show out-of-date payments; a fresh PDF is generated for each email.
- Payments: the whole invoice row was rewritten from values read earlier (formulas in that row were replaced by values); payment dates were UTC midnights; payment IDs collided after PAY-9999; payments were accepted for cancelled invoices. Only the paid, balance, status and paid-date cells are written now.
- Recurring invoices: an empty "Due In (days)" was indistinguishable from 0, the whole definition block was rewritten after each run, and the run took the document lock twice. Blank follows the client's payment terms, an explicit 0 means due on issue, only changed cells are written and the lock is re-entrant.
- Text that looks like a formula typed into invoice notes or a payment's method, reference or notes was stored as a live formula; it is now stored as text.
- Unknown currency codes were silently replaced by the default currency in the document settings and the conversion sheet, and invoices from version 1.0 without a currency were shown in NGN instead of the document currency. Unknown codes are now rejected and old rows use the document currency.
- Example clients used real-looking addresses (john@acme.com); they now use `example.com` and are labelled as examples.
- Errors were shown in `alert()` boxes (or only in the console), the email address was asked with `prompt()` and success messages disappeared after 3 seconds or were wiped by the list reload. Messages are now shown in the sidebar, and the email form is part of the invoice card, prefilled with the client's address.
- "Recent Invoices" showed the 10 oldest invoices with client IDs; it now shows the newest 50 with client names, due dates and Overdue badges. Default dates came from `toISOString()` (UTC), so in the evening west of UTC the invoice was dated tomorrow; the due date was always +30 days. The first item row was added after a fixed one-second delay.
- The Help menu item showed a plain alert listing features; it is now a dialog with step-by-step instructions. **Quick Invoice** only showed a message; it now opens the form for the selected client.
- The conversion sheet listed totals of invoices with a readable due date but converted all of them; both now use the same amounts, and cancelled invoices are left out.

### Added

- Dialogs and layout: **Invoice Settings** dialog (business name, address, email used as reply-to, phone, tax ID, invoice prefix, default payment terms, payment instructions, footer), **Help** dialog, shared styles, a 300 px sidebar with collapsible sections for payments, outstanding balances, recurring invoices and currency and tax.
- **Quick Invoice for Selected Client** opens the form with the client of the selected Clients row.
- **Cancel invoice** (for an invoice without payments; asks for a second click) and a Cancelled status that leaves the invoice out of the outstanding amounts.
- A professional PDF layout built from the invoice record: business details, tax ID, billing address, line items with name, description and unit, one tax line per rate, payments received, paid and balance due, notes, payment instructions and footer. The PDF is converted from HTML with `Utilities.newBlob(...).getAs('application/pdf')`, which needs no Google Docs access.
- Live totals in the sidebar that use the same math as the server (the client's currency and the document tax), an inline email form per invoice, and a "Setup" button in the sidebar when sheets are missing.
- Column dropdowns and notes (invoice status, item Active, client currency, recurring frequency and Active) and formats for dates.
- Unit tests (`test/invoiceflow.test.mjs`), browser flow tests (`test-ui/invoiceflow-flows.test.mjs`), README, TESTING.md and the marketplace listing data.

### Changed

- OAuth scopes: removed `documents` (the PDF is now converted from HTML instead of being built in a temporary Google Doc); the add-on needs `spreadsheets.currentonly`, `script.container.ui`, `drive.file` and `script.send_mail`.
- `getClients()`, `getItems()` and `getInvoices()` return normalised plain objects (`id`, `companyName`, `currency`, ...) instead of rows keyed by header text.
- Line items are stored as JSON in the Invoices sheet's *Line Items* column with the item's name, description and unit (the form version 1.0 did not store them at all).
- Setting the document currency or a client's currency, the tax (preset, label, rate, once or per line), payments with a *Payments* sheet, ageing and the recurring generator are kept from the add-on's August 2026 revision.

### Removed

- **Manage Templates**: it created a Drive folder and listed Google Docs in it, and told you that a template named "Default Invoice Template" with `{{ClientName}}`-style merge fields would be used, but nothing ever read a template. With the `drive.file` scope the add-on also cannot see Docs you put in a folder it created, so the feature could not work as described. The invoice layout is fixed; business details and texts come from **Invoice Settings**.
- The `documents` scope, the temporary Google Doc used to build each PDF, and the unused `Invoice Items` sheet (never created by the August 2026 revision either).
- The currency symbol field of Invoice Settings (the currency comes from the document and client currencies).

## 1.0.0

- Original release.
