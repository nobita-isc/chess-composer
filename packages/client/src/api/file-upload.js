/** Sends a large file straight to where files are kept: ask for an address, send the file, say that it is there. */

const ATTEMPTS = 3

/** Our own server says why; a bucket answers with XML for programs. */
function reason({ status, responseText }) {
  try {
    return JSON.parse(responseText).error || `The file was refused (${status})`
  } catch {
    return `The file was refused (${status})`
  }
}

/** fetch cannot tell how much of a file is sent. */
function send(url, headers, file, onProgress) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest()
    request.open('PUT', url)
    for (const [name, value] of Object.entries(headers)) request.setRequestHeader(name, value)
    request.upload.onprogress = (event) => { if (event.lengthComputable) onProgress?.(Math.round((event.loaded / event.total) * 100)) }
    request.onload = () => (request.status >= 200 && request.status < 300 ? resolve() : reject(new Error(reason(request))))
    request.onerror = () => reject(new Error('Network error during upload'))
    request.send(file)
  })
}

/** The file has arrived: a lost answer must not cost sending it again. Asking twice is safe. */
async function repeated(finish) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await finish()
    } catch (error) {
      if (attempt === ATTEMPTS || !(error.status === 0 || error.status >= 500)) throw error
      await new Promise((resolve) => setTimeout(resolve, attempt * 1000))
    }
  }
}

/**
 * @param {import('./ApiClient.js').ApiClient} apiClient
 * @param {'video'|'lesson'} kind
 * @param {File} file
 * @param {{ onProgress?: (percent: number) => void, finish: (id: string) => Promise<{ data: object }> }} opts
 */
export async function uploadFile(apiClient, kind, file, { onProgress, finish }) {
  const { id, url, headers } = (await apiClient.post('/file-uploads', { kind, name: file.name, type: file.type, size: file.size })).data
  await send(url, headers, file, onProgress)
  return (await repeated(() => finish(id))).data
}
