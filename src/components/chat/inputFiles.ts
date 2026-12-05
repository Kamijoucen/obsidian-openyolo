export type InputImage = {
  mimeType: string
  data: string
  previewUrl: string
  size: number
}

function createAbortError(): Error {
  const error = new Error('Image read aborted')
  error.name = 'AbortError'
  return error
}

export function readImageFile(
  file: File,
  signal: AbortSignal,
): Promise<InputImage> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    let settled = false
    let handleSignalAbort: () => void = () => undefined

    const cleanup = () => {
      signal.removeEventListener('abort', handleSignalAbort)
      reader.onload = null
      reader.onerror = null
      reader.onabort = null
    }
    const resolveOnce = (image: InputImage) => {
      if (settled) return
      settled = true
      cleanup()
      resolve(image)
    }
    const rejectOnce = (error: Error) => {
      if (settled) return
      settled = true
      cleanup()
      reject(error)
    }
    handleSignalAbort = () => {
      if (reader.readyState === 1) {
        reader.abort()
      } else {
        rejectOnce(createAbortError())
      }
    }

    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : ''
      const match = result.match(/^data:([^;]+);base64,(.+)$/)
      if (!match) {
        rejectOnce(new Error('Failed to read image'))
        return
      }
      try {
        resolveOnce({
          mimeType: match[1],
          data: match[2],
          previewUrl: URL.createObjectURL(file),
          size: file.size,
        })
      } catch (error) {
        rejectOnce(
          error instanceof Error ? error : new Error('Failed to read image'),
        )
      }
    }
    reader.onerror = () => {
      rejectOnce(reader.error ?? new Error('Failed to read image'))
    }
    reader.onabort = () => rejectOnce(createAbortError())
    if (signal.aborted) {
      rejectOnce(createAbortError())
      return
    }
    signal.addEventListener('abort', handleSignalAbort, { once: true })
    reader.readAsDataURL(file)
  })
}

const TEXT_FILE_EXT =
  /\.(md|markdown|txt|text|json|jsonc|csv|tsv|log|ya?ml|xml|toml|ini)$/i

export function isTextLikeFile(file: File): boolean {
  return (
    file.type.startsWith('text/') ||
    file.type === 'application/json' ||
    TEXT_FILE_EXT.test(file.name)
  )
}

export function resolveFilePath(file: File): string | null {
  try {
    const req = (window as unknown as { require?: (id: string) => unknown })
      .require
    const electron = req?.('electron') as
      { webUtils?: { getPathForFile?: (target: File) => string } } | undefined
    const resolved = electron?.webUtils?.getPathForFile?.(file)
    if (resolved) return resolved
  } catch {
    // fall through to the legacy property
  }
  return (file as File & { path?: string }).path ?? null
}

export const FILE_INPUT_ACCEPT =
  'image/*,text/*,.md,.markdown,.json,.jsonc,.csv,.tsv,.log,.yaml,.yml,.xml,.toml,.ini'
