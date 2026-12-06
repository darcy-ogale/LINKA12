import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { isConfigured } from './lib/supabase';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { CountsProvider } from './context/CountsContext';
import { PresenceProvider } from './context/PresenceContext';
import { CallProvider } from './context/CallContext';
import CallOverlay from './components/CallOverlay';
import PushHost from './components/PushHost';
import NetworkStatus, { OfflineNote } from './components/NetworkStatus';
import AppSkeleton from './components/AppSkeleton';
import Login from './pages/Login';
import ForgotPassword from './pages/ForgotPassword';
import Home from './pages/Home';
import Profile from './pages/Profile';
import Messages from './pages/Messages';
import Connections from './pages/Connections';
import Notifications from './pages/Notifications';
import Explore from './pages/Explore';
import Search from './pages/Search';
import Saved from './pages/Saved';
import Settings from './pages/Settings';
import Create from './pages/Create';
import Community from './pages/Community';
import Account from './pages/Account';
import Privacy from './pages/Privacy';
import Security from './pages/Security';
import Blocked from './pages/Blocked';
import Help from './pages/Help';
import PostPage from './pages/PostPage';
import appCss from './styles/app.css?inline';
import darkCss from './styles/dark.css?inline';
import networkCss from './styles/network.css?inline';
import { useBodyClass, useStyles } from './hooks/useStyles';
import logo from './assets/logo.png';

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
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

export default function App() {
  if (!isConfigured) return <NotConfigured />;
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
                <NetworkStatus />
              </CallProvider>
            </PresenceProvider>
          </CountsProvider>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
