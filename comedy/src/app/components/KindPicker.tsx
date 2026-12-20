import type { SetKind } from '../lib/database'
import { isShowKind } from '../lib/heatmap'
import { kindLabels } from './KindBadge'

const KINDS: SetKind[] = ['open_mic', 'show', 'showcase', 'other']

// The set's kind as a Material 3 connected button group: radio buttons joined into one row, the
// chosen one rounding off fully. Shows take the gold.
export function KindPicker({ value, onChange }: { value: SetKind; onChange: (kind: SetKind) => void }) {
  return <fieldset className="kind-picker"><legend>What was it?</legend>
    <div className="button-group">{KINDS.map(kind => <label key={kind} className="kind-option" data-show={isShowKind(kind) ? 'true' : undefined}>
      <input type="radio" name="set-kind" value={kind} checked={value === kind} onChange={() => onChange(kind)} /><span>{kindLabels[kind]}</span>
    </label>)}</div>
  </fieldset>
}
