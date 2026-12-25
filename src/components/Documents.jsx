import { useStore } from '../data/store.jsx'
import { Card, ConfirmButton, FormButton, Table } from './ui.jsx'
import { fmtDate } from '../domain/dates.js'

export function useOpenFile() {
  const { run } = useStore()
  return (path, name) => run(async (api) => { const a = document.createElement('a'); a.href = await api.fileUrl(path); a.download = name; a.target = '_blank'; a.rel = 'noopener'; a.click() })
}

export default function Documents({ type, id, title = 'Documents' }) {
  const { data, run, archive } = useStore(), open = useOpenFile()
  const rows = data.documents.filter((d) => d.entity_type === type && d.entity_id === id && !d.archived_at)
  return (
    <Card title={title} actions={<FormButton label="Upload" variant="ghost" title="Upload a document"
      validate={(v) => (v.file?.size > 10 * 1024 * 1024 ? 'Files must be under 10 MB.' : null)}
      onSubmit={(v) => run(async (api) => api.insert('documents', [{ entity_type: type, entity_id: id, name: v.name || v.file.name, path: await api.upload(v.file, type) }]))}
      fields={[{ name: 'file', label: 'File or photo', type: 'file', required: true, accept: 'image/*,application/pdf,.doc,.docx', full: true }, { name: 'name', label: 'Label (optional)' }]} />}>
      <Table rows={rows} empty="No documents attached." columns={[
        ['Name', (d) => <button type="button" className="text-teal-700 underline cursor-pointer" onClick={() => open(d.path, d.name)}>{d.name}</button>],
        ['Added', (d) => fmtDate(d.created_at.slice(0, 10))],
        ['', (d) => <ConfirmButton label="Remove" message={`Remove "${d.name}" from this record?`} onConfirm={() => archive('documents', d.id)} />]]} />
    </Card>
  )
}
