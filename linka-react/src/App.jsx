import { lazy, Suspense } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { isConfigured } from './lib/supabase';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { CountsProvider } from './context/CountsContext';
import { PresenceProvider } from './context/PresenceContext';
import { CallProvider } from './context/CallContext';
import CallOverlay from './components/CallOverlay';
import PostingHost from './components/PostingHost';
import PushHost from './components/PushHost';
import NetworkStatus, { OfflineNote } from './components/NetworkStatus';
import AppSkeleton from './components/AppSkeleton';
import {
  Login, ForgotPassword, Home, ProfilePage as Profile, MessagesPage as Messages, Connections,
  Notifications, Explore, SearchPage as Search, SearchResults, Saved, Settings, Create, Community, Account, Privacy,
  Security, Blocked, Help, PostPage, MenuPage
} from './pages/Pages';
import appCss from './styles/app.css?inline';
import darkCss from './styles/dark.css?inline';
import networkCss from './styles/network.css?inline';
import { useBodyClass, useStyles } from './hooks/useStyles';
import logo from './assets/logo.png';

// The admin control panel (/admin) is a separate thing: its own sign-in and session, none of the app around it
// (no calls, presence, notifications), and its code is only downloaded when /admin is opened.
const AdminApp = lazy(() => import('./admin/AdminApp'));
const IS_ADMIN = typeof window !== 'undefined' && /^\/admin(\/|$)/.test(window.location.pathname);

function NotConfigured() {
  useStyles([appCss]);
  return (
    <div className="lk-config">
      <img src={logo} alt="LINKA" style={{ height: 56 }} />
      <h1>Connect LINKA to Supabase</h1>
      <p>This app needs a Supabase project before it can run.</p>
      <ol>
        <li>Create a project at supabase.com.</li>
        <li>Run <code>supabase/schema.sql</code> in the SQL editor.</li>
        <li>Copy <code>.env.example</code> to <code>.env.local</code> and fill in <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code>.</li>
        <li>Restart <code>npm run dev</code>.</li>
      </ol>
      <p>See the README for the full setup guide.</p>
    </div>
  );
}

// First visit: the logo loading screen. A refreshed page: the grey app skeleton that index.html already put on screen
// (index.html's first script marks a refresh with the `lk-refresh` class on <html>).
const REFRESHED = typeof document !== 'undefined' && document.documentElement.classList.contains('lk-refresh');

function Splash() {
  useStyles([appCss, networkCss]); // never dark.css: the logo screen is always the light one
  useBodyClass('lk-booting'); // the "No network" popup stays out of the way: this screen has its own indicator
  return (
    <div className="lk-splash">
      <img src={logo} alt="LINKA" /><i className="lk-spin" />
      <OfflineNote detail="Waiting to reconnect…" />
    </div>
  );
}
const Loading = () => (REFRESHED ? <AppSkeleton /> : <Splash />);

function Protected({ children }) {
  const { session, profile, loading, recovery } = useAuth();
  const loc = useLocation();
  if (loading) return <Loading />;
  if (!session) return <Navigate to="/login" replace state={{ from: loc.pathname }} />;
  if (recovery) return <Navigate to="/reset-password" replace />;
  if (!profile) return <Loading />;
  return children;
}

function NotFound() {
  useStyles([appCss, darkCss]);
  return (
    <div className="lk-config lk-404">
      <img src={logo} alt="LINKA" style={{ height: 56 }} />
      <h1>Page not found</h1>
      <p>The page you are looking for does not exist.</p>
      <Link to="/" className="lk-404-btn">Back to home</Link>
    </div>
  );
}

const P = (el) => <Protected>{el}</Protected>;

function Shell() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ForgotPassword fromLink />} />
      <Route path="/" element={P(<Home />)} />
      <Route path="/profile" element={P(<Profile />)} />
      <Route path="/u/:username" element={P(<Profile />)} />
      <Route path="/messages" element={P(<Messages />)} />
      <Route path="/connections" element={P(<Connections />)} />
      <Route path="/notifications" element={P(<Notifications />)} />
      <Route path="/explore" element={P(<Explore />)} />
      <Route path="/search" element={P(<Search />)} />
      <Route path="/search/results" element={P(<SearchResults />)} />
      <Route path="/saved" element={P(<Saved />)} />
      <Route path="/settings" element={P(<Settings />)} />
      <Route path="/create" element={P(<Create />)} />
      <Route path="/communities/:slug" element={P(<Community />)} />
      <Route path="/post/:id" element={P(<PostPage />)} />
      <Route path="/account" element={P(<Account />)} />
      <Route path="/privacy" element={P(<Privacy />)} />
      <Route path="/security" element={P(<Security />)} />
      <Route path="/blocked" element={P(<Blocked />)} />
      <Route path="/help" element={P(<Help />)} />
      <Route path="/menu" element={P(<MenuPage />)} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

export default function App() {
  if (!isConfigured) return <NotConfigured />;
  if (IS_ADMIN) {
    return (
      <BrowserRouter>
        <Suspense fallback={null}><AdminApp /></Suspense>
      </BrowserRouter>
    );
  }
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <CountsProvider>
            <PresenceProvider>
              <CallProvider>
                <Shell />
                <CallOverlay />
                <PushHost />
                <PostingHost />
                <NetworkStatus />
              </CallProvider>
            </PresenceProvider>
          </CountsProvider>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
