export interface LegalSection {
  title: string
  paragraphs: string[]
}

export interface LegalDocument {
  title: string
  updatedAt: string
  contactEmail: string
  intro?: string[]
  sections: LegalSection[]
}
