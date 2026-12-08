# Publishing InvoiceFlow on the Google Workspace Marketplace

This guide takes InvoiceFlow from this repository to a public listing on the
[Google Workspace Marketplace](https://workspace.google.com/marketplace). Steps 1 to 3 are done once
per Google account; the rest once per add-on. Google's reference:
[Publish an add-on](https://developers.google.com/workspace/add-ons/how-tos/publish-add-on-overview),
[Configure the Marketplace SDK](https://developers.google.com/workspace/marketplace/enable-configure-sdk),
[Create a store listing](https://developers.google.com/workspace/marketplace/create-listing).

**OAuth verification needed:** yes, sensitive-scope verification (free; Google asks for a demo video and it typically takes up to about 10 days).
Check the classification Google shows for each scope on the consent screen's Data Access page; it is authoritative.

## 1. Prepare your computer (once)

1. Install [Node.js](https://nodejs.org) 20 or later and [Git](https://git-scm.com).
2. Turn on the Apps Script API for your Google account: <https://script.google.com/home/usersettings>.
3. In this folder: `npm install`, then `npm run deploy -- login` (opens a browser to sign in).

## 2. Website and domain (once for all add-ons)

The listing needs a homepage, privacy policy, terms of service and support URL. They are already
written for InvoiceFlow and served by GitHub Pages:

| Page | URL |
|---|---|
| Homepage | https://primus-izzy.github.io/InvoiceFlow/ |
| Privacy policy | https://primus-izzy.github.io/InvoiceFlow/privacy.html |
| Terms of service | https://primus-izzy.github.io/InvoiceFlow/terms.html |
| Support | https://github.com/Primus-Izzy/InvoiceFlow/issues |

They are published from the `Primus-Izzy.github.io` repository (Settings > Pages > Deploy from
branch `main`, folder `/`). For the OAuth consent screen, Google must see that you own the domain:
in [Google Search Console](https://search.google.com/search-console) add the URL-prefix property
`https://primus-izzy.github.io/`, choose *HTML file* verification, commit the downloaded file to the root of the
`Primus-Izzy.github.io` repository, and press Verify. One verification covers all add-ons.

## 3. Create the Apps Script project

```bash
npm run deploy -- setup
npm run deploy -- push
```

`setup` creates a standalone Apps Script project called "InvoiceFlow" and writes `.clasp.json`
(keep it; it is ignored by git). To try the add-on before publishing: `npm run deploy -- open`, then
in the Apps Script editor **Deploy > Test deployments > Install**, open any spreadsheet and use
**Extensions > InvoiceFlow**.

## 4. Google Cloud project

1. In the [Google Cloud console](https://console.cloud.google.com/projectcreate) create a project
   named `invoiceflow`. Note its **project number** (Dashboard).
   Publishing needs this *standard* project; the default one Apps Script creates cannot be used.
2. In the Apps Script editor: **Project Settings > Google Cloud Platform (GCP) Project > Change
   project**, paste the project number, and confirm.

## 5. OAuth consent screen (Google Auth Platform)

In the Cloud console open **Google Auth Platform** (formerly *OAuth consent screen*):

- **Branding**: App name `InvoiceFlow` (50 characters max, must not contain "Google"); user support
  email; app logo `docs/assets/logo-120.png`; app homepage, privacy policy and terms links from the
  table above; authorized domain `primus-izzy.github.io`; developer contact email.
- **Audience**: User type **External**, then **Publish app** so the status is *In production* (an app
  left in *Testing* or set to *Internal* is a common rejection reason).
- **Data access**: add exactly these scopes (the same list as `src/appsscript.json`):

| Scope | What users see | Justification to paste |
|---|---|---|
| `https://www.googleapis.com/auth/drive.file` | See, edit, create, and delete only the specific Google Drive files the add-on uses | Creates the InvoiceFlow Invoices folder and saves invoice PDFs in it. InvoiceFlow can only access the files and folders it creates; it cannot see your other Drive files. |
| `https://www.googleapis.com/auth/script.container.ui` | Display and run third-party web content in prompts and sidebars inside Google applications | Shows the InvoiceFlow menu, the sidebar, the Invoice Settings and Help dialogs and messages inside Google Sheets. |
| `https://www.googleapis.com/auth/script.send_mail` | Send email as you | Sends an invoice email with the PDF attached from your Google account when you click Send invoice. It cannot read your email. |
| `https://www.googleapis.com/auth/spreadsheets.currentonly` | View and manage the spreadsheet you use the add-on in | Reads your clients and items and saves invoices and their line items in the spreadsheet where the add-on is used. It cannot access any other spreadsheet. |

- **Verification**: submit the app for verification. Record a short screen video (unlisted YouTube
  link) that shows installing InvoiceFlow, the consent screen with the scopes above, and each feature
  that uses them.
  You can configure the Marketplace listing while verification is pending, but cannot publish until
  it is approved.

## 6. Google Workspace Marketplace SDK

1. **APIs & Services > Library**: enable **Google Workspace Marketplace SDK**.
2. Create a version to publish:
   ```bash
   npm run deploy -- release "InvoiceFlow 1.1.0"
   ```
   It prints the **Script ID** and **version number**.
3. Marketplace SDK > **App Configuration**:
   - App visibility: **Public**. This choice is permanent.
   - Installation settings: Individual + Admin install.
   - App integration: **Google Workspace add-on > Editor add-on > Sheets add-on**: enter the Script
     ID and the version number.
   - OAuth scopes: the same scopes as in step 5.
   - Developer information: name, website `https://primus-izzy.github.io/InvoiceFlow/`, email.
4. Marketplace SDK > **Store Listing**:

| Field | Value |
|---|---|
| App name | InvoiceFlow |
| Short description (200 characters max) | Keep clients and products in Google Sheets, create itemized invoices with correct tax, save them as PDF in Drive, email them to clients and track what is paid and overdue. |
| Detailed description | the `description` text in `marketplace.json` (copy below) |
| Category | Accounting & finance |
| Application icon 128x128 | `docs/assets/icon-128.png` |
| Application icon 32x32 | `docs/assets/icon-32.png` |
| Card banner 220x140 | `docs/assets/banner-220x140.png` |
| Screenshots (1280x800) | `docs/assets/screenshot-1.png`; add real screenshots from your own spreadsheets too |
| Terms of service URL | https://primus-izzy.github.io/InvoiceFlow/terms.html |
| Privacy policy URL | https://primus-izzy.github.io/InvoiceFlow/privacy.html |
| Support URL | https://github.com/Primus-Izzy/InvoiceFlow/issues |

Detailed description to paste:

```text
InvoiceFlow turns a Google Sheets spreadsheet into a simple invoicing system for freelancers, consultants and small businesses. One click creates a Clients sheet, an Items sheet for your products and services, and sheets that record every invoice and its line items. A few example rows show the format, and your existing data is never overwritten.

Create invoices in the sidebar: choose a client and items, adjust quantities, prices and tax rates, and watch the subtotal, the tax for each rate and the total update as you type. Lines are rounded to the cent and tax is calculated per tax rate, so totals match a calculator. Invoice numbers are sequential with your own prefix and are never reused, and the due date follows each client's payment terms.

Save any invoice as a professional PDF in an InvoiceFlow folder in your Google Drive, with your business details, the client's billing address, line items, tax, total, notes and payment instructions. Or email it to the client with the PDF attached, straight from your Google account, using a standard or custom message.

Track your money: mark invoices as paid, see unpaid invoices that are past their due date flagged as overdue, and keep an eye on the outstanding and overdue totals. Everything stays in your spreadsheet, so you can sort, filter and chart it like any other sheet.

InvoiceFlow works only in the spreadsheet you open it in and only sends an email when you click Send. It does not use any outside service.

Features:
- One-click setup of Clients, Items, Invoices and Invoice Items sheets
- Itemized invoices with live totals in the sidebar
- Tax per rate, rounded to the cent, with validation of quantities, prices and rates
- Sequential invoice numbers with a custom prefix that are never reused
- Due dates from each client's payment terms
- PDF invoices saved in an InvoiceFlow folder in Google Drive
- Email invoices with the PDF attached from your Google account
- Mark paid, overdue detection and outstanding totals
- Quick invoice for the client selected in the Clients sheet
- Invoice settings for business details, currency, prefix and payment instructions

How to use:
1. Open a spreadsheet and choose Extensions > InvoiceFlow > Setup Sheets.
2. Replace the example clients and items with your own.
3. Choose Extensions > InvoiceFlow > Invoice Settings and enter your business details.
4. Choose Extensions > InvoiceFlow > Open InvoiceFlow, pick a client and items, and click Create invoice.
5. In the invoice list, click PDF to save the invoice in Drive or Email to send it to the client.
6. Click Mark paid when the payment arrives.

InvoiceFlow is free and open source: https://github.com/Primus-Izzy/InvoiceFlow
```

5. Press **Publish**. Google reviews the listing (and the OAuth verification if needed) and emails
   you the result.

## 7. Releasing updates

```bash
npm test && npm run test:ui
npm run deploy -- release "What changed"
```

Then change the version number on the Marketplace SDK **App Configuration** page and save. Do not
create a new *deployment* for updates; editor add-ons are published by version number.
