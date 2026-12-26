import { getSetting, putSetting } from './recordingStore'

// Saving a recording as a file the person owns. Chrome can write to a folder they choose once.
// Elsewhere (iPhone) it goes through the share sheet, where Save to Files offers iCloud Drive and
// Google Drive. Otherwise it's a normal download.
const FOLDER = 'folder'

type Permission = { mode: 'readwrite' }
type Folder = FileSystemDirectoryHandle & {
  queryPermission?: (options: Permission) => Promise<PermissionState>
  requestPermission?: (options: Permission) => Promise<PermissionState>
}
type PickFolder = (options: Permission & { id: string }) => Promise<Folder>
const folderPicker = () => (window as unknown as { showDirectoryPicker?: PickFolder }).showDirectoryPicker?.bind(window)

const isCancel = (error: unknown) => error instanceof DOMException && error.name === 'AbortError'

async function write(folder: Folder, file: File) {
  const target = await (await folder.getFileHandle(file.name, { create: true })).createWritable()
  await target.write(file)
  await target.close()
  return `the ${folder.name} folder`
}

/** Saves to the folder chosen earlier, without asking anything. Null when that isn't possible. */
export async function saveToChosenFolder(file: File): Promise<string | null> {
  if (!folderPicker()) return null
  try {
    const folder = await getSetting<Folder>(FOLDER)
    if (!folder || await folder.queryPermission?.({ mode: 'readwrite' }) !== 'granted') return null
    return await write(folder, file)
  } catch (error) {
    console.warn('Could not save to the chosen folder', error)
    return null
  }
}

function download(file: File) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = file.name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60000)
  return 'your downloads'
}

/** Saves from a tap, asking where if needed. Returns where it went, or null if it was cancelled. */
export async function saveToPhone(file: File): Promise<string | null> {
  const pick = folderPicker()
  try {
    if (pick) {
      const known = await getSetting<Folder>(FOLDER)
      if (known && await known.requestPermission?.({ mode: 'readwrite' }) === 'granted') {
        // The folder may have been deleted since; then choose again.
        try { return await write(known, file) } catch (error) { console.warn('Could not use the chosen folder', error) }
      }
      const folder = await pick({ id: 'recordings', mode: 'readwrite' })
      const where = await write(folder, file)
      await putSetting(FOLDER, folder)
      return where
    }
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file] })
      return 'where you chose'
    }
  } catch (error) {
    if (isCancel(error)) return null
    console.warn('Could not save there, so downloading instead', error)
  }
  return download(file)
}
