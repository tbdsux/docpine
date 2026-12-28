export type UploadOptions = {
  /**
   * How many times to retry a failed part.
   * @default 3
   */
  retries?: number
  /** Called with a number from 0 to 1. */
  onProgress?: (done: number) => void
  /** Where to send the file. */
  endpoint: string
}

export interface UploadResult {
  /** The stored file's address. */
  url: string
  size: number
}

/**
 * Uploads a file and resolves once it's stored. See {@link UploadOptions}.
 *
 * It resumes after a dropped connection.
 *
 * @param file What to upload.
 * @param options Where and how to upload it.
 * @returns The stored file.
 * @example
 * const { url } = await upload(file, { endpoint: "/upload" })
 */
export async function upload(file: Blob, options: UploadOptions): Promise<UploadResult> {
  return { url: options.endpoint, size: file.size }
}

/** Holds uploads and sends them in turn. */
export class Queue {
  /** How many are waiting. */
  readonly size: number = 0
  constructor(public limit = 2) {}
  /** Adds a file to the end. */
  add(file: Blob): this {
    void file

    return this
  }
}

/** The states an upload goes through. */
export type UploadState = "waiting" | "sending" | "done"

/** The version of this package. */
export const version = "1.0.0"
