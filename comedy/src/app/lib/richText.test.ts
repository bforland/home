import { describe, expect, it } from 'vitest'
import { continueList, isBulletLineAt, nestItems, parseBlocks, shiftBullets, toggleBullets } from './richText'

describe('parseBlocks', () => {
  it('reads paragraphs and nested bullets', () => {
    expect(parseBlocks('Opener line.\n\n- Groomer\n  - Yelp reviews\n  * employable\n• Tag\nClosing line.')).toEqual([
      { type: 'paragraph', text: 'Opener line.' },
      { type: 'list', items: [{ text: 'Groomer', level: 0 }, { text: 'Yelp reviews', level: 1 }, { text: 'employable', level: 1 }, { text: 'Tag', level: 0 }] },
      { type: 'paragraph', text: 'Closing line.' },
    ])
  })

  it('leaves plain text alone and does not treat a dash inside a line as a bullet', () => {
    expect(parseBlocks('Not my haircut - me.')).toEqual([{ type: 'paragraph', text: 'Not my haircut - me.' }])
  })

  it('splits two lists separated by a blank line', () => {
    expect(parseBlocks('- a\n\n- b').filter(block => block.type === 'list')).toHaveLength(2)
  })
})

describe('nestItems', () => {
  it('nests by level and treats skipped levels as one deeper', () => {
    expect(nestItems([{ text: 'a', level: 0 }, { text: 'b', level: 2 }, { text: 'c', level: 1 }, { text: 'd', level: 0 }])).toEqual([
      { text: 'a', children: [{ text: 'b', children: [] }, { text: 'c', children: [] }] },
      { text: 'd', children: [] },
    ])
  })
})

describe('toggleBullets', () => {
  it('bullets the selected lines and keeps the selection on them', () => {
    const text = 'one\ntwo\nthree'
    const edit = toggleBullets(text, 0, 7)
    expect(edit.text).toBe('- one\n- two\nthree')
    expect(edit.text.slice(edit.start, edit.end)).toBe('one\n- two')
  })

  it('removes bullets when every selected line already has one', () => {
    expect(toggleBullets('- one\n  - two', 0, 12).text).toBe('one\n  two')
  })

  it('bullets an empty line under the cursor', () => {
    expect(toggleBullets('one\n', 4, 4)).toEqual({ text: 'one\n- ', start: 6, end: 6 })
  })
})

describe('shiftBullets', () => {
  it('indents and outdents bullet lines only, within limits', () => {
    expect(shiftBullets('- a\nplain\n- b', 0, 13, 1).text).toBe('  - a\nplain\n  - b')
    expect(shiftBullets('- a', 0, 0, -1).text).toBe('- a')
    expect(shiftBullets('      - a', 0, 0, 1).text).toBe('      - a')
  })
})

describe('continueList', () => {
  it('starts the next bullet at the same level', () => {
    expect(continueList('  - Yelp', 8)).toEqual({ text: '  - Yelp\n  - ', start: 13, end: 13 })
  })

  it('ends the list on an empty bullet', () => {
    expect(continueList('- a\n- ', 6)).toEqual({ text: '- a\n', start: 4, end: 4 })
  })

  it('does nothing outside a list', () => {
    expect(continueList('plain', 5)).toBeNull()
    expect(isBulletLineAt('plain\n- b', 8)).toBe(true)
  })
})
