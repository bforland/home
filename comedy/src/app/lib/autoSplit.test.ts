import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSplitScheduler, type SplitOutcome } from './autoSplit'

const done: SplitOutcome = { status: 'skipped', reason: 'unchanged' }

describe('createSplitScheduler', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('waits until the outline has been quiet for the delay', async () => {
    const run = vi.fn(async () => done)
    const scheduler = createSplitScheduler(run, 30000)
    scheduler.schedule('a')
    await vi.advanceTimersByTimeAsync(20000)
    scheduler.schedule('a')
    await vi.advanceTimersByTimeAsync(20000)
    expect(run).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(10000)
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('runs a pending split straight away on flush', async () => {
    const run = vi.fn(async () => done)
    const scheduler = createSplitScheduler(run, 30000)
    scheduler.schedule('a')
    scheduler.schedule('b')
    scheduler.flush('a')
    await vi.advanceTimersByTimeAsync(0)
    expect(run).toHaveBeenCalledWith('a')
    expect(run).not.toHaveBeenCalledWith('b')
    scheduler.flush()
    await vi.advanceTimersByTimeAsync(0)
    expect(run).toHaveBeenCalledWith('b')
  })

  it('never runs the same set twice at once, but reruns once after', async () => {
    let finish: () => void = () => undefined
    const run = vi.fn(() => new Promise<SplitOutcome>(resolve => { finish = () => resolve(done) }))
    const scheduler = createSplitScheduler(run, 30000)
    scheduler.schedule('a', 0)
    scheduler.schedule('a', 0)
    scheduler.schedule('a', 0)
    expect(run).toHaveBeenCalledTimes(1)
    finish()
    await vi.advanceTimersByTimeAsync(0)
    expect(run).toHaveBeenCalledTimes(2)
  })

  it('tells listeners how it went', async () => {
    const scheduler = createSplitScheduler(vi.fn(async () => { throw new Error('nope') }), 30000)
    const events: string[] = []
    scheduler.subscribe((setId, state, detail) => events.push(`${setId}:${state}:${typeof detail === 'string' ? detail : detail.status}`))
    scheduler.schedule('a', 0)
    await vi.advanceTimersByTimeAsync(0)
    expect(events).toEqual(['a:running:', 'a:failed:nope'])
  })
})
