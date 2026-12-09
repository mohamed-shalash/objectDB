import type { ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import { CatalogProvider } from './context/CatalogContext'
import { ToastProvider } from './context/ToastContext'
import { TransferProvider } from './context/TransferContext'
import { AppShell } from './components/AppShell'
import { AccessPage } from './pages/AccessPage'
import { ActivityPage } from './pages/ActivityPage'
import { BucketsPage } from './pages/BucketsPage'
import { FilesPage } from './pages/FilesPage'
import { LoginPage } from './pages/LoginPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { OverviewPage } from './pages/OverviewPage'
import { SettingsPage } from './pages/SettingsPage'

function RequireSession({ children }: { children: ReactNode }) {
  const { session } = useAuth()
  const location = useLocation()
  if (!session) {
    return <Navigate to="/" replace state={{ from: location.pathname + location.search }} />
  }
  return <>{children}</>
}

function WorkspaceProviders({ children }: { children: ReactNode }) {
  const { session } = useAuth()
  return (
    <CatalogProvider key={session?.accessKey ?? 'guest'}>
      <TransferProvider>{children}</TransferProvider>
    </CatalogProvider>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <WorkspaceProviders>
            <Routes>
              <Route path="/" element={<LoginPage />} />
              <Route
                path="/app"
                element={
                  <RequireSession>
                    <AppShell />
                  </RequireSession>
                }
              >
                <Route index element={<Navigate to="/app/overview" replace />} />
                <Route path="overview" element={<OverviewPage />} />
                <Route path="files" element={<FilesPage />} />
                <Route path="buckets" element={<BucketsPage />} />
                <Route path="access" element={<AccessPage />} />
                <Route path="activity" element={<ActivityPage />} />
                <Route path="settings" element={<SettingsPage />} />
              </Route>
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </WorkspaceProviders>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  )
}
