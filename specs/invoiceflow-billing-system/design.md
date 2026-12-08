# InvoiceFlow Technical Design Document

## Architecture Overview

InvoiceFlow is designed as a comprehensive invoicing and billing management system built on Google Apps Script and integrated with Google Sheets. The architecture follows a service-oriented approach with modular components that ensure scalability, maintainability, and optimal performance within the Google Workspace ecosystem.

### High-Level Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                    InvoiceFlow Architecture                     │
├─────────────────────────────────────────────────────────────────┤
│  Presentation Layer                                             │
│  ┌─────────────────┐ ┌─────────────────┐ ┌─────────────────┐   │
│  │   HTML Sidebar  │ │  Google Sheets  │ │   Dashboard     │   │
│  │    Interface    │ │    Interface    │ │    Widgets      │   │
│  └─────────────────┘ └─────────────────┘ └─────────────────┘   │
├─────────────────────────────────────────────────────────────────┤
│  Business Logic Layer                                           │
│  ┌─────────────────┐ ┌─────────────────┐ ┌─────────────────┐   │
│  │     Client      │ │    Invoice      │ │    Payment      │   │
│  │    Manager      │ │   Generator     │ │   Processor     │   │
│  └─────────────────┘ └─────────────────┘ └─────────────────┘   │
│  ┌─────────────────┐ ┌─────────────────┐ ┌─────────────────┐   │
│  │      Tax        │ │   Reporting     │ │  Subscription   │   │
│  │   Calculator    │ │    Engine       │ │    Manager      │   │
│  └─────────────────┘ └─────────────────┘ └─────────────────┘   │
├─────────────────────────────────────────────────────────────────┤
│  Data Access Layer                                              │
│  ┌─────────────────┐ ┌─────────────────┐ ┌─────────────────┐   │
│  │     Sheet       │ │   Document      │ │     Cache       │   │
│  │    Manager      │ │    Manager      │ │    Manager      │   │
│  └─────────────────┘ └─────────────────┘ └─────────────────┘   │
├─────────────────────────────────────────────────────────────────┤
│  Integration Layer                                              │
│  ┌─────────────────┐ ┌─────────────────┐ ┌─────────────────┐   │
│  │    Payment      │ │      Email      │ │   Accounting    │   │
│  │   Processors    │ │    Services     │ │   Software      │   │
│  └─────────────────┘ └─────────────────┘ └─────────────────┘   │
└─────────────────────────────────────────────────────────────────┘
```

## Core Components

### 1. Client Management System

**Purpose:** Comprehensive client relationship and information management.

**Key Classes:**
```javascript
class ClientManager {
    constructor(spreadsheet) {
        this.spreadsheet = spreadsheet;
        this.clientSheet = this.getOrCreateClientSheet();
        this.contactManager = new ContactManager(spreadsheet);
        this.creditManager = new CreditManager(spreadsheet);
    }
    
    createClient(clientData) {
        // Validate client data
        // Check for duplicates
        // Create client profile
        // Set up default terms
        // Initialize credit profile
    }
    
    updateClient(clientId, updates) {
        // Validate updates
        // Update client information
        // Update related invoices
        // Notify stakeholders
        // Log changes
    }
    
    searchClients(criteria) {
        // Search by multiple fields
        // Apply filters and sorting
        // Return paginated results
        // Cache frequent searches
    }
    
    mergeClients(sourceClientId, targetClientId) {
        // Merge client profiles
        // Transfer invoices and payments
        // Update references
        // Archive duplicate record
    }
}

class ContactManager {
    constructor(spreadsheet) {
        this.spreadsheet = spreadsheet;
        this.googleContacts = People.People;
    }
    
    syncWithGoogleContacts(clientId) {
        // Sync client data with Google Contacts
        // Handle contact updates
        // Resolve conflicts
        // Maintain synchronization status
    }
    
    validateContactInformation(contactData) {
        // Validate email addresses
        // Verify phone numbers
        // Check address formats
        // Ensure required fields
    }
}

