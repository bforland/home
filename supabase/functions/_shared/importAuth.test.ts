import { describe, expect, it } from 'vitest'
import { decideImportCaller } from './importAuth'

const deniedInput = { cronSecretHeader: null, expectedCronSecret: null, authenticatedUserId: null, ownerUserId: null }

describe('decideImportCaller', () => {
  it('allows a nonempty matching cron secret, with priority over owner', () => {
    expect(decideImportCaller({ ...deniedInput, cronSecretHeader: 'secret', expectedCronSecret: 'secret' })).toBe('cron')
    expect(decideImportCaller({ cronSecretHeader: 'secret', expectedCronSecret: 'secret', authenticatedUserId: 'owner', ownerUserId: 'owner' })).toBe('cron')
  })

  it.each([[null, null], ['', ''], ['secret', ''], ['', 'secret'], ['secret', 'secreu'], ['secret', 'secret-long'], ['secret-long', 'secret'], [undefined, undefined]])('denies absent or mismatching cron secrets %s / %s', (cronSecretHeader, expectedCronSecret) => {
    expect(decideImportCaller({ ...deniedInput, cronSecretHeader, expectedCronSecret })).toBe('denied')
  })

  it('allows only a nonempty verified owner, including when cron credentials mismatch', () => {
    expect(decideImportCaller({ ...deniedInput, authenticatedUserId: 'owner', ownerUserId: 'owner' })).toBe('owner')
    expect(decideImportCaller({ cronSecretHeader: 'wrong', expectedCronSecret: 'secret', authenticatedUserId: 'owner', ownerUserId: 'owner' })).toBe('owner')
    expect(decideImportCaller({ ...deniedInput, authenticatedUserId: 'someone', ownerUserId: 'owner' })).toBe('denied')
    expect(decideImportCaller({ ...deniedInput, authenticatedUserId: '', ownerUserId: '' })).toBe('denied')
    expect(decideImportCaller({ ...deniedInput, authenticatedUserId: 'owner' })).toBe('denied')
  })
})
