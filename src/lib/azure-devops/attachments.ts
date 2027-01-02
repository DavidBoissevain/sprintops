import { apiVersion, AzureDevOpsError, retryOnReset, type Api, type UploadOptions } from './http.ts'
import { isAttachmentUrl } from './urls.ts'

export const attachmentEndpoints = ({ connection, urls: { project }, send, upload }: Api) => ({
  // Also for the images in work item HTML, which is untrusted, so the URL is checked first (D40).
  attachment: async (url: string) => {
    if (!isAttachmentUrl(url, connection.organization)) {
      throw new AzureDevOpsError(403, 'Not an Azure DevOps attachment')
    }
    const response = await retryOnReset(() => send(url))
    return response.blob()
  },
  // Only stores the file. It shows on an item once a write links it there.
  uploadAttachment: (file: File, options?: UploadOptions) =>
    upload<UploadedAttachment>(`${project}/_apis/wit/attachments?fileName=${encodeURIComponent(file.name)}&${apiVersion}`, file, options),
})

// The URL ends in `?fileName=`, which the item's relation leaves out.
export interface UploadedAttachment {
  id: string
  url: string
}
