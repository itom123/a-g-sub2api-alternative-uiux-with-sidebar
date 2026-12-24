import type { LoginAgreementDocument } from '@/types'

export function agreementDocumentRoute(doc: LoginAgreementDocument) {
  return {
    name: 'LegalDocument',
    params: {
      documentId: doc.id || doc.title,
    },
  }
}
