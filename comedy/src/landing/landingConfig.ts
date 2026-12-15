export type SocialPlatform =
  | 'instagram' | 'tiktok' | 'youtube' | 'x'
  | 'threads' | 'facebook' | 'website' | 'other'

export interface SocialLink {
  platform: SocialPlatform
  label: string
  url: string
}

export interface LandingConfig {
  displayName: string
  tagline: string
  bio: string
  headshotPath: string | null
  contactEmail: string | null
  socialLinks: SocialLink[]
}

interface ParseOptions {
  hidePlaceholders?: boolean
  onWarning?: (message: string) => void
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parsePlatform(platform: unknown): SocialPlatform {
  switch (platform) {
    case 'instagram':
    case 'tiktok':
    case 'youtube':
    case 'x':
    case 'threads':
    case 'facebook':
    case 'website':
      return platform
    default:
      return 'other'
  }
}

export function parseLandingConfig(
  rawConfig: unknown,
  { hidePlaceholders = false, onWarning = console.warn }: ParseOptions = {},
): LandingConfig {
  if (!isRecord(rawConfig) || typeof rawConfig.displayName !== 'string' || !rawConfig.displayName.trim()) {
    throw new Error('Landing config displayName must be a non-blank string')
  }

  const socialLinks: SocialLink[] = []
  for (const rawLink of Array.isArray(rawConfig.socialLinks) ? rawConfig.socialLinks : []) {
    const linkUrl = isRecord(rawLink) && typeof rawLink.url === 'string' ? rawLink.url : ''
    let isHttps = false
    try {
      isHttps = new URL(linkUrl).protocol === 'https:'
    } catch {
      // Invalid and relative URLs are rejected alongside non-HTTPS protocols.
    }
    if (!isHttps) {
      onWarning(`Dropped social link: URL must use https: (${linkUrl})`)
      continue
    }
    if (hidePlaceholders && linkUrl.includes('PLACEHOLDER')) continue
    const platform = parsePlatform(rawLink.platform)
    socialLinks.push({
      platform,
      label: typeof rawLink.label === 'string' ? rawLink.label : platform,
      url: linkUrl,
    })
  }

  return {
    displayName: rawConfig.displayName.trim(),
    tagline: typeof rawConfig.tagline === 'string' ? rawConfig.tagline : '',
    bio: typeof rawConfig.bio === 'string' && !(hidePlaceholders && rawConfig.bio.includes('PLACEHOLDER')) ? rawConfig.bio : '',
    headshotPath: typeof rawConfig.headshotPath === 'string' ? rawConfig.headshotPath : null,
    contactEmail: typeof rawConfig.contactEmail === 'string' ? rawConfig.contactEmail : null,
    socialLinks,
  }
}
