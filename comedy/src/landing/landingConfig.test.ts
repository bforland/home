import { describe, expect, it, vi } from 'vitest'
import { parseLandingConfig } from './landingConfig'

const validConfig = {
  displayName: 'Blake Forland',
  tagline: 'Stand-up comedian',
  bio: 'A short comedy bio.',
  headshotPath: null,
  contactEmail: null,
  socialLinks: [
    { platform: 'instagram', label: 'Instagram', url: 'https://www.instagram.com/blake' },
  ],
}

describe('parseLandingConfig', () => {
  it('preserves a valid config including optional headshot and contact details', () => {
    const completeConfig = {
      ...validConfig,
      headshotPath: './headshot.jpg',
      contactEmail: 'blake@example.com',
    }
    expect(parseLandingConfig(completeConfig)).toEqual(completeConfig)
    expect(parseLandingConfig(validConfig)).toEqual(validConfig)
  })

  it.each([undefined, null, {}, { displayName: '' }, { displayName: '  \n ' }])(
    'rejects a missing or blank display name in %j',
    (rawConfig) => {
      expect(() => parseLandingConfig(rawConfig)).toThrow(/displayName.*non-blank/i)
    },
  )

  it.each(['http://example.com', 'javascript:alert(1)', '/relative', 'not a URL'])(
    'drops a non-https URL %s and warns through the injected callback',
    (unsafeUrl) => {
      const onWarning = vi.fn()
      const parsedConfig = parseLandingConfig({
        ...validConfig,
        socialLinks: [
          ...validConfig.socialLinks,
          { platform: 'website', label: 'Unsafe link', url: unsafeUrl },
        ],
      }, { onWarning })
      expect(parsedConfig.socialLinks).toEqual(validConfig.socialLinks)
      expect(onWarning).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(unsafeUrl))
    },
  )

  it('defaults warnings to console.warn', () => {
    const warningSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      expect(parseLandingConfig({
        ...validConfig,
        socialLinks: [{ platform: 'website', label: 'Unsafe', url: 'http://example.com' }],
      }).socialLinks).toEqual([])
      expect(warningSpy).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('http://example.com'))
    } finally {
      warningSpy.mockRestore()
    }
  })

  it('maps an unknown platform to other without dropping its https link', () => {
    const unknownLink = { platform: 'mastodon', label: 'Mastodon', url: 'https://example.social/@blake' }
    expect(parseLandingConfig({ ...validConfig, socialLinks: [unknownLink] }).socialLinks)
      .toEqual([{ ...unknownLink, platform: 'other' }])
  })

  it('keeps placeholder URLs by default and hides only placeholders when requested', () => {
    const placeholderLink = {
      platform: 'youtube', label: 'YouTube', url: 'https://www.youtube.com/@PLACEHOLDER',
    }
    const setupConfig = { ...validConfig, socialLinks: [...validConfig.socialLinks, placeholderLink] }
    expect(parseLandingConfig(setupConfig).socialLinks).toEqual(setupConfig.socialLinks)
    expect(parseLandingConfig(setupConfig, { hidePlaceholders: false }).socialLinks)
      .toEqual(setupConfig.socialLinks)
    expect(parseLandingConfig(setupConfig, { hidePlaceholders: true }).socialLinks)
      .toEqual(validConfig.socialLinks)
  })

  it('hides a placeholder bio only when asked, and keeps a real bio', () => {
    const placeholderConfig = { ...validConfig, bio: 'PLACEHOLDER bio, 1–3 sentences.' }
    expect(parseLandingConfig(placeholderConfig).bio).toBe(placeholderConfig.bio)
    expect(parseLandingConfig(placeholderConfig, { hidePlaceholders: true }).bio).toBe('')
    expect(parseLandingConfig(validConfig, { hidePlaceholders: true }).bio).toBe(validConfig.bio)
  })
})
