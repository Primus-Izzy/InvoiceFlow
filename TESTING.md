# InvoiceFlow test report

Version 1.1.0, tested 2026-12-08. This version starts from the owner's August 2026 revision (manifest, currency per client, configurable tax, payments with partial payments, ageing, recurring invoices) and adds the fixes of an independent review of the January code.

## How it was tested

| Layer | Command | What it covers | Result |
|---|---|---|---|
| Static checks | `npm run check` (also part of `npm test`) | Syntax, sidebar to server wiring, menu handlers, Apps Script API usage typechecked against `@types/google-apps-script`, manifest scopes, inline handlers, unescaped `innerHTML` | 0 errors, 0 warnings |
| Runtime smoke tests | `npm test` | The add-on loads, `onOpen` builds the menu in `AuthMode.NONE` and `FULL`, `onInstall` works, every menu item runs on a sample spreadsheet, alone and one after another | pass |
| Unit tests | `npm test` (`test/invoiceflow.test.mjs`) | 20 tests, listed below | 20/20 pass |
| Browser tests | `npm run test:ui` | The generic walk renders the sidebar, the Invoice Settings and the Help dialogs and clicks every button; `test-ui/invoiceflow-flows.test.mjs` drives the sidebar through real flows at 300 px width (3 tests) | pass |
| The owner's checkers | `tools/*.js` of the August revision, run on the final `src/` | see "The owner's checkers" below | pass, with two checker gaps explained |

Totals: `npm test` 35 tests, 35 pass, 0 fail; `npm run test:ui` 7 tests, 7 pass, 0 fail.

### Unit tests (`test/invoiceflow.test.mjs`)

1. **Setup**: five sheets, labelled example rows with `example.com` addresses; running setup again keeps added clients and invoices; a sheet from version 1.0 keeps its rows and only gets the Currency column (and the Payments sheet) added.
2. **Sidebar data** is plain JSON (no `Date`): clients with currency and due days from the payment terms, a warning for a client without an ID, only active items (an empty Active cell counts as active), empty Tax Rate = `null`.
3. **Totals, tax once on the total**: 7.5% on 359.97, the tax row, the stored line items with their name, description and unit.
4. **Totals, tax per line**: the typed rate, else the item's own rate, else the document rate, grouped per rate.
5. **Rounding**: 1.5 x 33.33 = 50.00, two 0.05 lines at 10% give 0.01 tax, 1.005 rounds to 1.01, JPY has no decimals.
6. **Validation**: no client, unknown client, no items, no item chosen, inactive item, quantity 0, negative price, 150% tax, 30 February, due date before the invoice date, and an unsupported client currency all return a friendly error and write nothing.
7. **Dates** are saved at midnight in the spreadsheet's zone (New York) and the due date follows Net 15; the invoice date defaults to today.
8. **Dates east of UTC** (Pacific/Auckland): invoice and due day, the invoice list and the PDF show the right day.
9. **Invoice numbers**: INV-001, INV-002; after deleting INV-002 the next is INV-003; a typed INV-041 makes the next INV-042; a new prefix gives ACME-2026-043.
10. **Currency**: a client's currency is used and saved on the Clients sheet; clearing it falls back to the document currency; unsupported codes and an unfinished tax preset are rejected.
11. **PDF**: one per-user "InvoiceFlow Invoices" folder (id in user properties), the earlier PDF of an invoice is trashed, the converted HTML contains business, tax ID, client, currency, lines, one tax line per rate, payments received, balance due, instructions and dates, and escapes the notes.
12. **Email**: an invalid address sends nothing and changes nothing; the default send goes through `MailApp` with one attachment, subject, sender name, reply-to and the amount and due date in the body; Draft becomes Sent; a Paid invoice stays Paid; no quota left gives a clear message.
13. **Payments**: partial payment (Partly Paid, outstanding amount in the message), over-payment, zero, bad date and unknown invoice are refused; the payment date is the chosen day; the history; settling in full; status changes (Paid goes through the ledger, Partly Paid and invoices with payments are protected, Cancelled invoices accept no payments); text that looks like a formula is stored as text.
14. **Invoice list**: newest first, client names, overdue detection, a summary per currency.
15. **Ageing**: buckets per currency, cancelled invoices left out, the conversion sheet with `GOOGLEFINANCE("CURRENCY:EURGBP")`, the menu summary.
16. **Recurring invoices**: issued once per date with the right day, due date and stored lines, the schedule advances, inactive, unreadable and unknown-client definitions are reported, running twice issues nothing.
17. **Recurring duplicate guard** when the schedule cell was not advanced, and an explicit "Due In (days)" of 0.
18. **Formula injection**: notes that look like formulas are stored as text.
19. **Settings and missing sheets**: validation and saving, every call explains that Setup Sheets is needed, Quick Invoice explains how to select a client and then opens the sidebar with it.
20. **Dialogs and menu**: Help and Invoice Settings open with their content (templates evaluated), the menu has no template item.

