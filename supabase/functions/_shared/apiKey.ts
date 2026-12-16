// Reads an API key secret and checks it can go in a request header. A key pasted with curly
// quotes, an ellipsis or a stray space otherwise fails with "not a valid ByteString".
export function readApiKey(name: string, value: string | undefined): { key: string } | { error: string } {
  const key = value?.trim()
  if (!key) return { error: `${name} is not set` }
  if (!/^[\x21-\x7e]+$/.test(key)) {
    return { error: `${name} contains characters a key can't have (curly quotes, an ellipsis or a space?). Set it again with the read -s command.` }
  }
  return { key }
}
