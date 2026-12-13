export type PlatformId =
  | 'macos'
  | 'windows'
  | 'linux'
  | 'androidtv'
  | 'android'
  | 'ios'

export interface Asset {
  name: string
  url: string
  size: number
  downloads: number
  ext: string
  sha256?: string
}

export interface AppEntry {
  slug: string
  repo: string
  name: string
  tagline: string
  description: string
  category: string
  icon: string | null
  screenshots: string[]
  topics: string[]
  homepage: string | null
  license: string | null
  version: string
  tag: string
  publishedAt: string
  notes: string
  downloads: number
  platforms: Partial<Record<PlatformId, Asset[]>>
  repoUrl: string
  releasesUrl: string
  downloadsUrl: string
  installNotes: Record<string, string> | null
}

export interface StoreData {
  generatedAt: string
  owner: string
  apps: AppEntry[]
}