### Browser flows (`test-ui/invoiceflow-flows.test.mjs`)

1. **Create invoices**: HTML in client and item names appears as text; no horizontal scroll at 300 px; invalid forms explain what is missing; three rows, remove the first and then the last (the original TypeError) and the remaining row keeps its data; switching the tax to "per line" shows the tax column, fills each item's rate and the live preview equals the saved total; Create invoice; the form resets; the email form (prefilled, no `prompt()`), PDF link, a partial payment with its history, an over-payment message, Settle in full. No page error, console error or browser dialog.
2. **Panels**: the summary per currency, the Outstanding panel with ageing buckets, the conversion sheet, the recurring list and its run, cancelling an invoice with two clicks.
3. **Before setup** the sidebar offers Set up sheets and works afterwards.

## What the owner's version had already fixed

Of the 28 bugs of the independent review, the owner's August revision had fixed 8:

| # | Bug | Their fix | Decision |
|---|---|---|---|
| 3 | PDF was simulated (`simulated-file-id`) | `generateInvoicePDF` (Code.gs:534) builds a temporary Google Doc, exports it, trashes it | Feature kept, implementation replaced: the HTML is converted with `Utilities.newBlob(...).getAs('application/pdf')`, which removes the `documents` scope, the temporary Doc and extra Drive calls. The previous-PDF replacement and the "Open last PDF" behaviour are kept |
| 4 | Email only pretended | `emailInvoice` (Code.gs:908) sends with `MailApp`, marks Sent after the send | Kept; added sender name, reply-to, subject with the business name, fresh PDF instead of a stored one, address list validation |
| 12 | Line items not stored | `Line Items` JSON column (Code.gs:419) | Kept the column; the JSON now has the item's name, description, unit and per-line tax (it only had item IDs, so the PDF printed `ITM001`) |
| 13 | `appendRow` on a missing sheet | "Invoices sheet not found" messages | Kept (now one helper, `readTable_`) |
| 14 | Emailing a Paid invoice set it to Sent | Code.gs:959 keeps Paid and Partly Paid | Extended: only a Draft becomes Sent (a Cancelled invoice also became Sent) |
| 17 | `createAddonMenu('InvoiceFlow')` | `createAddonMenu()` | Kept |
| 21 | Unescaped `innerHTML`, invoice numbers in inline JavaScript | `escapeHtml` and `data-` attributes in sidebar.html | Kept; the rebuilt sidebar uses the same escaping |
| 27 | Hard-coded `$` | Currency module (Currency.gs) | Kept and extended (see "Features of the owner's version") |

## Bugs still present in the owner's version (fixed)

Their file:line refers to `/home/user/gsheet/InvoiceFlow/` as received (`Code.gs`, `sidebar.html`, `Payments.gs`, `Recurring.gs`, `appsscript.json`).