class CreditManager {
    constructor(spreadsheet) {
        this.spreadsheet = spreadsheet;
        this.creditSheet = this.getOrCreateCreditSheet();
    }
    
    setCreditTerms(clientId, terms) {
        // Set payment terms
        // Define credit limits
        // Configure payment methods
        // Set up approval workflows
    }
    
    checkCreditStatus(clientId) {
        // Calculate outstanding balance
        // Check credit limit
        // Analyze payment history
        // Generate credit score
    }
}
```

**Data Model:**
- Client ID (unique identifier)
- Company Information (name, industry, size)
- Contact Details (multiple addresses, phones, emails)
- Billing Preferences (currency, terms, methods)
- Credit Information (limits, terms, history)
- Communication History (emails, calls, meetings)
- Custom Fields (configurable per business)

### 2. Invoice Generation Engine

**Purpose:** Professional invoice creation with customizable templates and automated calculations.

**Key Classes:**
```javascript
class InvoiceGenerator {
    constructor(spreadsheet) {
        this.spreadsheet = spreadsheet;
        this.invoiceSheet = this.getOrCreateInvoiceSheet();
        this.templateManager = new TemplateManager();
        this.taxCalculator = new TaxCalculator();
        this.numberGenerator = new NumberGenerator();
    }
    
    createInvoice(invoiceData) {
        // Validate invoice data
        // Generate invoice number
        // Calculate line items
        // Apply taxes and discounts
        // Create invoice record
        // Generate PDF document
    }
    
    generateRecurringInvoices() {
        // Identify due recurring invoices
        // Generate invoices from templates
        // Apply proration if needed
        // Process payment collection
        // Update subscription status
    }
    
    duplicateInvoice(invoiceId, modifications) {
        // Copy existing invoice
        // Apply modifications
        // Generate new invoice number
        // Reset status and dates
        // Create new record
    }
}

class TemplateManager {
    constructor() {
        this.templates = this.loadTemplates();
        this.brandingService = new BrandingService();
    }
    
    createTemplate(templateData) {
        // Design template structure
        // Apply branding elements
        // Configure field mappings
        // Set up styling rules
        // Validate template integrity
    }
    
    renderInvoice(invoiceData, templateId) {
        // Load template configuration
        // Apply data mapping
        // Generate HTML content
        // Convert to PDF
        // Apply digital signatures
    }
    
    customizeBranding(clientId, brandingData) {
        // Apply client-specific branding
        // Update template styles
        // Configure logos and colors
        // Set fonts and layouts
        // Generate preview
    }
}

class NumberGenerator {
    constructor(spreadsheet) {
        this.spreadsheet = spreadsheet;
        this.sequences = this.loadNumberSequences();
    }
    
    generateInvoiceNumber(clientId, pattern) {
        // Apply numbering pattern
        // Check for duplicates
        // Handle sequence resets
        // Support custom prefixes/suffixes
        // Update sequence counter
    }
    
    validateNumberFormat(pattern) {
        // Check pattern validity
        // Ensure uniqueness
        // Validate business rules
        // Test sequence generation
    }
}
```

**Data Model:**
- Invoice ID (unique identifier)
- Invoice Number (formatted sequence)
- Client Reference and Billing Information
- Line Items (description, quantity, rate, amount)
- Tax Information (rates, amounts, exemptions)
- Payment Terms and Due Dates
- Status Tracking (draft, sent, paid, overdue)
- Document References (PDF links, attachments)

### 3. Payment Processing System

**Purpose:** Comprehensive payment tracking, processing, and reconciliation.

**Key Classes:**
```javascript
class PaymentProcessor {
    constructor(spreadsheet) {
        this.spreadsheet = spreadsheet;
        this.paymentSheet = this.getOrCreatePaymentSheet();
        this.reconciliationEngine = new ReconciliationEngine();
        this.reminderService = new ReminderService();
    }
    
    recordPayment(paymentData) {
        // Validate payment information
        // Match to outstanding invoices
        // Apply partial payment logic
        // Update invoice statuses
        // Generate payment confirmation
    }
    
