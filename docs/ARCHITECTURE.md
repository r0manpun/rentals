# Rental Management System: design

## Architecture
React (JavaScript) + Tailwind + Recharts, built with Vite, installable as a PWA. Supabase provides PostgreSQL, sign-in and private file storage. This is the stack you proposed; no changes.

    src/domain/      money, dates, rent, profit and loss, reports, reminders (pure functions, tested)
    src/data/        one interface, two back ends: Supabase (real) and browser storage (demo)
    src/components/  reusable tables, forms, dialogs, documents
    src/pages/       one file per navigation item
    supabase/        schema, security rules, database checks

The screens never calculate money themselves; they call `src/domain`.

## Database
    profiles (users)
    properties 1─* rooms 1─* tenancies *─1 tenants
    tenancies 1─* rent_changes, rent_charges, payments, deposit_transactions
    tenancies 1─1 deposits
    expense_categories 1─* expenses *─1 properties (empty = whole business)
    recurring_expenses 1─* expenses
    properties 1─* compliance_items, other_income
    documents (property | tenant | expense), notifications (dismissed reminders), settings, audit_log

Occupancy, tenancy status, balances and deposit held are calculated, not stored.

## Screens
Dashboard, Houses (and a page per house), Rooms, Tenants (and a profile per tenant), Rent Payments, Deposits, Expenses, Financial Reports, Settings.

## Money rules
- Part month (default): monthly rent ÷ days in that month × chargeable days. Move-in and final day both count. A full month is always the full rent. 30-day, annual-daily and no-proration methods are also available.
- Charges are created from move-in up to the current month, and recalculated when dates or rent change. Manual adjustments are separate rows and are never overwritten.
- Payments clear the chosen month first, otherwise the oldest debt. Extra is credit.
- Net profit = rent and other income earned − operating expenses incurred. Deposits (both directions) are excluded. A deduction kept from a deposit is other income. A property deposit you will never recover is an expense.
- Cash flow counts only money actually received and paid.
- A custom date range that cuts a month shares that month's charge by days.

## Added after looking at other products
Room-level tools such as COHO stress per-room rent schedules and certificate tracking. From that and current UK rules this build adds: deposit protection details and reminder, England deposit cap warning, rent change history with a once-a-year warning, safety certificate and licence expiry, recurring bills, room moves that carry deposit and prepaid rent, a UK tax-year period, and a "who owes money" list.

Not built: online rent collection, bank feeds, tenant portal, maintenance tickets, e-signing, email/SMS reminders, Making Tax Digital submission.