| # | Where (owner's) | Symptom | Fix |
|---|---|---|---|
| 1 | sidebar.html:681 | **Remove** used the row index captured when the row was created: after one removal `container.children[index]` was `undefined` and `invoiceItems.splice` removed the wrong data | Rows found with `closest('.item-line')`; data read from the rows when needed |
| 2 | sidebar.html:668 | `updateItemDetails(index)` had the same stale index; the price went into the wrong row | The changed select fills its own row |
| 5 | Code.gs:235-296, 1014-1042, sidebar.html:773 | `getClients`, `getItems`, `getInvoices` returned raw rows with `Date` cells (Created Date, Invoice Date...). `google.script.run` delivered `null`, so the client list, item list and invoice list never loaded (confirmed by running their code in the mock: all four return `null`) | Normalised plain objects, dates as `yyyy-MM-dd` text, money as numbers plus display text |
| 6 | Code.gs:455-474 | `createInvoice` returned the client row (with a `Date`): the sidebar got `null` although the invoice was saved, inviting duplicates | Returns plain data |
| 7 | Code.gs:372-391 | Lines were not rounded and the sum was rounded with `Math.round(x * 100)`: 1.5 x 33.33 = 49.99 instead of 50.00 | Per-line rounding to the currency's unit with half-up rounding that ignores floating-point noise; tax once per rate |
| 8 | Code.gs:373-374, sidebar.html:760 | Quantities and prices `Number(x) \|\| 0`: invalid values became 0 silently | Validation with messages |
| 9 | Code.gs:96-101, 138, 183, 219; Payments.gs:33; Recurring.gs:38 | Setup rebuilt every sheet from scratch when you answered Yes, erasing clients, invoices, **payments and recurring definitions** (confirmed: 1 invoice before, 0 after) | Setup only creates missing sheets and appends missing columns; never clears |
| 10 | Code.gs:403-404 | `new Date('yyyy-MM-dd')` is midnight UTC: dates showed one day early west of UTC | `Utilities.parseDate(key, spreadsheetTimeZone, 'yyyy-MM-dd')` after validating the key |
| 11 | Code.gs:316-326 | The number came from `split('-')[1]` of the highest row (broke with other prefixes, reused the number of a deleted last invoice, hard-coded `INV-`) | Highest number ever used (also stored in a property) and the prefix from Invoice Settings, under the lock |
| 15 | Code.gs:979-1009 | `updateInvoiceStatus` accepted any status text and unknown invoices (returned success) and "Paid" left Paid Amount and Balance alone | Validated statuses; Paid records a payment; "not found" error |
| 16 | Code.gs:289 | `item['Active'] === 'Yes'` hid items marked "yes", TRUE or empty | `isActive_` |
| 18 | Code.gs:1047-1052, 1210-1246 | Quick Invoice only showed a message; Manage Templates promised merge-field templates that nothing reads | Quick Invoice for Selected Client; Manage Templates removed (see below) |
| 19 | Code.gs:153-158 | Example clients at `john@acme.com`, `jane@techsolutions.com`, not labelled as examples | `example.com` and "(example)" |
| 20 | Code.gs:77-87 | Help was a plain alert | Help dialog |
| 22 | sidebar.html:760 | Rows without an item were silently dropped from the invoice | The sidebar asks to choose an item |
| 23 | sidebar.html:599-601 | Default dates from `toISOString()` (UTC) and always +30 days | Today from the server in the spreadsheet's zone; due date from the client's terms |
| 24 | sidebar.html:1176 | `setTimeout(addItem, 1000)`: the dropdown could be empty | The first row is added when the items arrive |
| 25 | sidebar.html:901, 1160-1170 | `prompt()` for the email address, `alert()` for errors, success messages removed after 3 seconds or wiped by the reload | Inline messages and an email form per invoice |
| 26 | sidebar.html:834, 850 | "Recent Invoices": the 10 oldest, client IDs | Newest 50, client names, due dates, Overdue badges |
| 28 | appsscript.json:2, 9 | Manifest pinned `Africa/Lagos` and asked for the `documents` scope | `Etc/UTC`; scopes `spreadsheets.currentonly`, `script.container.ui`, `drive.file`, `script.send_mail` |

## New bugs found in the owner's version (fixed)