    processAutomaticPayment(subscriptionId) {
        // Retrieve payment method
        // Process payment through gateway
        // Handle payment failures
        // Update subscription status
        // Send notifications
    }
    
    generatePaymentReminders() {
        // Identify overdue invoices
        // Apply reminder schedules
        // Customize reminder messages
        // Send via configured channels
        // Track reminder effectiveness
    }
}

class ReconciliationEngine {
    constructor(spreadsheet) {
        this.spreadsheet = spreadsheet;
        this.bankIntegration = new BankIntegration();
    }
    
    reconcilePayments(timeRange) {
        // Import bank transactions
        // Match with recorded payments
        // Identify discrepancies
        // Generate reconciliation report
        // Flag items for review
    }
    
    automatchTransactions() {
        // Apply matching algorithms
        // Score potential matches
        // Auto-approve high-confidence matches
        // Flag uncertain matches for review
        // Learn from user corrections
    }
}

class ReminderService {
    constructor() {
        this.emailService = new EmailService();
        this.smsService = new SMSService();
        this.scheduleManager = new ScheduleManager();
    }
    
    createReminderSchedule(clientId, invoiceId) {
        // Define reminder timeline
        // Customize message templates
        // Configure delivery channels
        // Set up escalation rules
        // Schedule automated execution
    }
    
    sendReminder(reminderId) {
        // Load reminder configuration
        // Personalize message content
        // Select delivery channel
        // Send notification
        // Track delivery status
    }
}
```

### 4. Tax Calculation Engine

**Purpose:** Accurate tax calculations for various jurisdictions and scenarios.

**Key Classes:**
```javascript
class TaxCalculator {
    constructor() {
        this.taxRateService = new TaxRateService();
        this.jurisdictionManager = new JurisdictionManager();
        this.exemptionManager = new ExemptionManager();
    }
    
    calculateTax(lineItems, clientLocation, businessLocation) {
        // Determine tax jurisdiction
        // Apply applicable tax rates
        // Handle exemptions and special cases
        // Calculate compound taxes
        // Generate tax breakdown
    }
    
    validateTaxExemption(clientId, exemptionCertificate) {
        // Verify exemption certificate
        // Check expiration dates
        // Validate against jurisdiction rules
        // Store exemption documentation
        // Apply to client profile
    }
    
    generateTaxReport(reportPeriod) {
        // Aggregate tax data
        // Group by jurisdiction
        // Calculate tax liabilities
        // Generate compliance reports
        // Prepare filing documentation
    }
}

class TaxRateService {
    constructor() {
        this.apiConnections = {
            avalara: new AvalaraConnector(),
            taxjar: new TaxJarConnector(),
            custom: new CustomRateManager()
        };
    }
    
    getCurrentRates(jurisdiction, itemType) {
        // Query rate services
        // Cache frequently used rates
        // Handle service failures
        // Return consolidated rates
        // Log rate changes
    }
    
    updateTaxRates() {
        // Fetch latest rate updates
        // Validate rate changes
        // Update local cache
        // Notify affected calculations
        // Maintain rate history
    }
}
```

### 5. Reporting and Analytics Engine

**Purpose:** Comprehensive business intelligence and financial reporting.

**Key Classes:**
```javascript
class ReportingEngine {
    constructor(spreadsheet) {
        this.spreadsheet = spreadsheet;
        this.chartGenerator = new ChartGenerator();
        this.dataAggregator = new DataAggregator();
        this.scheduledReports = new ScheduledReports();
    }
    
    generateFinancialReport(reportType, parameters) {
        // Extract relevant data
        // Apply filters and grouping
        // Perform calculations
        // Generate visualizations
        // Format report output
        // Add executive summary
    }
    
    createCustomReport(reportDefinition) {
        // Parse report specification
        // Build data queries
        // Execute calculations
        // Generate visualizations
        // Apply formatting and styling
        // Save report template
    }
    
