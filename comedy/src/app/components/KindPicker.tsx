import type { SetKind } from '../lib/database'
import { isShowKind } from '../lib/heatmap'

function Option({ kind, label, value, onChange, large }: { kind: SetKind; label: string; value: SetKind; onChange: (kind: SetKind) => void; large?: boolean }) {
  return <label className={`kind-option${large ? ' kind-option-large' : ''}`} data-show={isShowKind(kind) ? 'true' : undefined}>
    <input type="radio" name="set-kind" value={kind} checked={value === kind} onChange={() => onChange(kind)} /><span>{label}</span>
  </label>
}

export function KindPicker({ value, onChange }: { value: SetKind; onChange: (kind: SetKind) => void }) {
  return <fieldset className="kind-picker"><legend>What was it?</legend>
    <div className="kind-row"><Option kind="open_mic" label="Open mic" value={value} onChange={onChange} large /><Option kind="show" label="Show" value={value} onChange={onChange} large /></div>
    <div className="kind-row kind-more"><span>More:</span><Option kind="showcase" label="Showcase" value={value} onChange={onChange} /><Option kind="other" label="Other" value={value} onChange={onChange} /></div>
  </fieldset>
}
