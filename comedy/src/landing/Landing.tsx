import type { LandingConfig, SocialPlatform } from './landingConfig'

function PlatformIcon({ platform }: { platform: SocialPlatform }) {
  const iconPaths: Record<SocialPlatform, string> = {
    instagram: 'M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4Z M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M17 7h.01',
    tiktok: 'M14 3v12a4 4 0 1 1-4-4 M14 3c0 4 3 6 6 6',
    youtube: 'M21 8v8a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3Z M10 9l5 3-5 3Z',
    x: 'M4 3l16 18h-5L4 3h5l11 18 M20 3 4 21',
    threads: 'M19 7c-1-3-4-4-7-4-6 0-9 4-9 9s3 9 9 9c5 0 8-3 8-6 0-4-4-6-8-5-5 1-5 7 0 7 4 0 5-4 3-8-1-2-4-2-6-1',
    facebook: 'M14 21v-9h4l1-4h-5V6a2 2 0 0 1 2-2h3V1h-3a6 6 0 0 0-6 6v1H7v4h3v9',
    website: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M3 12h18 M12 3c-5 5-5 13 0 18 5-5 5-13 0-18',
    other: 'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2 M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2',
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={iconPaths[platform]} />
    </svg>
  )
}

export function Landing({ config }: { config: LandingConfig }) {
  const initials = config.displayName.split(/\s+/).map((namePart) => namePart[0]).slice(0, 2).join('')

  return (
    <div className="landing page-column">
      <main>
        <header className="landing-header">
          <p className="eyebrow">A little time on the mic</p>
          {config.headshotPath ? (
            <img className="portrait" src={config.headshotPath} alt={config.displayName} width="120" height="120" />
          ) : (
            <div className="portrait monogram" aria-hidden="true">{initials}</div>
          )}
          <h1>{config.displayName}</h1>
          <p className="tagline">{config.tagline}</p>
          {config.bio && <p className="bio">{config.bio}</p>}
        </header>
        <nav className="social-links" aria-label="Find me online">
          {config.socialLinks.map((socialLink) => (
            <a className="social-link" href={socialLink.url} key={`${socialLink.platform}:${socialLink.url}`}>
              <PlatformIcon platform={socialLink.platform} />
              <span>{socialLink.label}</span>
              <span className="link-arrow" aria-hidden="true">↗</span>
            </a>
          ))}
          {config.contactEmail && (
            <a className="social-link" href={`mailto:${config.contactEmail}`}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true" focusable="false">
                <path d="M3 5h18v14H3Z M3 5l9 8 9-8" />
              </svg>
              <span>Email</span>
            </a>
          )}
        </nav>
        {/* Upcoming shows — Phase 3: Supabase public view; not rendered yet. */}
        {/* Latest clips — Phase 3: Supabase public view; not rendered yet. */}
      </main>
      <footer className="landing-footer">
        <a href="https://bforland.gitlab.io/home/">Back to the main site</a>
        <nav aria-label="Legal"><a href="./privacy.html">Privacy</a><a href="./terms.html">Terms</a></nav>
      </footer>
    </div>
  )
}
