import type { SetKind } from '../lib/database'
import { isShowKind } from '../lib/heatmap'

const labels: Record<SetKind, string> = { open_mic: 'Open mic', show: 'Show', showcase: 'Showcase', other: 'Other' }

export function KindBadge({ kind }: { kind: SetKind }) {
  return <span className={isShowKind(kind) ? 'kind-chip kind-chip-show' : 'kind-chip'}>{labels[kind]}</span>
}
