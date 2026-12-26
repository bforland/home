import { describe, expect, it } from 'vitest'
import { ALLOWED_RECORDING_TYPES, recordingContentType, recordingExtension, recordingStorage, unsupportedAudioMessage } from './recordingFile'

describe('recording file metadata', () => {
  it('matches the private recordings bucket MIME allowlist exactly', () => {
    expect(ALLOWED_RECORDING_TYPES).toEqual([
      'audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/aac', 'audio/mpeg', 'audio/wav', 'audio/webm',
    ])
  })

  it.each([
    ['set.m4a', 'm4a'], ['set.M4A', 'm4a'], ['my.set.MP3', 'mp3'],
    ['set', null], ['set.', null], ['set.m4-a', null], ['set.m4a?', null],
  ])('extracts the safe final extension from %s', (fileName, expectedExtension) => {
    expect(recordingExtension(fileName)).toBe(expectedExtension)
  })

  it.each([
    ['set.m4a', '', 'audio/mp4'],
    ['set.m4a', 'audio/x-m4a', 'audio/x-m4a'],
    ['set.M4A', '', 'audio/mp4'],
    ['set.mp3', 'application/octet-stream', 'audio/mpeg'],
    ['set.mp4', '', 'audio/mp4'], ['set.aac', '', 'audio/aac'],
    ['set.wav', '', 'audio/wav'], ['set.webm', '', 'audio/webm'],
    ['set.ogg', '', null], ['set.txt', 'text/plain', null], ['set', '', null],
  ])('selects an allowed MIME type for %s with browser type %j', (fileName, browserType, expectedType) => {
    expect(recordingContentType(fileName, browserType)).toBe(expectedType)
  })

  it('preserves every allowed browser MIME type before considering the extension', () => {
    for (const contentType of ALLOWED_RECORDING_TYPES) {
      expect(recordingContentType('recording.unknown', contentType)).toBe(contentType)
    }
  })

  it.each([
    ['set.m4a', 'audio/x-m4a', 'm4a'], ['set.MP3', '', 'mp3'],
    ['recording', 'audio/mp4', 'm4a'], ['recording', 'audio/x-m4a', 'm4a'], ['New Recording 3.5', 'audio/mpeg', 'mp3'],
  ])('stores %s with browser type %j as .%s', (fileName, browserType, extension) => {
    expect(recordingStorage(fileName, browserType)?.extension).toBe(extension)
  })

  it('refuses formats the bucket does not take, and says what to do', () => {
    expect(recordingStorage('New Recording 4.qta', 'audio/quicktime')).toBeNull()
    expect(recordingStorage('set.ogg', 'audio/ogg')).toBeNull()
    expect(unsupportedAudioMessage('New Recording 4.qta')).toContain('.qta recordings')
    expect(unsupportedAudioMessage('voice')).toContain('this kind of recording')
  })
})
