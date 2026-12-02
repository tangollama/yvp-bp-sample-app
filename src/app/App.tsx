import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom'
import { APP_KEY } from './env'
import { LangProvider } from './state/LangContext'
import TopBar from './components/TopBar'
import Footer from './components/Footer'
import ReadPage from './pages/ReadPage'
import SearchPage from './pages/SearchPage'
import FeedPage from './pages/FeedPage'
import EmbedPage from './pages/EmbedPage'

function Shell() {
  return (
    <div className="shell">
      <TopBar />
      <main className="main">
        <Outlet />
      </main>
      <Footer />
    </div>
  )
}

function SetupMessage() {
  return (
    <div className="shell">
      <main className="main">
        <div className="state">
          <p className="eyebrow">Scripture + Video · setup</p>
          <h1 className="state__title">Add VITE_YVP_APP_KEY to .env</h1>
          <p className="state__detail">
            Copy <code>.env.example</code> to <code>.env</code>, paste your YouVersion Platform app key, then restart{' '}
            <code>npm run dev</code>.
          </p>
        </div>
      </main>
      <Footer />
    </div>
  )
}

export default function App() {
  if (!APP_KEY) return <SetupMessage />
  return (
    <LangProvider appKey={APP_KEY}>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Routes>
          <Route element={<Shell />}>
            <Route index element={<Navigate to="/read/GEN.1" replace />} />
            <Route path="read/:ref" element={<ReadPage />} />
            <Route path="search" element={<SearchPage />} />
            <Route path="feed/:ref" element={<FeedPage />} />
            <Route path="embed" element={<EmbedPage />} />
            <Route path="*" element={<Navigate to="/read/GEN.1" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </LangProvider>
  )
}
