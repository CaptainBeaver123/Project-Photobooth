import React from 'react';
import { BrowserRouter, HashRouter, Navigate, Route, Routes } from 'react-router-dom';
const Router = window.location.protocol === 'file:' ? HashRouter : BrowserRouter;
import { ToastProvider } from './components/ui/Toast';
import { LastUpdatedBadge } from './components/ui/LastUpdatedBadge';
import { BoothProvider } from './context/BoothContext';
import { RemoteProvider } from './context/RemoteContext';
import { HomePage } from './pages/HomePage';
import { RemoteRoleSelectPage } from './pages/remote/RemoteRoleSelectPage';
import { RemoteHostPage } from './pages/remote/RemoteHostPage';
import { RemoteControllerPage } from './pages/remote/RemoteControllerPage';
import { BoothSetupPage } from './pages/booth/BoothSetupPage';
import { TemplateSelectPage } from './pages/booth/TemplateSelectPage';
import { CapturePage } from './pages/booth/CapturePage';
import { SessionReviewPage } from './pages/booth/SessionReviewPage';
import { PreviewPage } from './pages/booth/PreviewPage';
import { SharePage } from './pages/SharePage';
import { AdminOverviewPage } from './pages/admin/AdminOverviewPage';
import { AdminEventsPage } from './pages/admin/AdminEventsPage';
import { AdminTemplatesPage } from './pages/admin/AdminTemplatesPage';
import { AdminGalleryPage } from './pages/admin/AdminGalleryPage';
import { AdminHistoryPage } from './pages/admin/AdminHistoryPage';
import { SessionGalleryPage } from './pages/admin/SessionGalleryPage';
import { AdminDslrPage } from './pages/admin/AdminDslrPage';
import { AdminSettingsPage } from './pages/admin/AdminSettingsPage';

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-[#FAFAFC] p-6 text-center text-[#25243A]">
          <h1 className="text-2xl font-extrabold">Something went wrong</h1>
          <p className="mt-2 text-sm text-[#77768A]">
            Please refresh the page to continue your photobooth session.
          </p>
          <button
            type="button"
            onClick={() => window.location.assign('/')}
            className="mt-5 rounded-full bg-[#8B5CF6] px-6 py-2.5 text-sm font-semibold text-white cursor-pointer"
          >
            Back to Home
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <BoothProvider>
          <RemoteProvider>
          <Router>
            <Routes>
              <Route path="/" element={<HomePage />} />

              {/* Remote Mode (Host / Transmitter & Receiver / Controller) */}
              <Route path="/remote" element={<RemoteRoleSelectPage />} />
              <Route path="/remote/host" element={<RemoteHostPage />} />
              <Route path="/remote/controller" element={<RemoteControllerPage />} />

              {/* Guest Photobooth Flow */}
              <Route path="/booth" element={<BoothSetupPage />} />
              <Route path="/booth/templates" element={<TemplateSelectPage />} />
              <Route path="/booth/capture" element={<CapturePage />} />
              <Route path="/booth/review" element={<SessionReviewPage />} />
              <Route path="/booth/preview" element={<PreviewPage />} />

              {/* Public QR Sharing */}
              <Route path="/share/:token" element={<SharePage />} />

              {/* Admin Dashboard */}
              <Route path="/admin" element={<AdminOverviewPage />} />
              <Route path="/admin/events" element={<AdminEventsPage />} />
              <Route path="/admin/templates" element={<AdminTemplatesPage />} />
              <Route path="/gallery" element={<SessionGalleryPage />} />
              <Route path="/admin/gallery" element={<AdminGalleryPage />} />
              <Route path="/admin/history" element={<AdminHistoryPage />} />
              <Route path="/admin/dslr" element={<AdminDslrPage />} />
              <Route path="/admin/settings" element={<AdminSettingsPage />} />

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Router>
          <LastUpdatedBadge />
          </RemoteProvider>
        </BoothProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}

export default App;