    scheduleReportDelivery(reportId, schedule) {
        // Configure delivery parameters
        // Set up automated generation
        // Define recipient lists
        // Schedule delivery timing
        // Monitor delivery status
    }
}

class AnalyticsEngine {
    constructor(spreadsheet) {
        this.spreadsheet = spreadsheet;
        this.metricsCalculator = new MetricsCalculator();
        this.trendAnalyzer = new TrendAnalyzer();
        this.forecastEngine = new ForecastEngine();
    }
    
    calculateKPIs() {
        // Calculate revenue metrics
        // Analyze payment patterns
        // Generate profitability analysis
        // Track collection efficiency
        // Measure customer satisfaction
    }
    
    performTrendAnalysis(timeRange, metrics) {
        // Analyze historical patterns
        // Identify seasonal variations
        // Calculate growth rates
        // Detect anomalies
        // Generate trend forecasts
    }
    
    generateBusinessInsights() {
        // Analyze client performance
        // Identify growth opportunities
        // Detect risk factors
        // Recommend optimizations
        // Create actionable insights
    }
}
```

## Data Architecture

### Google Sheets Structure

```
InvoiceFlow Spreadsheet Layout:
├── Dashboard (KPIs and Summary Charts)
├── Clients (Client profiles and information)
├── Invoices (Invoice records and status)
├── Invoice_Items (Line item details)
├── Payments (Payment records and history)
├── Tax_Rates (Tax configuration and rates)
├── Templates (Invoice template configurations)
├── Subscriptions (Recurring billing setups)
├── Reports (Generated financial reports)
├── Settings (System configuration)
└── Audit_Log (Change tracking and history)
```

### Sheet Schemas

#### Clients Sheet
| Column | Type | Description |
|--------|------|-------------|
| A | ID | Unique client identifier |
| B | Company_Name | Client company name |
| C | Contact_Name | Primary contact person |
| D | Email | Primary email address |
| E | Phone | Primary phone number |
| F | Billing_Address | Complete billing address |
| G | Shipping_Address | Complete shipping address |
| H | Tax_ID | Tax identification number |
| I | Payment_Terms | Default payment terms |
| J | Credit_Limit | Credit limit amount |
| K | Currency | Preferred currency |
| L | Status | Active/Inactive |

#### Invoices Sheet
| Column | Type | Description |
|--------|------|-------------|
| A | ID | Unique invoice identifier |
| B | Invoice_Number | Formatted invoice number |
| C | Client_ID | Reference to client |
| D | Invoice_Date | Invoice creation date |
| E | Due_Date | Payment due date |
| F | Subtotal | Pre-tax amount |
| G | Tax_Amount | Total tax amount |
| H | Total_Amount | Final invoice amount |
| I | Status | Draft/Sent/Paid/Overdue |
| J | PDF_URL | Link to PDF document |
| K | Payment_Method | Expected payment method |
| L | Notes | Additional information |

#### Invoice_Items Sheet
| Column | Type | Description |
|--------|------|-------------|
| A | ID | Unique item identifier |
| B | Invoice_ID | Reference to parent invoice |
| C | Description | Item or service description |
| D | Quantity | Item quantity |
| E | Unit_Price | Price per unit |
| F | Line_Total | Quantity × Unit Price |
| G | Tax_Rate | Applicable tax rate |
| H | Tax_Amount | Calculated tax |
| I | Category | Item category |
| J | Product_Code | Internal product code |

### Performance Optimization

#### Caching Strategy
```javascript
class CacheManager {
    constructor() {
        this.scriptCache = CacheService.getScriptCache();
        this.userCache = CacheService.getUserCache();
        this.documentCache = CacheService.getDocumentCache();
        this.defaultTTL = 3600; // 1 hour
    }
    
    cacheClientData(clientId, data) {
        const key = `client_${clientId}`;
        this.userCache.put(key, JSON.stringify(data), this.defaultTTL);
    }
    
