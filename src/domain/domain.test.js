import { describe, it, expect } from 'vitest'
import { prorate, expectedCharges, diffCharges, allocate, depositSummary, validateTenancy, roomStatus, moveOutPreview, depositCap, rentFor } from './rent.js'
import { summarise, dueRecurring } from './finance.js'
import { buildReport } from './reports.js'
import { taxYear } from './dates.js'

const room = (id, pid, rent, extra = {}) => ({ id, property_id: pid, name: id, monthly_rent: rent, ...extra })
const ten = (id, room_id, start, extra = {}) => ({ id, tenant_id: 'p' + id, room_id, start_date: start, agreed_rent: 650, due_day: 1, ...extra })
const base = (o = {}) => ({ settings: { asset_treatment: 'expense' }, properties: [{ id: 'A', name: 'House A' }, { id: 'B', name: 'House B' }],
  rooms: [room('r1', 'A', 650), room('r2', 'A', 550), room('r3', 'B', 700)], tenants: [], tenancies: [], charges: [], payments: [], rentChanges: [],
  deposits: [], depositTxns: [], expenses: [], otherIncome: [], recurring: [], compliance: [],
  categories: [['rent', 'property', 'Property rent'], ['util', 'operating', 'Utilities'], ['rep', 'operating', 'Repairs'], ['furn', 'asset', 'Furniture'], ['dep', 'refundable_deposit', 'House deposit paid']].map(([id, c, name]) => ({ id, class: c, name })), ...o })
const gen = (t, asOf, changes = []) => expectedCharges(t, changes, asOf).map((c, i) => ({ ...c, id: t.id + i }))
const pay = (tenancy_id, amount, paid_on, extra = {}) => ({ id: Math.random(), tenancy_id, amount, paid_on, kind: 'payment', ...extra })

describe('required scenarios', () => {
  it('1: move in on the 1st charges a full month', () => {
    expect(gen(ten('t', 'r1', '2026-03-01'), '2026-03-31')[0]).toMatchObject({ amount: 650, days: 31 })
  })
  it('2: move in halfway is pro rata by calendar days', () => {
    expect(gen(ten('t', 'r1', '2026-04-16'), '2026-04-30')[0]).toMatchObject({ amount: 325, days: 15 })
    expect(prorate(650, '2026-03-01', 16)).toBe(335.48)
  })
  it('3: move out halfway stops charges', () => {
    const c = gen(ten('t', 'r1', '2026-03-01', { end_date: '2026-04-15' }), '2026-12-31')
    expect(c.map((x) => x.amount)).toEqual([650, 325])
  })
  it('4: partial payment, including several payments on one charge', () => {
    const c = gen(ten('t', 'r1', '2026-03-01'), '2026-03-01')
    const a = allocate(c, [pay('t', 200, '2026-03-01'), pay('t', 100, '2026-03-05', { charge_id: c[0].id })], 0, '2026-03-01')
    expect(a.charges[0]).toMatchObject({ paid: 300, balance: 350, status: 'partial' })
    expect(allocate(c, [pay('t', 200, '2026-03-01')], 0, '2026-03-10').charges[0].status).toBe('overdue')
  })
  it('5: overpayment becomes credit and then pays the next month', () => {
    const t = ten('t', 'r1', '2026-03-01')
    expect(allocate(gen(t, '2026-03-01'), [pay('t', 800, '2026-03-01')]).credit).toBe(150)
    const a = allocate(gen(t, '2026-04-01'), [pay('t', 800, '2026-03-01')], 0, '2026-04-01')
    expect(a.charges[1]).toMatchObject({ paid: 150, balance: 500 })
  })
  it('6: early move-out after paying in full gives a refund figure', () => {
    const t = ten('t', 'r1', '2026-04-01')
    const d = base({ tenancies: [t], charges: gen(t, '2026-04-01'), payments: [pay('t', 650, '2026-04-01')] })
    const p = moveOutPreview(t, d, '2026-04-15')
    expect([p.finalRentCharge.amount, p.credit, p.outstanding]).toEqual([325, 325, 0])
    const after = allocate(p.charges, [...d.payments, pay('t', 325, '2026-04-20', { kind: 'refund' })])
    expect([after.credit, after.outstanding]).toEqual([0, 0])
  })
  it('7: partial deposit refund after deductions', () => {
    const d = base({ deposits: [{ tenancy_id: 't', expected: 700 }], depositTxns: [['received', 700], ['deduction', 100], ['refund', 600]].map(([type, amount]) => ({ tenancy_id: 't', type, amount, txn_date: '2026-03-01' })) })
    expect(depositSummary('t', d)).toMatchObject({ held: 0, deducted: 100, refunded: 600, status: 'part refunded' })
  })
  it('8 and 9: room is vacant after move-out and can be re-let, but never double-booked', () => {
    const old = ten('a', 'r1', '2026-01-01', { end_date: '2026-03-31' })
    const d = base({ tenancies: [old] })
    expect(roomStatus(d.rooms[0], d, '2026-03-31').status).toBe('occupied')
    expect(roomStatus(d.rooms[0], d, '2026-04-01').status).toBe('vacant')
    expect(validateTenancy(ten('b', 'r1', '2026-04-01'), d)).toBeNull()
    expect(validateTenancy(ten('b', 'r1', '2026-03-31'), d)).toMatch(/occupied/)
    d.rooms[0].shared = true; d.rooms[0].capacity = 2
    expect(validateTenancy(ten('b', 'r1', '2026-03-01'), d)).toBeNull()
  })
  it('10: each room keeps its own price and an agreed rent can differ', () => {
    const d = base()
    expect(d.rooms.map((r) => r.monthly_rent)).toEqual([650, 550, 700])
    expect(gen(ten('t', 'r1', '2026-01-01', { agreed_rent: 600 }), '2026-01-01')[0].amount).toBe(600)
  })
  const example = () => {
    const t = ten('t', 'r1', '2026-03-01', { agreed_rent: 5000 })
    const e = (category_id, amount, property_id = 'A') => ({ category_id, amount, property_id, expense_date: '2026-03-10', paid_on: '2026-03-10' })
    return base({ tenancies: [t], charges: gen(t, '2026-03-01'), payments: [pay('t', 4000, '2026-03-02')],
      otherIncome: [{ property_id: 'A', amount: 200, received_on: '2026-03-05' }], expenses: [e('rent', 2000), e('util', 300), e('rep', 150), e('furn', 250), e('dep', 900), e('util', 80, 'B')],
      deposits: [{ tenancy_id: 't', expected: 700 }], depositTxns: [{ tenancy_id: 't', type: 'received', amount: 700, txn_date: '2026-03-01' }] })
  }
  const march = { from: '2026-03-01', to: '2026-03-31' }
  it('11, 12, 14: property expenses, profit and filters', () => {
    const d = example()
    expect(summarise(d, { ...march, propertyId: 'A' })).toMatchObject({ totalIncome: 5200, operating: 2700, net: 2500 })
    expect(summarise(d, march)).toMatchObject({ operating: 2780, net: 2420 })
    expect(summarise(d, { from: '2026-04-01', to: '2026-04-30' }).net).toBe(0)
    expect(summarise(d, { from: '2026-01-01', to: '2026-12-31', propertyId: 'B' })).toMatchObject({ operating: 80, net: -80, loss: 80 })
    expect(buildReport('pnl_house', d, march).total.at(-1)).toBe(2420)
    expect(buildReport('pnl_all', d, { ...march, propertyId: 'A' }).rows.find((r) => r[0] === 'Net profit')[1]).toBe(2500)
  })
  it('13: deposits are never income or expense, but do move cash', () => {
    const s = summarise(example(), march)
    expect(s).toMatchObject({ depositsHeld: 700, propertyDepositsHeld: 900, otherIncome: 200, cashIn: 4900, cashOut: 3680, outstanding: 1000 })
  })
})