| # | Where (owner's) | Symptom | Fix |
|---|---|---|---|
| N1 | Code.gs:489-507 | The PDF folder id was kept in **document** properties. With `drive.file` each user only sees folders InvoiceFlow created for them, so a second user's `getFolderById` failed, a new folder was created and the property overwritten: the folder changed for everybody on every switch of user | User properties |
| N2 | Code.gs:559-565, appsscript.json:9 | Every PDF built a temporary Google Doc and needed the `documents` scope (a sensitive scope that requires verification) | HTML to PDF conversion; scope removed |
| N3 | Code.gs:765-770, Payments.gs:363, 382, Recurring.gs:105, 306, 330-338, 460 | `dateOnly_` used `setHours(0,0,0,0)` in the script's time zone while the sheet holds midnight in the spreadsheet's zone: with the zone `Etc/UTC` in the manifest the ageing buckets, the "today" comparison and the recurring schedule were off by a day for any other zone, and `Math.floor` over local midnights is off by one around daylight saving changes | All day logic uses `yyyy-MM-dd` keys in the spreadsheet's zone and `daysBetweenKeys_` |
| N4 | Payments.gs:214, 221 | Payment date `new Date('yyyy-MM-dd')` = UTC midnight (a day early west of UTC); Paid Date took it | Parsed in the spreadsheet's zone |
| N5 | Payments.gs:252 | Recording a payment rewrote the whole invoice row from the values read earlier: a formula in any column of that row became a value | Only Paid Amount, Balance, Status and Paid Date are written |
| N6 | Payments.gs:53 | `PAY-` + `slice(-4)`: `PAY-10000` became `PAY-0000` (duplicate IDs after 9,999 payments) | Padded only below 1000 |
| N7 | sidebar.html:659, 665, Code.gs:378-382 | The sidebar sent `taxRate: 0` for every line, so with tax "per line" the document rate fallback never applied and the item's Tax Rate was ignored: lines were never taxed unless a rate was typed | Item rate, else the document rate, is filled in the row and used by the server |
| N8 | Recurring.gs:347-348 | `Number(blank) === 0` made a blank "Due In (days)" and an explicit 0 the same; "Due on receipt" in the client's terms was not understood (`paymentTermDays_`) | Blank follows the client's terms (the same parser as the sidebar), 0 is due on issue |
| N9 | Recurring.gs:421 | After each run the whole definition block was written back with `setValues(body)` (formulas flattened, edits made during the run lost) | Only the changed cells are written |
| N10 | Recurring.gs:236-240, 384, Code.gs:424-427 | The recurring generator took the document lock and then `createInvoice` took it again with `tryLock(30000)` | `withDocumentLock_` is re-entrant within one execution. (Apps Script does not document how a second lock object behaves inside one execution, so it is not relied on) |
| N11 | Code.gs:928-934 | Email attached the PDF stored earlier, which could show out-of-date payments and balance | A fresh PDF for each email (not saved to Drive) |
| N12 | Payments.gs:221-230, Code.gs:417 | Invoice notes and a payment's method, reference and notes starting with `=`, `+`, `-` or `@` were stored as live formulas (the portfolio's `injection.js` class of bug; the apostrophe guard is confirmed against real Google in `LIVE_TEST_FINDINGS.md`) | `textCell_` |
| N13 | Currency.gs:74, Code.gs:798-800, Payments.gs:200, 286, 375, 475, 535 | `getCurrency()` silently falls back to NGN for a blank or unknown code: `saveMoneySettings('ZZZ')` set NGN, `writeOutstandingConversion('ZZZ')` converted into NGN and invoice rows without a currency (version 1.0) were shown in NGN | Unknown codes are rejected; rows without a currency use the document currency |
| N14 | Payments.gs:491 | The conversion sheet's first table listed only invoices with a readable due date while the conversion blocks converted all of them | Both use the same raw amounts; cancelled invoices are excluded |
| N15 | Payments.gs:142-260 | A payment could be recorded against an invoice that was cancelled (there was no way to cancel) | Cancel invoice (two clicks) and a refusal message |
| N16 | Code.gs:1177-1201 (templates) | `listInvoiceTemplates` listed Docs in a folder the add-on created; with `drive.file` it cannot see Docs the user puts there | Removed with Manage Templates |

## Features of the owner's version

All kept: document currency and per-client currency (43 currencies, `Clients` Currency dropdown, `setClientCurrency`), configurable tax with presets, label, rate and basis (once or per line), the `Payments` sheet, partial payments and `recordFullPayment` ("Settle in full"), the ageing report per currency (sidebar panel and menu), the `GOOGLEFINANCE` conversion sheet, recurring invoices (sheet, generator, menu, sidebar panel, duplicate guard and per-run cap of 24). Each has unit tests (13-17) and a browser flow.

## Features ported from the independent review

Invoice Settings dialog (business details, prefix, default terms, instructions, footer) and its use in the PDF and email; Help dialog; Quick Invoice for Selected Client; invoice cards with an inline email form; PDF layout from the record; live totals with the same math as the server; overdue badges; setup button in the sidebar; dropdowns and header notes; formula-text guard; per-user folder.

## Removed from the owner's version

- **Manage Templates** and the templates folder (`listInvoiceTemplates`, `getTemplatesFolder_`, `manageTemplates`, `CONFIG.TEMPLATE_FOLDER_NAME`): see N16. The dialog told users that a template named "Default Invoice Template" with `{{ClientName}}`-style fields would be used, but no code reads a template, and with the `drive.file` scope the add-on cannot read Docs it did not create. It cannot be repaired without a broader Drive scope and a new product.
- The `documents` scope and the temporary Doc (N2). `taxAmountFor` (unused after the new math).

## The owner's checkers

Run on the final `src/` laid out as their root (`layout/InvoiceFlow/`): `wiring`, `smoke`, `ux`, `xss`, `honesty`, `callgraph`, `scopes`, `apisig`, `run`, `idtest`, `crud`, `formula`, `injection`, `undo`, `logic`, `tz`, `locale`, `silent`, `stub`, `dead`, `blast`, `preview`: all clean. Two disagreements, both caused by the checkers' model, not by the add-on:

- `finance.js` fails with "a client exists to invoice": it reads `getClients().clients[0]['Client ID']` (the raw-row shape of their version) and its own mock (`gasmock.js`) has no `Utilities.parseDate`, which the date fix needs. With an alias `'Client ID'` and a `parseDate` shim in a scratch copy of the checker, its three invariants hold (subtotal equals the line items, total equals subtotal plus tax, tax never negative); the same invariants are asserted by unit tests 3-5.
- `crud.js` reports `createInvoice` as "rejected: Choose a client" (it cannot guess a client ID): not a finding. `scopes.js` agrees with the manifest. (Their scope checker accepts `gmail.send` for `GmailApp`, which needs the restricted `https://mail.google.com/`; InvoiceFlow uses `MailApp` with `script.send_mail`, so this does not arise.)

## Known limitations

- The mock's `Blob.getAs('application/pdf')` only changes the content type, so the tests check the HTML that is converted. Open one PDF in real Google Drive to check the layout (manual checklist). Apps Script's HTML-to-PDF conversion supports basic CSS; the invoice layout uses tables for that reason.
- A new PDF replaces (trashes) the earlier PDF that InvoiceFlow saved for the same invoice; links you shared to the old one stop working.
- Emails attach a fresh PDF and do not save it to Drive; they count against your daily email quota (`MailApp`).
- A recurring run issues at most 24 invoices per definition per run (run it again for more).
- The conversion sheet depends on `GOOGLEFINANCE`, which does not support every crypto pair and lags the market by 10-20 minutes; the per-currency totals are the real amounts.
- Changing a status or a paid amount by hand in the Invoices sheet is possible; the next payment recalculates both from the Payments sheet.
- Custom Google Docs templates, automatic overdue reminders and automatic conversion of invoices are not implemented (the files in `specs/` describe them).
- Mock gaps: the mock does not model re-entrant locks, `appendRow` strips a leading apostrophe like `setValues` (real Sheets does too, per `LIVE_TEST_FINDINGS.md`), and `Blob.getAs` does not render a PDF.

## Manual checklist (real Google Sheets)

1. Install the test deployment, open a new spreadsheet: **Extensions > InvoiceFlow** shows Open InvoiceFlow, Quick Invoice for Selected Client, Generate Due Recurring Invoices, Ageing Summary, Invoice Settings, Setup Sheets, Help. Authorize (spreadsheets current only, container UI, Drive files, send mail; no Docs scope is asked).
2. **Setup Sheets**: five sheets appear; add a client row, run it again and confirm nothing changed. No confirmation dialog appears.
3. **Invoice Settings**: enter a business name, your own email, a tax ID and payment instructions; Save.
4. Sidebar > **Currency & tax**: choose USD and a custom tax of 7.5% once on the total; Save. Choose "per line" and confirm the Tax % field appears per row and is filled with the item's rate.
5. Change example client CLT001's email to your own. Create an invoice with two items: the totals match a calculator; the Invoices row shows the right dates (not a day early) and the Line Items JSON. Try a client in another currency (Currency column dropdown) and confirm the symbol and decimals (for example JPY).
6. Click **PDF** and open the link: the file is in "InvoiceFlow Invoices" in Drive and shows your business details, the client, the lines, tax and totals. Click PDF again: the first file is in the trash. Open the PDF as a second user of the same spreadsheet: a separate folder is created for that user.
7. Click **Email**, keep the address, **Send invoice**: the email arrives with the PDF attached and the reply-to is your business email; the invoice shows Sent.
8. **Record a payment** for half: Partly Paid, the Payments sheet has a row with the right date, the PDF now shows the payment and the balance due. Then **Settle in full**: Paid, Balance 0.
9. Create an invoice dated last month with a due date in the past: Overdue badge; **Outstanding** shows it in the right bucket; **Ageing Summary** in the menu agrees; **Write conversion sheet** creates the sheet and the `GOOGLEFINANCE` rates resolve (not `#N/A`).
10. Add a recurring row (client, Monthly, a start date two months ago, Active Yes, a line "Retainer | 1 | 500 | "): **Generate Due Recurring Invoices** creates three invoices; run it again and nothing new appears.
11. Type `=1+1` in an invoice's notes through the sidebar and in a payment reference: both stay text.
12. Cancel an unpaid invoice (two clicks): Cancelled badge, no longer in Outstanding.
13. Live-test findings that apply: confirm that menu items give visible feedback (Ageing Summary and Generate Due Recurring Invoices show an alert), that no whole-row rewrite removes a formula you typed into an Invoices cell when a payment is recorded, and that the apostrophe guard stores text without the apostrophe.