    cacheInvoiceTemplate(templateId, htmlContent) {
        const key = `template_${templateId}`;
        this.scriptCache.put(key, htmlContent, 7200); // 2 hours
    }
    
    cacheTaxRates(jurisdiction, rates) {
        const key = `tax_rates_${jurisdiction}`;
        this.scriptCache.put(key, JSON.stringify(rates), 86400); // 24 hours
    }
    
    invalidateClientCache(clientId) {
        const patterns = [`client_${clientId}`, `invoices_${clientId}`, `payments_${clientId}`];
        patterns.forEach(pattern => this.userCache.remove(pattern));
    }
}
```

#### Batch Processing Engine
```javascript
class BatchProcessor {
    constructor(batchSize = 50) {
        this.batchSize = batchSize;
        this.operationQueue = [];
        this.resultCallbacks = [];
    }
    
    addInvoiceGeneration(invoiceData, callback) {
        this.operationQueue.push({
            type: 'GENERATE_INVOICE',
            data: invoiceData,
            callback: callback
        });
        
        this.processIfReady();
    }
    
    addPaymentProcessing(paymentData, callback) {
        this.operationQueue.push({
            type: 'PROCESS_PAYMENT',
            data: paymentData,
            callback: callback
        });
        
        this.processIfReady();
    }
    
    processIfReady() {
        if (this.operationQueue.length >= this.batchSize) {
            this.processBatch();
        }
    }
    
    processBatch() {
        const batch = this.operationQueue.splice(0, this.batchSize);
        const results = [];
        
        try {
            batch.forEach(operation => {
                let result;
                switch (operation.type) {
                    case 'GENERATE_INVOICE':
                        result = this.processInvoiceGeneration(operation.data);
                        break;
                    case 'PROCESS_PAYMENT':
                        result = this.processPayment(operation.data);
                        break;
                }
                
                results.push(result);
                if (operation.callback) {
                    operation.callback(result);
                }
            });
        } catch (error) {
            this.handleBatchError(error, batch);
        }
        
        return results;
    }
}
```

## Integration Architecture

### Payment Processor Integration
```javascript
class PaymentGatewayManager {
    constructor() {
        this.gateways = {
            stripe: new StripeConnector(),
            paypal: new PayPalConnector(),
            square: new SquareConnector(),
            braintree: new BraintreeConnector()
        };
        this.defaultGateway = 'stripe';
    }
    
    processPayment(paymentData, gatewayId = this.defaultGateway) {
        const gateway = this.gateways[gatewayId];
        
        return gateway.processPayment({
            amount: paymentData.amount,
            currency: paymentData.currency,
            paymentMethod: paymentData.paymentMethod,
            customer: paymentData.customer,
            invoice: paymentData.invoiceId
        });
    }
    
    setupRecurringPayment(subscriptionData, gatewayId) {
        const gateway = this.gateways[gatewayId];
        
        return gateway.createSubscription({
            customer: subscriptionData.customer,
            plan: subscriptionData.plan,
            paymentMethod: subscriptionData.paymentMethod,
            metadata: {
                invoiceflowSubscriptionId: subscriptionData.id
            }
        });
    }
}

class StripeConnector {
    constructor() {
        this.apiKey = this.getSecureApiKey('stripe');
        this.baseUrl = 'https://api.stripe.com/v1';
    }
    
