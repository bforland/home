export interface ImportCallerInput {
  cronSecretHeader: string | null | undefined
  expectedCronSecret: string | null | undefined
  authenticatedUserId: string | null | undefined
  ownerUserId: string | null | undefined
}

export function decideImportCaller({ cronSecretHeader, expectedCronSecret, authenticatedUserId, ownerUserId }: ImportCallerInput): 'cron' | 'owner' | 'denied' {
  if (cronSecretHeader && expectedCronSecret) {
    let secretDifference = cronSecretHeader.length ^ expectedCronSecret.length
    const comparisonLength = Math.max(cronSecretHeader.length, expectedCronSecret.length)
    for (let characterIndex = 0; characterIndex < comparisonLength; characterIndex += 1) {
      secretDifference |= (cronSecretHeader.charCodeAt(characterIndex) || 0) ^ (expectedCronSecret.charCodeAt(characterIndex) || 0)
    }
    if (secretDifference === 0) return 'cron'
  }
  if (authenticatedUserId && authenticatedUserId === ownerUserId) return 'owner'
  return 'denied'
}
