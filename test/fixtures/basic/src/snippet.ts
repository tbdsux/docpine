import { upload } from "./index.js"

// #region start
export async function start(file: File) {
  return upload(file, { endpoint: "/upload" })
}
// #endregion