    processPayment(paymentData) {
        const payload = {
            amount: Math.round(paymentData.amount * 100), // Convert to cents
            currency: paymentData.currency.toLowerCase(),
            payment_method: paymentData.paymentMethod,
            customer: paymentData.customer,
            metadata: {
                invoice_id: paymentData.invoice
            }
        };
        
        const response = UrlFetchApp.fetch(`${this.baseUrl}/payment_intents`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${this.apiKey}`,
                'Content-Type': 'application/x-www-form-urlencoded'
            },
            payload: this.encodeFormData(payload)
        });
        
        return JSON.parse(response.getContentText());
    }
    
    handleWebhook(webhookData) {
        // Verify webhook signature
        // Process webhook events
        // Update payment status
        // Trigger business logic
    }
}
```

### Email Service Integration
```javascript
class EmailServiceManager {
    constructor() {
        this.services = {
            gmail: new GmailService(),
            sendgrid: new SendGridService(),
            mailgun: new MailgunService()
        };
        this.templateEngine = new EmailTemplateEngine();
    }
    
    sendInvoice(invoiceId, deliveryOptions) {
        const invoice = this.loadInvoice(invoiceId);
        const client = this.loadClient(invoice.clientId);
        
        const emailContent = this.templateEngine.generateInvoiceEmail({
            invoice: invoice,
            client: client,
            template: deliveryOptions.template || 'default'
        });
        
        const service = this.services[deliveryOptions.service || 'gmail'];
        
        return service.sendEmail({
            to: client.email,
            cc: deliveryOptions.cc,
            bcc: deliveryOptions.bcc,
            subject: emailContent.subject,
            htmlBody: emailContent.html,
            attachments: [this.generateInvoicePDF(invoiceId)]
        });
    }
    
    sendPaymentReminder(invoiceId, reminderLevel) {
        const invoice = this.loadInvoice(invoiceId);
        const client = this.loadClient(invoice.clientId);
        
        const template = this.selectReminderTemplate(reminderLevel, client.preferences);
        const emailContent = this.templateEngine.generateReminderEmail({
            invoice: invoice,
            client: client,
            template: template,
            level: reminderLevel
        });
        
        const service = this.services[client.preferredEmailService || 'gmail'];
        
        return service.sendEmail({
            to: client.email,
            subject: emailContent.subject,
            htmlBody: emailContent.html,
            tracking: true
        });
    }
}
```

### Accounting Software Integration
```javascript
class AccountingIntegrationManager {
    constructor() {
        this.integrations = {
            quickbooks: new QuickBooksConnector(),
            xero: new XeroConnector(),
            freshbooks: new FreshBooksConnector()
        };
        this.mappingService = new DataMappingService();
    }
    
    syncInvoice(invoiceId, accountingSystem) {
        const invoice = this.loadInvoice(invoiceId);
        const connector = this.integrations[accountingSystem];
        
        const mappedData = this.mappingService.mapInvoiceData(invoice, accountingSystem);
        
        try {
            const result = connector.createInvoice(mappedData);
            this.updateSyncStatus(invoiceId, accountingSystem, 'synced', result.id);
            return result;
        } catch (error) {
            this.updateSyncStatus(invoiceId, accountingSystem, 'error', error.message);
            throw error;
        }
    }
    
    syncPayment(paymentId, accountingSystem) {
        const payment = this.loadPayment(paymentId);
        const connector = this.integrations[accountingSystem];
        
        const mappedData = this.mappingService.mapPaymentData(payment, accountingSystem);
        
        try {
            const result = connector.recordPayment(mappedData);
            this.updateSyncStatus(paymentId, accountingSystem, 'synced', result.id);
            return result;
        } catch (error) {
            this.updateSyncStatus(paymentId, accountingSystem, 'error', error.message);
            throw error;
        }
    }
}
```

## Security Architecture

### Data Protection and Encryption
```javascript
class SecurityManager {
    constructor() {
        this.encryptionService = new EncryptionService();
        this.auditLogger = new AuditLogger();
        this.accessControl = new AccessControlManager();
    }
    
    encryptSensitiveData(data, dataType) {
        const sensitiveFields = this.getSensitiveFields(dataType);
        const encryptedData = { ...data };
        
        sensitiveFields.forEach(field => {
            if (encryptedData[field]) {
                encryptedData[field] = this.encryptionService.encrypt(
                    encryptedData[field],
                    this.getEncryptionKey(dataType, field)
                );
            }
        });
        
        return encryptedData;
    }
    
    decryptSensitiveData(encryptedData, dataType) {
        const sensitiveFields = this.getSensitiveFields(dataType);
        const decryptedData = { ...encryptedData };
        
        sensitiveFields.forEach(field => {
            if (decryptedData[field]) {
                decryptedData[field] = this.encryptionService.decrypt(
                    decryptedData[field],
                    this.getEncryptionKey(dataType, field)
                );
            }
        });
        
        return decryptedData;
    }
    
    validateAccess(operation, resourceId, userId) {
        const hasAccess = this.accessControl.checkPermission(userId, operation, resourceId);
        
        this.auditLogger.logAccess({
            userId: userId,
            operation: operation,
            resource: resourceId,
            timestamp: new Date(),
            granted: hasAccess,
            ipAddress: this.getCurrentIPAddress(),
            userAgent: this.getCurrentUserAgent()
        });
        
        return hasAccess;
    }
}

class EncryptionService {
    constructor() {
        this.algorithm = 'AES-GCM';
        this.keyLength = 256;
    }
    
    encrypt(plaintext, key) {
        const encoder = new TextEncoder();
        const data = encoder.encode(plaintext);
        
        return crypto.subtle.encrypt(
            { name: this.algorithm },
            key,
            data
        ).then(encrypted => {
            return this.arrayBufferToBase64(encrypted);
        });
    }
    
    decrypt(encryptedData, key) {
        const data = this.base64ToArrayBuffer(encryptedData);
        
        return crypto.subtle.decrypt(
            { name: this.algorithm },
            key,
            data
        ).then(decrypted => {
            const decoder = new TextDecoder();
            return decoder.decode(decrypted);
        });
    }
    
    generateKey() {
        return crypto.subtle.generateKey(
            { name: this.algorithm, length: this.keyLength },
            true,
            ['encrypt', 'decrypt']
        );
    }
}
```

## Error Handling and Resilience

### Comprehensive Error Management
```javascript
class ErrorHandler {
    constructor() {
        this.logger = new Logger('InvoiceFlow');
        this.notificationService = new NotificationService();
        this.retryService = new RetryService();
    }
    
    handleError(error, context) {
        const errorInfo = {
            message: error.message,
            stack: error.stack,
            context: context,
            timestamp: new Date(),
            user: Session.getActiveUser().getEmail(),
            severity: this.classifyError(error)
        };
        
        this.logger.error(JSON.stringify(errorInfo));
        
        switch (errorInfo.severity) {
            case 'CRITICAL':
                this.handleCriticalError(errorInfo);
                break;
            case 'HIGH':
                this.handleHighSeverityError(errorInfo);
                break;
            case 'MEDIUM':
                this.handleMediumSeverityError(errorInfo);
                break;
            case 'LOW':
                this.handleLowSeverityError(errorInfo);
                break;
        }
        
        return this.generateUserResponse(errorInfo);
    }
    
    handlePaymentError(paymentError, paymentData) {
        // Log payment error details
        // Attempt retry with exponential backoff
        // Notify client of payment failure
        // Update invoice status
        // Generate failure report
        
        if (this.isRetryableError(paymentError)) {
            return this.retryService.scheduleRetry('processPayment', paymentData, {
                maxRetries: 3,
                backoffMultiplier: 2,
                initialDelay: 1000
            });
        } else {
            this.notifyPaymentFailure(paymentData.invoiceId, paymentError);
            return { success: false, error: paymentError.message };
        }
    }
    
    handleIntegrationError(integration, error, operation) {
        // Log integration failure
        // Switch to backup service if available
        // Queue operation for later retry
        // Notify administrators
        
        const fallbackService = this.getFallbackService(integration);
        if (fallbackService && this.isServiceOperational(fallbackService)) {
            this.logger.warn(`Switching from ${integration} to ${fallbackService} for ${operation}`);
            return this.executeWithFallback(operation, fallbackService);
        } else {
            this.queueOperationForRetry(operation, integration);
            throw new ServiceUnavailableError(`${integration} service unavailable`);
        }
    }
}
```

## Performance Monitoring and Optimization

### Real-time Performance Tracking
```javascript
class PerformanceMonitor {
    constructor() {
        this.metrics = new Map();
        this.thresholds = {
            invoiceGeneration: 3000, // 3 seconds
            paymentProcessing: 5000, // 5 seconds
            reportGeneration: 10000  // 10 seconds
        };
    }
    
    startTimer(operation, context = {}) {
        const timerKey = this.generateTimerKey(operation, context);
        this.metrics.set(timerKey, {
            operation: operation,
            context: context,
            startTime: Date.now(),
            memory: this.getCurrentMemoryUsage()
        });
        return timerKey;
    }
    
    endTimer(timerKey) {
        const metric = this.metrics.get(timerKey);
        if (!metric) return null;
        
        const endTime = Date.now();
        const duration = endTime - metric.startTime;
        const memoryDelta = this.getCurrentMemoryUsage() - metric.memory;
        
        const result = {
            operation: metric.operation,
            context: metric.context,
            duration: duration,
            memoryUsage: memoryDelta,
            timestamp: new Date(metric.startTime)
        };
        
        this.recordMetric(result);
        this.checkPerformanceThresholds(result);
        this.metrics.delete(timerKey);
        
        return result;
    }
    
    recordMetric(metric) {
        // Store metric in performance database
        // Update running averages
        // Trigger alerts if thresholds exceeded
        // Generate performance insights
        
        const sheet = this.getPerformanceSheet();
        const row = [
            metric.timestamp,
            metric.operation,
            metric.duration,
            metric.memoryUsage,
            JSON.stringify(metric.context)
        ];
        
        sheet.appendRow(row);
        this.updatePerformanceStatistics(metric);
    }
    
    generatePerformanceReport(timeRange) {
        // Aggregate performance data
        // Calculate statistics and trends
        // Identify bottlenecks and optimization opportunities
        // Generate recommendations
        
        const metrics = this.getMetricsForTimeRange(timeRange);
        const report = {
            summary: this.calculateSummaryStatistics(metrics),
            trends: this.analyzeTrends(metrics),
            bottlenecks: this.identifyBottlenecks(metrics),
            recommendations: this.generateOptimizationRecommendations(metrics)
        };
        
        return report;
    }
}
```

## Deployment and Configuration Management

### Environment Configuration
```javascript
class ConfigurationManager {
    constructor() {
        this.scriptProperties = PropertiesService.getScriptProperties();
        this.userProperties = PropertiesService.getUserProperties();
        this.documentProperties = PropertiesService.getDocumentProperties();
    }
    
    initializeConfiguration() {
        const defaultConfig = {
            // Application settings
            appVersion: '1.0.0',
            environment: 'production',
            debugMode: false,
            
            // Feature flags
            enableAdvancedReporting: true,
            enablePaymentIntegration: true,
            enableMultiCurrency: true,
            
            // Performance settings
            cacheTimeout: 3600,
            batchSize: 50,
            maxRetries: 3,
            
            // Integration settings
            defaultPaymentGateway: 'stripe',
            defaultEmailService: 'gmail',
            enableAccountingSync: false
        };
        
        Object.entries(defaultConfig).forEach(([key, value]) => {
            if (!this.scriptProperties.getProperty(key)) {
                this.scriptProperties.setProperty(key, JSON.stringify(value));
            }
        });
    }
    
    getConfig(key, defaultValue = null) {
        const value = this.scriptProperties.getProperty(key);
        return value ? JSON.parse(value) : defaultValue;
    }
    
    setConfig(key, value) {
        this.scriptProperties.setProperty(key, JSON.stringify(value));
        this.notifyConfigurationChange(key, value);
    }
    
    getUserPreference(key, defaultValue = null) {
        const value = this.userProperties.getProperty(key);
        return value ? JSON.parse(value) : defaultValue;
    }
    
    setUserPreference(key, value) {
        this.userProperties.setProperty(key, JSON.stringify(value));
    }
}
```

This comprehensive technical design provides the foundation for building a robust, scalable, and feature-rich invoicing system that leverages the full power of the Google Workspace ecosystem while maintaining high standards for security, performance, and user experience.