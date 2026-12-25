// app key -> database table
export const TABLES = {
  properties: 'properties', rooms: 'rooms', tenants: 'tenants', tenancies: 'tenancies', rentChanges: 'rent_changes',
  charges: 'rent_charges', payments: 'payments', deposits: 'deposits', depositTxns: 'deposit_transactions',
  categories: 'expense_categories', recurring: 'recurring_expenses', expenses: 'expenses', otherIncome: 'other_income',
  compliance: 'compliance_items', documents: 'documents', dismissed: 'notifications',
}
export const DEFAULT_SETTINGS = { id: 1, business_name: 'My Rentals', currency: 'GBP', proration_method: 'calendar', default_due_day: 1, asset_treatment: 'expense', uk_checks: true, reminder_days: 7, reminders: {} }
