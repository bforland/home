import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// The tracker's stylesheet pulls in the shared base first and then replaces its colours. If the
// base were loaded separately, the build could put it after the tracker's palette and the public
// page's warm colours would win; and any shared colour the tracker forgot to redefine would leak in.
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const shared = read('../styles/tokens.css')
const tracker = read('./app.css')
const entry = read('./main.tsx')

const THEMES: Record<string, string> = {
  light: ':root {',
  'dark (system setting)': ':root:not([data-theme="light"]) {',
  'dark (chosen in the app)': ':root[data-theme="dark"] {',
}
// The validated categorical colours for labelling bits; both pages use the same ones on purpose.
const SHARED_ON_PURPOSE = /^--series-\d+$/
const COLOUR_VALUE = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(|\btransparent\b/i

function declarations(css: string, opener: string): Map<string, string> {
  const start = css.indexOf(opener)
  if (start === -1) throw new Error(`no block opening with ${opener}`)
  const body = css.slice(start + opener.length, css.indexOf('}', start))
  return new Map([...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]))
}

describe('tracker palette', () => {
  it('loads the shared base from inside its own stylesheet, before everything else', () => {
    const withoutComments = tracker.replace(/\/\*[\s\S]*?\*\//g, '').trimStart()
    expect(withoutComments.startsWith("@import '../styles/tokens.css';")).toBe(true)
    expect(entry).not.toMatch(/tokens\.css/)
  })

  for (const [theme, opener] of Object.entries(THEMES)) {
    it(`redefines every shared colour in the ${theme} theme`, () => {
      const redefined = declarations(tracker, opener)
      const missing = [...declarations(shared, opener)]
        .filter(([name, value]) => !SHARED_ON_PURPOSE.test(name) && (name.startsWith('--color-') || COLOUR_VALUE.test(value)))
        .map(([name]) => name)
        .filter(name => !redefined.has(name))
      expect(missing).toEqual([])
    })
  }
})
