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
  arch?: string | null
  sha256?: string
}

export interface ReleaseRef {
  version: string
  tag: string
  publishedAt: string
  url: string
  prerelease: boolean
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
  prerelease: boolean
  publishedAt: string
  notes: string
  downloads: number
  platforms: Partial<Record<PlatformId, Asset[]>>
  history: ReleaseRef[]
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
