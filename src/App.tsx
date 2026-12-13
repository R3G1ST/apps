import { useEffect } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { I18nProvider } from './lib/i18n'
import { useStore } from './lib/useStore'
import { Header } from './components/Header'
import { Footer } from './components/Footer'
import { Catalog } from './components/Catalog'
import { AppDetail } from './components/AppDetail'

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

function Shell() {
  const { data, loading, error } = useStore()
  const apps = data?.apps ?? []

  return (
    <>
      <Header />
      <ScrollToTop />
      <Routes>
        <Route
          path="/"
          element={<Catalog apps={apps} loading={loading} error={error} />}
        />
        <Route
          path="/app/:slug"
          element={<AppDetail apps={apps} loading={loading} />}
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Footer generatedAt={data?.generatedAt} />
    </>
  )
}

export default function App() {
  return (
    <I18nProvider>
      <Shell />
    </I18nProvider>
  )
}
