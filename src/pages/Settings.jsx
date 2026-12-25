import { useStore, api } from '../data/store.jsx';
import {
  Button,
  Card,
  ConfirmButton,
  Empty,
  Form,
  PageTitle,
  Table,
} from '../components/ui.jsx';
import { PRORATION } from '../domain/rent.js';
import { REMINDER_TYPES } from '../domain/reminders.js';
import { saveFile } from '../export.js';
import { today } from '../domain/dates.js';

export default function Settings() {
  const { data, run, isAdmin, reload } = useStore();
  const s = data.settings;
  // const initial = { ...s, ...Object.fromEntries(Object.keys(REMINDER_TYPES).map((k) => ['r_' + k, s.reminders?.[k] !== false])) }

  // The database shows the audit trail only to the owner, so seeing entries identifies the owner.
  const isOwner = api.demo || (isAdmin && data.audit.length > 0);
  const initial = {
    ...s,
    ...Object.fromEntries(
      Object.keys(REMINDER_TYPES).map((k) => [
        'r_' + k,
        s.reminders?.[k] !== false,
      ]),
    ),
  };

  const submit = (v) => {
    const reminders = Object.fromEntries(
      Object.keys(REMINDER_TYPES).map((k) => [k, v['r_' + k]]),
    );
    const patch = Object.fromEntries(
      Object.entries(v).filter(([k]) => !k.startsWith('r_')),
    );
    return run((a) => a.update('settings', 1, { ...patch, reminders }));
  };
  const backup = () => {
    const { me, ...rest } = data;
    saveFile(
      new Blob([JSON.stringify(rest, null, 2)], { type: 'application/json' }),
      `rental-backup-${today()}.json`,
    );
  };
  return (
    <>
      <PageTitle title='Settings' />

      <div className='space-y-4'>
        <Card title='Business and rent rules'>
          {isAdmin ? (
            <Form
              initial={initial}
              onSubmit={submit}
              fields={[
                {
                  name: 'business_name',
                  label: 'Business name',
                  required: true,
                },
                {
                  name: 'currency',
                  label: 'Currency',
                  type: 'select',
                  required: true,
                  options: [
                    'GBP',
                    'EUR',
                    'USD',
                    'INR',
                    'PKR',
                    'NGN',
                    'AED',
                    'CAD',
                    'AUD',
                  ].map((c) => [c, c]),
                },
                {
                  name: 'proration_method',
                  label: 'Default part-month calculation',
                  type: 'select',
                  required: true,
                  options: Object.entries(PRORATION),
                  hint: 'Changing this recalculates tenancies that have no method of their own.',
                },
                {
                  name: 'default_due_day',
                  label: 'Default rent due day',
                  type: 'number',
                  min: 1,
                  max: 31,
                  required: true,
                },
                {
                  name: 'asset_treatment',
                  label: 'Asset purchases in profit and loss',
                  type: 'select',
                  required: true,
                  options: [
                    ['expense', 'Count as an expense'],
                    ['capital', 'Keep out of profit (show as assets)'],
                  ],
                },
                {
                  name: 'reminder_days',
                  label: 'Remind me this many days ahead',
                  type: 'number',
                  min: 1,
                  max: 60,
                  required: true,
                },
                {
                  name: 'uk_checks',
                  label:
                    'UK (England) checks: deposit cap and protection, rent increase warnings, tax year',
                  type: 'checkbox',
                },
                ...Object.entries(REMINDER_TYPES).map(([k, l]) => ({
                  name: 'r_' + k,
                  label: 'Remind: ' + l,
                  type: 'checkbox',
                })),
              ]}
            />
          ) : (
            <Empty>Only an administrator can change settings.</Empty>
          )}
        </Card>
        {!api.demo && isAdmin && (
          <Card title='People with access'>
            <Table
              rows={data.profiles}
              columns={[
                ['Email', (p) => p.email],
                ['Name', (p) => p.full_name],
                [
                  'Role',
                  (p) =>
                    !isOwner || p.id === data.me.id ? (
                      p.role
                    ) : (
                      <p>admin</p>
                    ),
                ],
              ]}
            />
          </Card>
        )}
        <Card
          title='Backup'
          actions={
            <Button
              variant='ghost'
              onClick={backup}>
              Download backup (JSON)
            </Button>
          }>
          <p className='text-sm text-slate-600'>
            Download a copy of your records every month and keep it somewhere
            private: it contains tenant personal data. Uploaded files are not
            included. See the README for database backups.
          </p>
        </Card>
        {isOwner && (
          <Card title='Recent changes (audit trail)'>
            <Table
              rows={data.audit.slice(0, 50)}
              empty='No changes yet.'
              columns={[
                ['When', (a) => new Date(a.at).toLocaleString('en-GB')],
                [
                  'Who',
                  (a) =>
                    data.profiles.find((p) => p.id === a.user_id)?.email ||
                    (api.demo ? 'Demo user' : '—'),
                ],
                ['Record', (a) => a.table_name],
                ['Action', (a) => a.action.toLowerCase()],
                [
                  'Changed',
                  (a) => (
                    <span className='text-xs'>
                      {a.old_row
                        ? Object.keys(a.new_row)
                            .filter(
                              (k) =>
                                JSON.stringify(a.old_row[k]) !==
                                JSON.stringify(a.new_row[k]),
                            )
                            .map(
                              (k) =>
                                `${k}: ${JSON.stringify(a.old_row[k])} → ${JSON.stringify(a.new_row[k])}`,
                            )
                            .join('; ')
                        : a.new_row?.amount != null
                          ? `amount ${a.new_row.amount}`
                          : a.new_row?.name || ''}
                    </span>
                  ),
                ],
              ]}
            />
          </Card>
        )}
        {api.demo && (
          <Card title='Demo data'>
            <ConfirmButton
              label='Reset sample data'
              message='Replace everything in this demo with fresh sample data?'
              onConfirm={async () => {
                api.reset();
                await reload();
              }}
            />
          </Card>
        )}
      </div>

      {/* <div className="space-y-4">
      <Card title="Business and rent rules">{isAdmin ? <Form initial={initial} onSubmit={submit} fields={[
        { name: 'business_name', label: 'Business name', required: true }, { name: 'currency', label: 'Currency', type: 'select', required: true, options: ['GBP', 'EUR', 'USD', 'INR', 'PKR', 'NGN', 'AED', 'CAD', 'AUD'].map((c) => [c, c]) },
        { name: 'proration_method', label: 'Default part-month calculation', type: 'select', required: true, options: Object.entries(PRORATION), hint: 'Changing this recalculates tenancies that have no method of their own.' },
        { name: 'default_due_day', label: 'Default rent due day', type: 'number', min: 1, max: 31, required: true },
        { name: 'asset_treatment', label: 'Asset purchases in profit and loss', type: 'select', required: true, options: [['expense', 'Count as an expense'], ['capital', 'Keep out of profit (show as assets)']] },
        { name: 'reminder_days', label: 'Remind me this many days ahead', type: 'number', min: 1, max: 60, required: true },
        { name: 'uk_checks', label: 'UK (England) checks: deposit cap and protection, rent increase warnings, tax year', type: 'checkbox' },
        ...Object.entries(REMINDER_TYPES).map(([k, l]) => ({ name: 'r_' + k, label: 'Remind: ' + l, type: 'checkbox' }))]} /> : <Empty>Only an administrator can change settings.</Empty>}</Card>
      {!api.demo && isAdmin && <Card title="People with access"><Table rows={data.profiles} columns={[
        ['Email', (p) => p.email], ['Name', (p) => p.full_name], ['Role', (p) => p.id === data.me.id ? p.role : (
          <select className="rounded border border-slate-300 p-1" value={p.role} onChange={(e) => { const role = e.target.value; if (confirm(`Change ${p.email} to ${role}?`)) run((a) => a.update('profiles', p.id, { role })) }}>
            {['pending', 'manager', 'admin'].map((r) => <option key={r}>{r}</option>)}</select>)]]} /></Card>}
      <Card title="Backup" actions={<Button variant="ghost" onClick={backup}>Download backup (JSON)</Button>}><p className="text-sm text-slate-600">Download a copy of your records every month and keep it somewhere private: it contains tenant personal data. Uploaded files are not included. See the README for database backups.</p></Card>
      {isAdmin && <Card title="Recent changes (audit trail)"><Table rows={data.audit.slice(0, 50)} empty="No changes yet." columns={[
        ['When', (a) => new Date(a.at).toLocaleString('en-GB')], ['Who', (a) => data.profiles.find((p) => p.id === a.user_id)?.email || (api.demo ? 'Demo user' : '—')], ['Record', (a) => a.table_name], ['Action', (a) => a.action.toLowerCase()],
        ['Changed', (a) => <span className="text-xs">{a.old_row ? Object.keys(a.new_row).filter((k) => JSON.stringify(a.old_row[k]) !== JSON.stringify(a.new_row[k])).map((k) => `${k}: ${JSON.stringify(a.old_row[k])} → ${JSON.stringify(a.new_row[k])}`).join('; ') : a.new_row?.amount != null ? `amount ${a.new_row.amount}` : a.new_row?.name || ''}</span>]]} /></Card>}
      {api.demo && <Card title="Demo data"><ConfirmButton label="Reset sample data" message="Replace everything in this demo with fresh sample data?" onConfirm={async () => { api.reset(); await reload() }} /></Card>}
    </div> */}
    </>
  );
}