describe('other rules', () => {
  it('asset purchases can be kept out of profit', () => {
    const d = base({ expenses: [{ category_id: 'furn', amount: 250, expense_date: '2026-03-01', asset_treatment: 'capital' }] })
    expect(summarise(d, { from: '2026-03-01', to: '2026-03-31' })).toMatchObject({ operating: 0, capital: 250 })
  })
  it('rent changes apply from their month only', () => {
    const t = ten('t', 'r1', '2026-01-01'), ch = [{ tenancy_id: 't', effective_from: '2026-03-01', amount: 700 }]
    expect(gen(t, '2026-04-01', ch).map((c) => c.amount)).toEqual([650, 650, 700, 700])
    expect(rentFor(t, ch, '2026-02-01')).toBe(650)
  })
  it('recalculation updates and archives stored rent charges', () => {
    const t = ten('t', 'r1', '2026-01-01'), stored = gen(t, '2026-03-01')
    const diff = diffCharges(stored, expectedCharges({ ...t, end_date: '2026-02-14' }, [], '2026-03-01'))
    expect(diff.inserts).toHaveLength(0)
    expect(diff.updates.map((u) => u.patch.amount ?? 'archived')).toEqual([325, 'archived'])
  })
  it('a room move carries deposit and credit without counting as cash or income', () => {
    const d = base({ tenancies: [ten('a', 'r1', '2026-03-01', { end_date: '2026-03-15' }), ten('b', 'r3', '2026-03-16')],
      depositTxns: [['a', 'received'], ['a', 'transfer_out'], ['b', 'transfer_in']].map(([tenancy_id, type]) => ({ tenancy_id, type, amount: 650, txn_date: type === 'received' ? '2026-03-01' : '2026-03-16' })),
      payments: [pay('a', 650, '2026-03-01'), pay('a', 300, '2026-03-16', { kind: 'transfer_out' }), pay('b', 300, '2026-03-16', { kind: 'transfer_in' })] })
    expect([depositSummary('a', d).held, depositSummary('b', d).held]).toEqual([0, 650])
    expect(summarise(d, { from: '2026-03-01', to: '2026-03-31' })).toMatchObject({ rentReceived: 650, rentRefunded: 0, cashIn: 1300, cashOut: 0, depositsHeld: 650 })
  })
  it('proration methods, deposit cap, tax year, recurring bills', () => {
    expect(prorate(600, '2026-02-01', 14, 'thirty')).toBe(280)
    expect(prorate(600, '2026-02-01', 28, 'thirty')).toBe(600)
    expect(prorate(600, '2026-03-01', 10, 'annual')).toBe(197.26)
    expect(depositCap(650)).toBe(750)
    expect(taxYear(2026)).toEqual({ from: '2026-04-06', to: '2027-04-05' })
    const d = base({ recurring: [{ id: 'x', title: 'Net', amount: 30, day_of_month: 31, start_date: '2026-01-15' }] })
    expect(dueRecurring(d, '2026-03-01').map((e) => e.expense_date)).toEqual(['2026-01-31', '2026-02-28'])
  })
})
