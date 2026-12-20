import { Icon } from './Icon'

// A Material 3 switch: a native checkbox with role="switch", so it reads as on/off and Space toggles
// it. The handle grows when on (with a check), grows again while pressed, and slides on a spring.
// The wrapping label gives it a 48dp touch area.
export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (checked: boolean) => void; label: string; disabled?: boolean }) {
  return <label className="m3-switch">
    <input type="checkbox" role="switch" checked={checked} disabled={disabled} aria-label={label} onChange={event => onChange(event.target.checked)} />
    <span className="m3-switch-handle" aria-hidden="true"><Icon name="check" size={16} /></span>
  </label>
}
