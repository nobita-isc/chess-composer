/** Sends a large file straight to where files are kept: ask for an address, send the file, say that it is there. */

/** fetch cannot tell how much of a file is sent. */
function send(url, headers, file, onProgress) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest()
    request.open('PUT', url)
    for (const [name, value] of Object.entries(headers)) request.setRequestHeader(name, value)
    request.upload.onprogress = (event) => { if (event.lengthComputable) onProgress?.(Math.round((event.loaded / event.total) * 100)) }
    request.onload = () => (request.status >= 200 && request.status < 300 ? resolve() : reject(new Error(`Upload failed (${request.status})`)))
    request.onerror = () => reject(new Error('Network error during upload'))
    request.send(file)
  })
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
  return (await finish(id)).data
}
