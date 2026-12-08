# InvoiceFlow

**Author:** [Isreal Oyarinde](https://github.com/Primus-Izzy)

## 1. Summary

InvoiceFlow is a Google Sheets add-on designed for small businesses, freelancers, and consultants to efficiently create, send, and track professional invoices. It leverages Google Sheets as the data source for client information and line items, and Google Docs as a customizable template for generating PDF invoices. This tool streamlines the billing process, helping users get paid faster and maintain organized financial records.

## 1a. Current implementation status

Sections 2 onward describe the intended product. This is what the code in this folder actually does today.

**Working**

*   Setup of the `Clients`, `Items` and `Invoices` sheets, and invoice creation from the sidebar. Line items are stored as JSON in the `Line Items` column so an invoice can be rebuilt later.
*   Invoice numbering is allocated under a `LockService` document lock, so two people creating invoices at the same time cannot mint the same `INV-nnn`.
*   **PDF generation is real.** `generateInvoicePDF` lays the invoice out in a temporary Google Doc, exports it as PDF into a Drive folder named "InvoiceFlow Invoices", deletes the temporary Doc, and writes the PDF's Drive file id back onto the invoice row.
*   **Emailing is real.** `emailInvoice` validates the address, attaches the stored PDF (generating one first if the invoice has none), sends via `MailApp`, and only then marks the invoice `Sent` with a sent date. If the send throws, nothing on the invoice row is changed. A partly paid or settled invoice keeps its payment status when it is re-sent.
*   **Currency per client.** The `Clients` sheet has a `Currency` column with a dropdown of the supported fiat and crypto codes. An invoice is issued and totalled in that client's currency; a client with no currency inherits the document currency. A currency code the add-on does not know is an error, not a silent fallback. Money columns are written with that invoice's own number format, so one spreadsheet can hold invoices in several currencies, and totals are never added across them.
*   **Configurable tax.** Label and rate are both configurable, with presets for Nigeria, Ghana, Kenya, South Africa, the UK, Ireland, Germany, France, the Netherlands, the UAE, Saudi Arabia, India's four GST slabs, Australia, New Zealand, Singapore and Canada, plus US sales tax and a fully custom option. **The default is no tax** — the add-on does not guess a rate. Tax applies either once to the invoice total or per line at each line's own rate, whichever the user picks, and the label, rate and basis are stored on the invoice row and printed on the PDF.
*   **Payment tracking with partial payments.** A `Payments` sheet holds one row per payment. `recordPayment` refuses an amount larger than the outstanding balance and names the real balance in the error; the invoice's paid amount, balance and status are recomputed from the payment rows rather than incremented, so a corrected or deleted payment row is reflected. Status moves through `Partly Paid` to `Paid`. "Settle in full" records a real payment for the outstanding amount instead of only changing the status word.
*   **Ageing.** `getAgeingReport` buckets what is outstanding into Current, 1-30, 31-60, 61-90 and 90+ days past the due date, **grouped by currency and never totalled across currencies**. Invoices whose due date cannot be read are listed separately rather than being bucketed on a guess.
*   **Recurring invoices.** A `Recurring Invoices` sheet defines what is issued and how often (weekly, fortnightly, monthly, quarterly, yearly). Running the generator issues everything that has fallen due and advances the schedule. **Running it twice does not duplicate anything**: it reads back the (Recurring ID, Invoice Date) pairs already on the `Invoices` sheet, so the guard still holds if a previous run was interrupted after writing an invoice but before advancing the schedule. A definition with an unreadable line-item cell, an unknown frequency or a missing client is reported by name and skipped — never billed on a guess.

**Not implemented**

*   Custom Google Docs invoice templates — the PDF layout is fixed. "Manage Templates" is an informational dialog only.
*   Automated overdue reminders.
*   Currency conversion between invoices. The currency module can write a live `GOOGLEFINANCE` conversion block into a sheet (no external API, no API key, no extra OAuth scope), but those rates lag the market by roughly 10-20 minutes and the add-on says so rather than implying they are live.

**Scopes** (`appsscript.json`): `spreadsheets.currentonly`, `script.container.ui`, `documents` (build the invoice document), `drive.file` (save the PDF, app-created files only), `script.send_mail` (send the invoice).

## 2. Core Features

*   **Invoice Generation:**
    *   Generate professional-looking invoices from data in your Google Sheet.
    *   Uses a customizable Google Docs template for invoice layout.
*   **Client & Item Management:**
    *   Maintain a database of clients and services/products with their respective rates directly in Google Sheets.
*   **PDF Export & Email:**
    *   Export generated invoices as PDF files.
    *   Automatically email PDF invoices to clients directly from the add-on.
*   **Invoice Tracking:**
    *   Track the status of invoices (e.g., Sent, Paid, Overdue) within your Google Sheet.
    *   Generate reports on outstanding invoices and payment trends.

## 3. Technical Stack

*   **Backend:** Google Apps Script, leveraging `DocumentApp` for template manipulation, `DriveApp` for file management, and `GmailApp` for email sending.
*   **Frontend:** A sidebar built with HTML Service for configuring invoice details, selecting clients/items, and initiating generation/sending.
*   **Templates:** Google Docs will be used for the invoice templates.
*   **Data Storage:** All client, item, and invoice data will be stored in the user's Google Sheet.

## 4. Implementation Roadmap

### Phase 1: Core Invoice Generation (MVP)
*   Implement the core functionality of generating a PDF invoice from a Google Sheet using a Google Docs template.
*   Create a simple sidebar UI for inputting invoice details and selecting a client.

### Phase 2: Client & Item Management
*   Add features to manage client and item databases directly within the add-on.

### Phase 3: Email & Tracking
*   Implement the ability to email PDF invoices to clients.
*   Add basic invoice status tracking (Sent, Paid).

### Phase 4: Advanced Reporting & Automation
*   Generate reports on outstanding invoices and payment trends.
*   Explore automated reminders for overdue invoices.

## 5. Market and Competition

*   **Target Audience:** Freelancers, consultants, small business owners, and service providers.
*   **Key Competitors:** Dedicated invoicing software like FreshBooks, Wave, Zoho Invoice. Some Google Sheets templates for invoices exist.
*   **Competitive Advantage:**
    *   **Simplicity:** Provides a straightforward approach to invoicing without the complexity of full accounting software.
    *   **Integration:** Seamlessly integrated with Google Sheets, Google Docs, and Gmail.
    *   **Cost-Effective:** A free alternative to paid invoicing solutions.

## 6. Go-To-Market Strategy

*   **Positioning:** "Your simple, smart invoicing solution in Google Sheets."
*   **Distribution:** Publish on the Google Workspace Marketplace.
*   **Content:** Create tutorials on efficient invoicing practices and how InvoiceFlow can streamline billing.

## 7. Technical Feasibility and Quotas

*   The application is technically feasible using Google Apps Script.
*   **Quotas to consider:**
    *   **DocumentApp/DriveApp usage:** The number of documents and files that can be created/copied per day is limited.
    *   **Email quota:** The number of emails that can be sent per day is limited.
    *   **Script runtime:** Generating a large number of invoices could be slow.
*   **Important Considerations:**
    *   The add-on will handle financial data, so security and privacy considerations are important.
    *   The user interface should be designed to be as clear and simple as possible.
