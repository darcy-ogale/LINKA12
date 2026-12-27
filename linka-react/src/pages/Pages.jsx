/**
 * Every page of LINKA in one file, in the same order as the routes in App.jsx:
 *   Login          /login
 *   ForgotPassword /forgot-password and /reset-password
 *   Home           /
 *   Profile        /profile and /u/:username
 *   Messages       /messages
 *   Connections    /connections
 *   Notifications  /notifications
 *   Explore        /explore
 *   Search         /search
 *   SearchResults  /search/results
 *   Saved          /saved
 *   Create         /create
 *   Community      /communities/:slug
 *   PostPage       /post/:id
 *   Settings       /settings
 *   Account        /account
 *   Security       /security
 *   Blocked        /blocked
 *   Privacy        /privacy
 *   Help           /help
 *   MenuPage       /menu (the phone "Menu": tap your picture in the top bar on a phone)
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useCall } from '../context/CallContext';
import { useCounts } from '../context/CountsContext';
import { useActiveStatus, useLeftAt, useOnline } from '../context/PresenceContext';
import ActiveAvatar from '../components/ActiveAvatar';
import StoryViewer from '../components/StoryViewer';
import { fetchStoryGroups, markMyDaySeen, myDayHasNewViews, newestStoryAt } from '../services/stories';
import { onStoryPosted } from '../lib/posting';
import { usePosting } from '../hooks/usePosting';
import { useToast } from '../context/ToastContext';
import AppLayout from '../layouts/AppLayout';
import HomeLayout from '../layouts/HomeLayout';
import SectionLayout, { PageHead } from '../layouts/SectionLayout';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { usePeopleSearch } from '../hooks/usePeopleSearch';
import { usePush } from '../hooks/usePush';
import { useBodyClass, useStyles } from '../hooks/useStyles';
import Avatar, { AvatarImg, initialOf } from '../components/Avatar';
import CallCard from '../components/CallCard';
import EditProfileModal from '../components/EditProfileModal';
import { EmptyState, ErrorBox, Loading } from '../components/EmptyState';
import Feed from '../components/Feed';
import { Lightbox } from '../components/Gallery';
import HomeSidebarRight from '../components/HomeSidebarRight';
import { IconAccount, IconBack, IconBell, IconBlock, IconBookmark, IconCamera, IconChat, IconChevronDown, IconCompose, IconExplore, IconGamepad, IconHelp, IconLock, IconLogout, IconMail, IconMessengerSmile, IconMusic, IconPalette, IconPencil, IconPeople, IconPhone, IconPhoto, IconPin, IconPlusCircle, IconSearch, IconSend, IconSettings, IconShield, IconSmile, IconStar, IconUser, IconVideo } from '../components/Icons';
import { chatItems, ForwardModal, MaIcon, messageItems, MessageMenu, MessageSheet, Quote, ReplyBar, snippet } from '../components/MessageActions';
import PasswordField, { MailIcon } from '../components/PasswordField';
import { relationshipLabel } from '../lib/relationship';
import { cancelInvitation, getPartner, myInvitations, respondInvitation } from '../services/relationship';
import PeopleModal from '../components/PeopleModal';
import PersonCard from '../components/PersonCard';
import PhotoAdjust from '../components/PhotoAdjust';
import PhotoViewer from '../components/PhotoViewer';
import PostCard from '../components/PostCard';
import PostComposer from '../components/PostComposer';
import ProfilePhotos from '../components/ProfilePhotos';
import PushPrompt from '../components/PushPrompt';
import { FloatingPicker, ReactionBadge, ReactionsModal, useLongPress, useReactionStyles } from '../components/Reactions';
import Stories from '../components/Stories';
import StoryCreator from '../components/StoryCreator';
import UiModal from '../components/UiModal';
import { authMessage, changePassword, clearDeactivatedNotice, deactivatedNotice, isValidEmail, passwordRules, passwordScore, sendRecoveryEmail, setNewPassword, signIn, signInWithProvider, signUp, verifyRecoveryCode } from '../services/auth';
import { fetchCommunities, fetchCommunity, setMembership } from '../services/communities';
import { acceptRequest, blockState, blockUser, fetchMyConnections, listBlocked, mutualCounts, relationWith, removeConnection, sendRequest, suggestedPeople, unblockUser } from '../services/connections';
import { deleteChat, deleteForEveryone, fetchConversations, fetchMessages, forwardMessage, hideMessage, joinTyping, markRead as markMessagesRead, openConversation, searchMessages, sendMessage, subscribeMessages } from '../services/messages';
import { fetchNotifications, markAllRead, markRead as markNotificationRead, removeNotification, subscribeNotifications } from '../services/notifications';
import { lastActiveAt } from '../services/activity';
import { changeProfilePhoto, currentPhotos, deleteProfilePhoto, fetchProfilePhotos, setCurrentPhoto } from '../services/photos';
import { fetchLikedPosts, fetchPost, fetchPosts, fetchSavedPosts, setSaved, trendingHashtags } from '../services/posts';
import { connectionCount, getProfile, getProfileByUsername, postCount, searchPeople, updateProfile, usernameAvailable } from '../services/profiles';
import { fetchReactions, REACTION_LABELS, reactionsAvailable, setReaction, subscribeReactions, withMine } from '../services/reactions';
import { validateImage } from '../services/storage';
import { reloadLatest } from '../lib/appUpdate';
import { parseCallLine } from '../lib/callLine';
import { activeAgo, activeMins, firstName, formatClock, formatDayLabel, formatListTime, friendlyError, plural, timeAgo, timeAgoLong } from '../lib/format';
import { mark } from '../lib/mark';
import { isNetworkError, reportNetworkProblem } from '../lib/network';
import { loadRecent, personEntry, saveRecent, withoutRecent, withRecent } from '../lib/recentSearches';
import { supabase } from '../lib/supabase';
import { USERNAME_HELP, USERNAME_MAX, usernameProblem } from '../lib/username';
import alphaImg from '../assets/badge/badge.png';
import founderImg from '../assets/badge/Fbadge.png';
import coFounderImg from '../assets/badge/Cbadge.png';
import verifiedImg from '../assets/badge/Verified.png';
import AuthStage from '../components/AuthStage';
import appCss from '../styles/app.css?inline';
import forgotCss from '../styles/forgot.css?inline';
import actionsCss from '../styles/message-actions.css?inline';
import searchPageCss from '../styles/search-page.css?inline';
import styleCss from '../styles/style.css?inline';
import uiCss from '../styles/ui.css?inline';

/* ==========================================================================
   Login (/login)
   ========================================================================== */

export function Login() {
  useStyles([styleCss, uiCss, appCss]);
  const { session, loading } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ text: '', ok: false });
  const [signup, setSignup] = useState(false);
  const [soon, setSoon] = useState(''); // 'google' | 'whatsapp' while the "coming soon" window is open
  const [deactivated] = useState(deactivatedNotice); // signed out because an admin deactivated the account

  if (!loading && session) return <Navigate to="/" replace />;

  const submit = async (e) => {
    e.preventDefault();
    if (!email.trim() || !password) { setMsg({ text: 'Please enter your email and password.' }); return; }
    if (!isValidEmail(email.trim())) { setMsg({ text: 'Please enter a valid email address.' }); return; }
    setBusy(true); setMsg({ text: '' });
    try {
      await signIn(email.trim(), password, remember);
      clearDeactivatedNotice(); // (still deactivated? the app signs out again and says so)
      navigate('/', { replace: true });
    } catch (err) {
      // no connection: a floating popup (components/NetworkStatus.jsx), not red text under the button
      if (isNetworkError(err)) { reportNetworkProblem(); setMsg({ text: '' }); } else setMsg({ text: authMessage(err) });
      setBusy(false);
    }
  };

  // Google and WhatsApp are not set up yet, so they open a friendly "coming soon" window instead of the raw error page
  // the browser would show. To turn Google on later: enable it in Supabase and set VITE_GOOGLE_LOGIN=true (see the README).
  const social = async (provider) => {
    if (provider !== 'google' || import.meta.env.VITE_GOOGLE_LOGIN !== 'true') { setSoon(provider); return; }
    try { await signInWithProvider(provider); } catch (err) { if (isNetworkError(err)) reportNetworkProblem(); else setMsg({ text: authMessage(err) }); }
  };

  return (
    <>
      <main className="au-page">
        <AuthStage />

        <section className="au-panel">
          <div className="login-card">
            <div className="login-header">
              <h2><span className="pc-only">Welcome Back</span><span className="ph-only">Hello there!</span></h2>
              <p><span className="pc-only">Log in to stay connected with your friends</span><span className="ph-only">Sign in to LINKA</span></p>
              <span className="lg-chip pc-only">Stay Close. Stay Connected.</span>
            </div>

            {deactivated && (
              <div className="lk-deactivated" role="alert">
                <strong>Your account has been deactivated</strong>
                {deactivated.reason && <span>Reason: {deactivated.reason}</span>}
                <span>If you think this is a mistake, contact LINKA support.</span>
              </div>
            )}

            <form id="loginForm" onSubmit={submit} noValidate>
              <div className="input-group">
                <label htmlFor="email" className="sr-only">Email address</label>
                <div className="input-wrapper">
                  {MailIcon}
                  <input type="email" id="email" placeholder="Enter email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
                </div>
              </div>

              <div className="input-group">
                <label htmlFor="password" className="sr-only">Password</label>
                <PasswordField id="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Enter password" />
              </div>

              <div className="form-options">
                <label className="remember">
                  <input type="checkbox" id="remember" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                  <span className="custom-checkbox" />
                  <span>Remember me</span>
                </label>
                <Link to="/forgot-password" className="forgot-password">Forgot password?</Link>
              </div>

              <button type="submit" className={`login-button${busy ? ' loading' : ''}`} id="loginButton" disabled={busy}>
                <span className="button-text">Log in</span>
                <span className="loader" />
              </button>
              <div className="message" id="message" role="alert" style={{ color: msg.ok ? '#16804a' : '#d92d20' }}>{msg.text}</div>
            </form>

            <div className="divider"><span /><p>or continue with</p><span /></div>

            <div className="social-login">
              <button className="social-button" type="button" onClick={() => social('google')}>
                <ProviderIcon provider="google" />
                Google
              </button>
              <button className="social-button" type="button" onClick={() => social('whatsapp')}>
                <ProviderIcon provider="whatsapp" />
                WhatsApp
              </button>
            </div>

            <p className="signup">
              <span className="pc-only">New to LINKA?</span><span className="ph-only">New here?</span>{' '}
              <a href="#create" onClick={(e) => { e.preventDefault(); setSignup(true); }}>Create an account</a>
            </p>
          </div>
        </section>
      </main>

      {signup && <SignUpModal onClose={() => setSignup(false)} onDone={(text) => { setSignup(false); setMsg({ text, ok: true }); }} />}
      {soon && <SoonModal provider={soon} onClose={() => setSoon('')} onSignup={() => { setSoon(''); setSignup(true); }} />}
    </>
  );
}

/** The Google and WhatsApp marks, used on the log in buttons and in the "coming soon" window. */
function ProviderIcon({ provider }) {
  return provider === 'whatsapp' ? (
    <svg viewBox="0 0 24 24" fill="#25D366" aria-hidden="true">
                  <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
                </svg>
  ) : (
    <svg viewBox="0 0 24 24">
                  <path d="M21.35 12.23c0-.79-.07-1.55-.23-2.27H12v4.3h5.23a4.47 4.47 0 0 1-1.94 2.93v2.43h3.14c1.84-1.69 2.92-4.18 2.92-7.39Z" fill="#4285F4" />
                  <path d="M12 21.5c2.63 0 4.84-.87 6.45-2.35l-3.14-2.43c-.87.58-1.98.92-3.31.92-2.55 0-4.72-1.72-5.5-4.04H3.25v2.51A9.74 9.74 0 0 0 12 21.5Z" fill="#34A853" />
                  <path d="M6.5 13.6a5.86 5.86 0 0 1 0-3.2V7.89H3.25a9.73 9.73 0 0 0 0 8.22L6.5 13.6Z" fill="#FBBC05" />
                  <path d="M12 6.36c1.43 0 2.71.49 3.73 1.46l2.8-2.8C16.84 3.46 14.63 2.5 12 2.5a9.74 9.74 0 0 0-8.75 5.39L6.5 10.4C7.28 8.08 9.45 6.36 12 6.36Z" fill="#EA4335" />
                </svg>
  );
}

/** What Google and WhatsApp open until they are set up: a LINKA window instead of a raw error page. */
function SoonModal({ provider, onClose, onSignup }) {
  const name = provider === 'whatsapp' ? 'WhatsApp' : 'Google';
  return (
    <UiModal title={`${name} sign-in is coming soon`} onClose={onClose} className="su-modal soon-modal" headless>
      <div className="soon-hero">
        <button type="button" className="su-close" onClick={onClose}>Close</button>
        <span className="soon-icon"><ProviderIcon provider={provider} /></span>
      </div>
      <div className="soon-body">
        <h2>{name} sign-in is coming soon</h2>
        <p>We are still setting it up. Until then, log in with your email and password, or create a LINKA account in a minute.</p>
        <div className="ui-actions"><button type="button" className="ui-btn primary" autoFocus onClick={onClose}>Got it</button></div>
        <p className="su-foot">New to LINKA? <button type="button" onClick={onSignup}>Create account</button></p>
      </div>
    </UiModal>
  );
}

function SignUpModal({ onClose, onDone }) {
  const navigate = useNavigate();
  const [f, setF] = useState({ firstName: '', lastName: '', username: '', email: '', password: '', confirm: '', birthDate: '' });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [top, setTop] = useState('');
  const set = (k) => (e) => { setF((x) => ({ ...x, [k]: e.target.value })); setErrors((x) => ({ ...x, [k]: '' })); };

  // live "is it free?" check for the username they type
  const [avail, setAvail] = useState(''); // '' | 'ok' | 'taken'
  const checked = useRef(new Map());
  const isFree = async (u) => {
    if (!checked.current.has(u)) checked.current.set(u, await usernameAvailable(u));
    return checked.current.get(u);
  };

  useEffect(() => {
    setAvail('');
    const u = f.username.trim().toLowerCase();
    if (usernameProblem(u)) return undefined;
    let stale = false;
    const t = setTimeout(async () => {
      try { const ok = await isFree(u); if (!stale) setAvail(ok ? 'ok' : 'taken'); } catch { /* unknown: say nothing */ }
    }, 350);
    return () => { stale = true; clearTimeout(t); };
  }, [f.username]);

  const onUsername = (e) => {
    const v = e.target.value.toLowerCase().replace(/\s+/g, '');
    setF((x) => ({ ...x, username: v }));
    setErrors((x) => ({ ...x, username: '' }));
  };

  const validate = async () => {
    const er = {};
    if (!f.firstName.trim()) er.firstName = 'Please enter your first name.';
    if (!f.lastName.trim()) er.lastName = 'Please enter your last name.';
    const u = f.username.trim().toLowerCase();
    const problem = usernameProblem(u);
    if (problem) er.username = problem;
    if (!isValidEmail(f.email.trim())) er.email = 'Please enter a valid email address.';
    if (f.password.length < 8 || passwordScore(f.password) < 3) er.password = 'Use 8+ characters with an uppercase letter, a number or a symbol.';
    if (f.confirm !== f.password) er.confirm = 'The passwords do not match.';
    if (!f.birthDate) er.birthDate = 'Please enter your date of birth.';
    else {
      const age = (Date.now() - new Date(f.birthDate).getTime()) / (365.25 * 86400000);
      if (age < 13) er.birthDate = 'You must be at least 13 years old to join LINKA.';
      if (age > 120 || age < 0) er.birthDate = 'Please enter a valid date of birth.';
    }
    if (!er.username) {
      try { if (!(await usernameAvailable(u))) er.username = 'That username is taken.'; } catch { /* the database will enforce it */ }
    }
    return er;
  };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setTop('');
    const er = await validate();
    setErrors(er);
    if (Object.keys(er).length) { setBusy(false); return; }
    try {
      const { needsConfirmation } = await signUp({ ...f, email: f.email.trim(), fullName: `${f.firstName.trim()} ${f.lastName.trim()}`, username: f.username.trim().toLowerCase() });
      if (needsConfirmation) onDone('Account created! Check your email and click the confirmation link, then log in.');
      else navigate('/', { replace: true });
    } catch (err) { if (isNetworkError(err)) reportNetworkProblem(); else setTop(authMessage(err)); setBusy(false); }
  };

  const Err = ({ k }) => (errors[k] ? <p className="lk-field-err" role="alert">{errors[k]}</p> : null);

  return (
    <UiModal title="Create your LINKA account" onClose={onClose} className="su-modal" headless>
      <div className="su-top">
        <div>
          <h2>Create your LINKA account</h2>
          <p>It only takes a minute.</p>
        </div>
        <button type="button" className="su-close" onClick={onClose}>Close</button>
      </div>
      <form className="ui-form su-form" onSubmit={submit} noValidate>
        <div className="ui-row-2">
          <div className="ui-field"><label htmlFor="su-first">First name</label><input id="su-first" placeholder="First name" autoComplete="given-name" value={f.firstName} onChange={set('firstName')} /><Err k="firstName" /></div>
          <div className="ui-field"><label htmlFor="su-last">Last name</label><input id="su-last" placeholder="Last name" autoComplete="family-name" value={f.lastName} onChange={set('lastName')} /><Err k="lastName" /></div>
        </div>
        <div className="ui-field"><label htmlFor="su-user">Username</label><input id="su-user" placeholder="e.g. darcy12" autoComplete="username" autoCapitalize="none" spellCheck="false" maxLength={USERNAME_MAX} value={f.username} onChange={onUsername} /><Err k="username" />
          {!errors.username && avail === 'ok' && <p className="lk-field-ok" aria-live="polite">✓ This username is available.</p>}
          {!errors.username && avail === 'taken' && <p className="lk-field-err" role="alert">That username is taken.</p>}
          {!errors.username && !avail && <p className="lk-hint">{USERNAME_HELP}</p>}</div>
        <div className="ui-field"><label htmlFor="su-email">Email</label><input id="su-email" type="email" placeholder="you@example.com" autoComplete="email" value={f.email} onChange={set('email')} /><Err k="email" /></div>
        <div className="ui-row-2 su-pw">
        <div className="ui-field"><label htmlFor="su-pass">Password</label><input id="su-pass" type="password" placeholder="Create a password" autoComplete="new-password" value={f.password} onChange={set('password')} /><Err k="password" /></div>
        <div className="ui-field"><label htmlFor="su-conf">Confirm password</label><input id="su-conf" type="password" placeholder="Re-enter password" autoComplete="new-password" value={f.confirm} onChange={set('confirm')} /><Err k="confirm" /></div>
        </div>
        <div className="ui-field"><label htmlFor="su-dob">Date of birth</label><input id="su-dob" type="date" max={new Date().toISOString().slice(0, 10)} value={f.birthDate} onChange={set('birthDate')} /><Err k="birthDate" /></div>
        {top && <p className="lk-field-err" role="alert">{top}</p>}
        <div className="ui-actions"><button type="submit" className="ui-btn primary" disabled={busy}>{busy ? 'Creating…' : 'Create account'}</button></div>
        <p className="su-foot">Already have an account? <button type="button" onClick={onClose}>Log in</button></p>
      </form>
    </UiModal>
  );
}

/* ==========================================================================
   ForgotPassword (/forgot-password and /reset-password)
   ========================================================================== */

const LEVEL = [
  { name: ' ', color: '#eaecf0' },
  { name: 'Weak', color: '#d92d20' },
  { name: 'Fair', color: '#f79009' },
  { name: 'Good', color: '#2e90fa' },
  { name: 'Strong', color: '#12a15f' },
];

/**
 * Account recovery. Same three steps as the original design:
 *  1) email  2) 6-digit code (or the link in the same email)  3) new password.
 * `/reset-password` (the link in the email) opens directly at step 3.
 */
export function ForgotPassword({ fromLink = false }) {
  useStyles([styleCss, forgotCss, appCss]);
  const { session, recovery, signOut } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [email, setEmail] = useState('');
  const [digits, setDigits] = useState(['', '', '', '', '', '']);
  const [pw1, setPw1] = useState('');
  const [pw2, setPw2] = useState('');
  const [errs, setErrs] = useState({});
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  const boxes = useRef([]);

  useEffect(() => { if (fromLink && session && recovery) setStep(2); }, [fromLink, session, recovery]);
  useEffect(() => {
    if (wait <= 0) return undefined;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const err = (k, v = '') => setErrs((e) => ({ ...e, [k]: v }));

  const send = async (e) => {
    e?.preventDefault();
    if (!isValidEmail(email.trim())) { err('e1', 'Please enter a valid email address.'); return; }
    err('e1'); setBusy(true);
    try {
      await sendRecoveryEmail(email.trim());
      setStep(1); setWait(30); setDigits(['', '', '', '', '', '']);
      setTimeout(() => boxes.current[0]?.focus(), 50);
    } catch (ex) { if (isNetworkError(ex)) reportNetworkProblem(); else err('e1', authMessage(ex)); }
    setBusy(false);
  };

  const setDigit = (i, v) => {
    const d = v.replace(/\D/g, '').slice(0, 1);
    setDigits((x) => x.map((c, k) => (k === i ? d : c)));
    err('e2');
    if (d && boxes.current[i + 1]) boxes.current[i + 1].focus();
  };
  const onPaste = (e) => {
    const d = (e.clipboardData.getData('text') || '').replace(/\D/g, '').slice(0, 6);
    if (!d) return;
    e.preventDefault();
    setDigits(Array.from({ length: 6 }, (_, k) => d[k] || ''));
    boxes.current[Math.min(d.length, 5)]?.focus();
  };

  const verify = async (e) => {
    e.preventDefault();
    const code = digits.join('');
    if (code.length < 6) { err('e2', 'Enter all 6 digits.'); return; }
    setBusy(true);
    try { await verifyRecoveryCode(email.trim(), code); setStep(2); }
    catch (ex) { if (isNetworkError(ex)) reportNetworkProblem(); else err('e2', authMessage(ex)); }
    setBusy(false);
  };

  const score = passwordScore(pw1);
  const lv = !pw1 ? 0 : score <= 1 ? 1 : score;
  const reset = async (e) => {
    e.preventDefault();
    if (pw1.length < 8 || score < 3) { err('e3', 'Choose a stronger password (8+ characters plus uppercase, number or symbol).'); return; }
    if (pw1 !== pw2) { err('e3', 'The passwords do not match.'); return; }
    setBusy(true); err('e3');
    try { await setNewPassword(pw1); await signOut(); setStep(3); }
    catch (ex) { if (isNetworkError(ex)) reportNetworkProblem(); else err('e3', authMessage(ex)); }
    setBusy(false);
  };

  const stepCls = (n) => `${step === n ? 'active' : ''}${step > n ? ' done' : ''}`.trim();
  const masked = email.replace(/^(.{2}).*(@.*)$/, '$1•••$2');

  return (
    <>
      <main className="au-page">
        <AuthStage />

        <section className="au-panel">
          <div className="login-card fp-card">
            <ol className="fp-steps" aria-label="Progress">
              <li className={stepCls(0)} data-s="1"><i>1</i><span>Find account</span></li>
              <li className={stepCls(1)} data-s="2"><i>2</i><span>Verify</span></li>
              <li className={step === 3 ? 'done' : stepCls(2)} data-s="3"><i>3</i><span>New password</span></li>
            </ol>

            <form className={`fp-step${step === 0 ? ' show' : ''}`} onSubmit={send} noValidate>
              <div className="fp-icon">🔍</div>
              <h2>Forgot your password?</h2>
              <p className="fp-sub">Enter the email address linked to your LINKA account and we will email you a verification code and link.</p>
              <div className="input-group">
                <label htmlFor="fpEmail">Email address</label>
                <div className="input-wrapper">
                  {MailIcon}
                  <input type="email" id="fpEmail" placeholder="you@example.com" autoComplete="email" value={email} onChange={(e) => { setEmail(e.target.value); err('e1'); }} />
                </div>
                <p className="fp-error" role="alert">{errs.e1}</p>
              </div>
              <button className="fp-btn" type="submit" disabled={busy}>{busy && step === 0 ? 'Sending...' : 'Send code'}</button>
              <Link className="fp-back" to="/login">← Back to log in</Link>
            </form>

            <form className={`fp-step${step === 1 ? ' show' : ''}`} onSubmit={verify} noValidate>
              <div className="fp-icon">📨</div>
              <h2>Check your email</h2>
              <p className="fp-sub">We sent a message to <b>{masked}</b>. Enter the 6-digit code below, or simply click the link in that email.</p>
              <div className="fp-code" onPaste={onPaste}>
                {digits.map((d, i) => (
                  <input key={i} ref={(el) => { boxes.current[i] = el; }} inputMode="numeric" maxLength={1} aria-label={`Digit ${i + 1}`} value={d}
                    className={errs.e2 ? 'bad' : ''} onChange={(e) => setDigit(i, e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Backspace' && !d && boxes.current[i - 1]) { boxes.current[i - 1].focus(); } }} />
                ))}
              </div>
              <p className="fp-error center" role="alert">{errs.e2}</p>
              <button className="fp-btn" type="submit" disabled={busy}>{busy && step === 1 ? 'Verifying...' : 'Verify code'}</button>
              <p className="fp-resend">Did not get it? <button type="button" disabled={wait > 0 || busy} onClick={send}>Resend code</button> <span>{wait > 0 ? `in ${wait}s` : ''}</span></p>
              <button className="fp-back as-btn" type="button" onClick={() => { setStep(0); setWait(0); }}>← Use a different email</button>
            </form>

            <form className={`fp-step${step === 2 ? ' show' : ''}`} onSubmit={reset} noValidate>
              <div className="fp-icon">🔐</div>
              <h2>Create a new password</h2>
              <p className="fp-sub">Choose a strong password you have not used before.</p>
              <div className="input-group">
                <label htmlFor="pw1">New password</label>
                <PasswordField id="pw1" value={pw1} onChange={(e) => setPw1(e.target.value)} placeholder="At least 8 characters" autoComplete="new-password" eyeClass="fp-eye" />
                <div className="fp-meter"><i style={{ width: `${lv * 25}%`, background: LEVEL[lv].color }} /></div>
                <p className="fp-strength" style={{ color: lv ? LEVEL[lv].color : '#667085' }}>{LEVEL[lv].name}</p>
                <ul className="fp-rules">
                  {[['len', '8+ characters'], ['up', 'Uppercase letter'], ['num', 'A number'], ['sym', 'A symbol']].map(([k, label]) => (
                    <li key={k} className={passwordRules[k](pw1) ? 'ok' : ''}>{label}</li>
                  ))}
                </ul>
              </div>
              <div className="input-group">
                <label htmlFor="pw2">Confirm password</label>
                <PasswordField id="pw2" value={pw2} onChange={(e) => setPw2(e.target.value)} placeholder="Re-enter password" autoComplete="new-password" eyeClass="fp-eye" />
                <p className="fp-error" role="alert">{errs.e3}</p>
              </div>
              <button className="fp-btn" type="submit" disabled={busy || !(session)}>{busy ? 'Saving...' : 'Reset password'}</button>
              {!session && <p className="fp-error center">Your recovery session has expired. Start again from the first step.</p>}
            </form>

            <div className={`fp-step${step === 3 ? ' show' : ''}`}>
              <div className="fp-check">✓</div>
              <h2>Password updated</h2>
              <p className="fp-sub">Your password was changed successfully. You can now log in with your new password.</p>
              <a className="fp-btn as-link" href="/login" onClick={(e) => { e.preventDefault(); navigate('/login'); }}>Back to log in</a>
            </div>
          </div>

          <ul className="fp-points">
            <li><span>✓</span> Verification sent to your email</li>
            <li><span>✓</span> Links and codes expire for your safety</li>
            <li><span>✓</span> Strong password required</li>
          </ul>
        </section>
      </main>
    </>
  );
}

/* ==========================================================================
   Home (/)
   ========================================================================== */

export function Home() {
  const { profile } = useAuth();
  const [composer, setComposer] = useState(null); // { autoPhoto, panel }
  const [newPost, setNewPost] = useState(null);
  const [version, setVersion] = useState(0);

  const open = (o = {}) => setComposer(o);

  return (
    <HomeLayout right={<HomeSidebarRight postsVersion={version} />}>
      <PushPrompt />
      <Stories />

      <section className="create-post card">
        <div className="create-post-top">
          <div className="avatar small-avatar"><AvatarImg profile={profile} /></div>
          <button type="button" className="post-input" id="openPost" onClick={() => open()}>What's on your mind, {firstName(profile)}?</button>
        </div>
        <div className="create-post-actions">
          <button type="button" className="post-action photo-action" onClick={() => open({ autoPhoto: true })}>
            <span className="pa-ico"><IconPhoto /></span>Photo
          </button>
          <button type="button" className="post-action" onClick={() => open({ panel: 'feeling' })}>
            <span className="pa-ico"><IconSmile /></span>Feeling
          </button>
          <button type="button" className="post-action" onClick={() => open({ panel: 'place' })}>
            <span className="pa-ico"><IconStar /></span>Activity
          </button>
        </div>
      </section>

      <Feed
        options={{ homeOnly: true }}
        prepend={newPost}
        empty={(
          <section className="post card">
            <EmptyState icon={<IconPhoto />} title="Your feed is empty">
              When you and the people you connect with start posting, it will all show up here. Share the first post!
            </EmptyState>
          </section>
        )}
      />

      {composer && (
        <PostComposer
          autoPhoto={composer.autoPhoto}
          initialPanel={composer.panel}
          onClose={() => setComposer(null)}
          onPosted={(p) => { setNewPost(p); setVersion((v) => v + 1); }}
        />
      )}
    </HomeLayout>
  );
}

/* ==========================================================================
   Profile (/profile and /u/:username)
   ========================================================================== */

const BADGES = {
  verified: { img: verifiedImg, label: 'Verified' },
  founder: { img: founderImg, label: 'Founder' },
  co_founder: { img: coFounderImg, label: 'Co-Founder' },
  alpha_tester: { img: alphaImg, label: 'Alpha Tester' },
};

const ico = (d) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>;

export function ProfilePage() {
  const { username } = useParams();
  const { user, profile: me, setProfile: setMe } = useAuth();
  const navigate = useNavigate();
  const { toast, confirm } = useToast();
  const [profile, setProfile] = useState(null);
  const [state, setState] = useState('loading'); // loading | ready | missing | error
  const [error, setError] = useState(null);
  const [tab, setTab] = useState('posts');
  const [counts, setCounts] = useState({ connections: 0, posts: 0 });
  const [friends, setFriends] = useState([]);
  const [photoData, setPhotoData] = useState({ items: [], historyOk: true });
  const [viewer, setViewer] = useState(null); // { scope: 'all' | 'avatar' | 'cover' | 'post', start }
  const [rel, setRel] = useState({ state: 'none' });
  const [partner, setPartner] = useState(null); // who this profile is listed with (after they confirmed)
  const [storyGroup, setStoryGroup] = useState(null); // this person's My Day (when I may see it): the ring on the profile picture
  const [storyOpen, setStoryOpen] = useState(false);
  const [newViews, setNewViews] = useState(false); // my own profile: somebody viewed my My Day since I last opened it (the ring lights up)
  const marking = useRef(Promise.resolve()); // "I opened my My Day" being saved: ask about new views only after it
  const reloadRef = useRef(null);
  useEffect(() => onStoryPosted(() => reloadRef.current?.()), []); // my story I was posting is up: show the ring
  const sending = usePosting().some((x) => x.status === 'sending'); // my own My Day is being posted: the ring on my picture spins
  const act = useActiveStatus(profile?.id); // the green dot / "Active now" (only for people whose status I may see)
  const [invites, setInvites] = useState({ incoming: [], outgoing: [] }); // my own profile: partner invitations waiting for an answer
  const [inviteBusy, setInviteBusy] = useState(false);
  const { refresh: refreshCounts } = useCounts();
  const [blk, setBlk] = useState(null); // 'by_me' | 'by_them' | null: who blocked whom between me and this person
  const [editing, setEditing] = useState(false);
  const [composer, setComposer] = useState(null);
  const [newPost, setNewPost] = useState(null);
  const [menu, setMenu] = useState(false);
  const [friendsModal, setFriendsModal] = useState(false);
  const [busy, setBusy] = useState(false);
  const coverRef = useRef(null);
  const avatarRef = useRef(null);
  const [adjust, setAdjust] = useState(null); // the profile picture just chosen, in the "Choose profile picture" dialog
  const phone = useMediaQuery('(max-width: 600px)'); // phones get Facebook's layout: About / Connections / Photos are tabs

  const isMe = !username || (me && username.toLowerCase() === me.username);

  const load = useCallback(async () => {
    setState('loading'); setError(null); setTab('posts'); setViewer(null);
    try {
      const p = isMe ? await getProfile(user.id) : await getProfileByUsername(username);
      if (!p) { setState('missing'); return; }
      setProfile(p);
      const [c, n, ph] = await Promise.all([
        connectionCount(p.id), postCount(p.id),
        // the Photos tab is optional: if it can not load, the rest of the profile still works
        fetchProfilePhotos(p).catch(() => ({ items: currentPhotos(p), historyOk: true })),
      ]);
      setCounts({ connections: c, posts: n });
      setPhotoData(ph);
      setBlk(null);
      setPartner(await getPartner(p.relationship_partner).catch(() => null));
      const sg = (await fetchStoryGroups(user.id, p.id).catch(() => []))[0] || null;
      setStoryGroup(sg);
      setNewViews(p.id === user.id && sg ? await myDayHasNewViews(user.id, sg.stories.map((s) => s.id), newestStoryAt(sg.stories)).catch(() => false) : false);
      if (p.id === user.id) {
        const mine = await fetchMyConnections(user.id);
        setFriends(mine.accepted.map((r) => r.other));
        setInvites(await myInvitations(user.id).catch(() => ({ incoming: [], outgoing: [] })));
      } else {
        setFriends([]);
        setInvites({ incoming: [], outgoing: [] });
        setRel(await relationWith(user.id, p.id));
        setBlk(await blockState(user.id, p.id).catch(() => null));
      }
      setState('ready');
    } catch (e) { setError(e); setState('error'); }
  }, [user.id, username, isMe]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (!phone && (tab === 'about' || tab === 'friends')) setTab('posts'); }, [phone, tab]); // those two tabs exist on phones only

  if (state === 'loading') return <AppLayout base="profile" showBack={!isMe}><main className="profile-page"><Loading label="Loading profile…" /></main></AppLayout>;
  if (state === 'error') return <AppLayout base="profile" showBack={!isMe}><main className="profile-page"><ErrorBox error={error} onRetry={load} /></main></AppLayout>;
  if (state === 'missing') {
    return (
      <AppLayout base="profile" showBack>
        <main className="profile-page"><EmptyState title="Profile not found">There is no LINKA member with the username “{username}”.</EmptyState></main>
      </AppLayout>
    );
  }

  const mine = profile.id === user.id;
  const joined = new Date(profile.created_at).getFullYear();

  // --- photos -----------------------------------------------------------------------------------
  const reloadPhotos = async (p = profile) => {
    try { setPhotoData(await fetchProfilePhotos(p)); } catch { /* keep what is on screen */ }
  };
  const photosOf = (scope) => (scope === 'all' ? photoData.items : photoData.items.filter((x) => x.kind === scope));

  /** Upload a new profile picture / cover. The previous one stays in your Photos. */
  const changePhoto = async (kind, file) => {
    if (!file) return false;
    setBusy(true);
    let ok = false;
    try {
      const p = await changeProfilePhoto(profile, kind, file);
      setProfile(p); setMe(p);
      toast(kind === 'cover' ? 'Cover updated' : 'Profile photo updated');
      ok = true;
      await reloadPhotos(p);
    } catch (e) { if (!ok) toast(friendlyError(e), 'error'); }
    setBusy(false);
    return ok;
  };
  const changeCover = (file) => changePhoto('cover', file);
  // a new profile picture is adjusted first (move it, zoom it) and only then saved
  const pickAvatar = (file) => {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) { toast('Please choose a JPG, PNG, WebP or GIF image.', 'error'); return; }
    setAdjust(file);
  };
  const saveAvatar = async (file) => {
    if (await changePhoto('avatar', file)) setAdjust(null);
    else throw new Error('The picture could not be saved. Try again.');
  };

  /** Open the viewer on the current profile picture / cover. */
  const openCurrent = (kind) => {
    const list = photosOf(kind);
    const at = list.findIndex((x) => x.current);
    if (at >= 0) setViewer({ scope: kind, start: at });
  };
  const makeCurrent = async (it) => {
    setBusy(true);
    try {
      const p = await setCurrentPhoto(profile, it.kind, it.url);
      setProfile(p); setMe(p);
      toast(it.kind === 'cover' ? 'Cover photo updated' : 'Profile picture updated');
      await reloadPhotos(p);
    } catch (e) { toast(friendlyError(e), 'error'); }
    setBusy(false);
  };
  const removePhoto = async (it) => {
    const what = it.kind === 'cover' ? 'cover photo' : 'profile picture';
    if (!(await confirm({ title: 'Delete this photo?', message: `This ${what} will be deleted for good. It will not change your current profile.`, confirmLabel: 'Delete', danger: true }))) return;
    setBusy(true);
    try {
      await deleteProfilePhoto(it);
      toast('Photo deleted');
      await reloadPhotos(profile);
    } catch (e) { toast(friendlyError(e), 'error'); }
    setBusy(false);
  };

  const connect = async () => {
    try { await sendRequest(user.id, profile.id); setRel(await relationWith(user.id, profile.id)); toast('Connection request sent'); } catch (e) { toast(friendlyError(e), 'error'); }
  };
  const accept = async () => {
    try { await acceptRequest(rel.id); setRel({ state: 'connected', id: rel.id }); refreshCounts(); toast(`You and ${profile.full_name} are now connected`); } catch (e) { toast(friendlyError(e), 'error'); }
  };
  const cancel = async () => {
    try { await removeConnection(rel.id); setRel({ state: 'none' }); refreshCounts(); toast(rel.state === 'connected' ? `Disconnected from ${profile.full_name}` : 'Request cancelled'); } catch (e) { toast(friendlyError(e), 'error'); }
  };
  // My Day on the profile picture: the ring is blue while there is something new to watch, grey once everything was seen
  const reloadStory = async () => {
    const sg = (await fetchStoryGroups(user.id, profile.id).catch(() => []))[0] || null;
    setStoryGroup(sg);
    if (mine && sg) { await marking.current; setNewViews(await myDayHasNewViews(user.id, sg.stories.map((s) => s.id), newestStoryAt(sg.stories)).catch(() => false)); } else setNewViews(false);
  };
  reloadRef.current = mine ? reloadStory : null;
  // I opened my own My Day (so I can see who viewed it): everything viewed so far counts as seen, on all my devices
  const ownDayShown = () => { setNewViews(false); marking.current = markMyDaySeen(user.id, (storyGroup?.stories || []).map((s) => s.id), newestStoryAt(storyGroup?.stories)).catch(() => {}); };
  // partner invitations: answer one I received (Confirm / Not now) or take back the one I sent
  const refreshRelationship = async () => {
    const p = await getProfile(user.id);
    setProfile(p); setMe(p);
    setPartner(await getPartner(p.relationship_partner).catch(() => null));
    setInvites(await myInvitations(user.id).catch(() => ({ incoming: [], outgoing: [] })));
    refreshCounts();
  };
  const answerInvite = async (inv, accept) => {
    setInviteBusy(true);
    try {
      await respondInvitation(inv.requester_id, accept);
      await refreshRelationship();
      toast(accept ? `You and ${inv.other.full_name} are now listed together` : 'Invitation declined');
    } catch (e) { toast(friendlyError(e), 'error'); refreshRelationship().catch(() => {}); }
    setInviteBusy(false);
  };
  const withdrawInvite = async () => {
    setInviteBusy(true);
    try { await cancelInvitation(); await refreshRelationship(); toast('Invitation cancelled'); } catch (e) { toast(friendlyError(e), 'error'); }
    setInviteBusy(false);
  };
  const message = async () => {
    try { await openConversation(user.id, profile.id); navigate(`/messages?with=${profile.id}`); } catch (e) { toast(friendlyError(e), 'error'); }
  };
  const block = async () => {
    setMenu(false);
    if (!(await confirm({ title: `Block ${profile.full_name}?`, message: 'They will not be able to see your posts or message you, and any connection between you will be removed.', confirmLabel: 'Block', danger: true }))) return;
    try { await blockUser(user.id, profile.id); toast('User blocked'); navigate('/'); } catch (e) { toast(friendlyError(e), 'error'); }
  };
  const unblock = async () => {
    setMenu(false);
    try { await unblockUser(user.id, profile.id); toast(`${profile.full_name} was unblocked`); load(); } catch (e) { toast(friendlyError(e), 'error'); }
  };

  const TAB_LABEL = { friends: 'Connections' }; // the tab key stays `friends`; people here are your connections
  const tabs = phone
    ? (mine ? ['posts', 'about', 'friends', 'photos', 'likes', 'saved'] : ['posts', 'about', 'friends', 'photos'])
    : (mine ? ['posts', 'photos', 'likes', 'saved'] : ['posts', 'photos']);
  const aboutItems = [
    profile.occupation && { icon: 'M5 4h14v16H5zM9 8h6M9 12h6M9 16h4', text: profile.occupation },
    profile.website && { icon: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18', text: profile.website, href: /^https?:/.test(profile.website) ? profile.website : `https://${profile.website}` },
    profile.location && { icon: 'M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z', text: profile.location },
    relationshipLabel(profile.relationship_status) && { icon: 'M12 20.5s-7.5-4.6-9.2-9.4C1.6 7.6 3.6 4.5 6.9 4.5c1.9 0 3.5 1 5.1 3 1.6-2 3.2-3 5.1-3 3.3 0 5.3 3.1 4.1 6.6-1.7 4.8-9.2 9.4-9.2 9.4z', text: relationshipLabel(profile.relationship_status),
      // "In a relationship with <name>": the name opens their profile (only shown once they confirmed)
      node: partner ? <span>{relationshipLabel(profile.relationship_status)} with <Link to={`/u/${partner.username}`} className="lk-tag">{partner.full_name}</Link></span> : null },
  ].filter(Boolean);

  const firstName = profile.full_name.split(' ')[0];
  const aboutCard = (title, items) => (
    <div className="profile-card">
      <div className="card-title-row">
        <h2>{title}</h2>
        {mine && <button type="button" className="small-edit" onClick={() => setEditing(true)}>Edit</button>}
      </div>
      <div className="about-list">
        {items.map((it) => (
          <div className="about-item" key={it.text}>
            <div className="about-icon">{ico(it.icon)}</div>
            {it.node ? it.node : it.href ? <a href={it.href} target="_blank" rel="noopener noreferrer nofollow" className="lk-link-reset">{it.text}</a> : <span>{it.text}</span>}
          </div>
        ))}
        {!items.length && <p className="lk-muted" style={{ margin: 0, fontSize: 14 }}>{mine ? 'Add your occupation, relationship status, website and location to tell people about yourself.' : 'No details added yet.'}</p>}
      </div>
    </div>
  );
  // my own profile: invitations to be listed as someone's partner, and the one I sent that has not been answered yet
  const inviteCard = mine && (invites.incoming.length > 0 || invites.outgoing.length > 0) ? (
    <div className="profile-card rel-invites">
      <div className="card-title-row"><h2>Relationship</h2></div>
      {invites.incoming.map((inv) => (
        <div className="rel-invite" key={inv.id}>
          <Link className="rel-invite-av lk-link-reset" to={`/u/${inv.other.username}`}><AvatarImg profile={inv.other} /></Link>
          <div className="rel-invite-text">
            <p><strong>{inv.other.full_name}</strong> wants to list you as their partner</p>
            <small>{relationshipLabel(inv.kind)}</small>
            <div className="rel-invite-actions">
              <button type="button" className="primary-btn" disabled={inviteBusy} onClick={() => answerInvite(inv, true)}>Confirm</button>
              <button type="button" className="rel-soft-btn" disabled={inviteBusy} onClick={() => answerInvite(inv, false)}>Not now</button>
            </div>
          </div>
        </div>
      ))}
      {invites.outgoing.map((inv) => (
        <div className="rel-invite" key={inv.id}>
          <Link className="rel-invite-av lk-link-reset" to={`/u/${inv.other.username}`}><AvatarImg profile={inv.other} /></Link>
          <div className="rel-invite-text">
            <p>Waiting for <strong>{inv.other.full_name}</strong> to confirm</p>
            <small>{relationshipLabel(inv.kind)}</small>
            <div className="rel-invite-actions">
              <button type="button" className="rel-soft-btn" disabled={inviteBusy} onClick={withdrawInvite}>Cancel invitation</button>
            </div>
          </div>
        </div>
      ))}
    </div>
  ) : null;
  const friendLink = (f) => (
    <Link className="friend lk-link-reset" key={f.id} to={`/u/${f.username}`}>
      <div className="friend-avatar"><AvatarImg profile={f} /></div>
      <strong>{f.full_name.split(' ')[0]}</strong>
    </Link>
  );
  const friendsCard = (onSeeAll) => (
    <div className="profile-card">
      <div className="card-title-row">
        <div><h2>Connections</h2><span>{plural(counts.connections, 'connection')}</span></div>
        {mine && friends.length > 0 && <button type="button" className="see-all" onClick={onSeeAll}>See all</button>}
      </div>
      {mine && friends.length > 0 && <div className="friends-grid">{friends.slice(0, 6).map(friendLink)}</div>}
      {mine && !friends.length && <p className="lk-muted" style={{ margin: 0, fontSize: 14 }}>You have no connections yet. <Link to="/connections" className="lk-tag">Find people</Link></p>}
    </div>
  );
  const photosCard = (
    <div className="profile-card">
      <div className="card-title-row">
        <h2>Photos</h2>
        {photoData.items.length > 0 && <button type="button" className="see-all" onClick={() => setTab('photos')}>See all</button>}
      </div>
      {photoData.items.length > 0 ? (
        <div className="photo-grid">
          {photoData.items.slice(0, 6).map((it, i) => (
            <button type="button" className="photo" key={it.id} aria-label={`Open photo ${i + 1}`} onClick={() => setViewer({ scope: 'all', start: i })}>
              <img src={it.url} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      ) : <p className="lk-muted" style={{ margin: 0, fontSize: 14 }}>No photos yet.</p>}
    </div>
  );
  // phone "About" tab: the details plus when they joined
  const aboutTabItems = [...aboutItems, { icon: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', text: `Joined ${joined}` }];
  // phone "Connections" tab: everyone you are connected with (other people's lists are private)
  const friendsTab = (
    <div className="profile-card">
      <div className="card-title-row"><div><h2>Connections</h2><span>{plural(counts.connections, 'connection')}</span></div></div>
      {mine && friends.length > 0 && <div className="friends-grid">{friends.map(friendLink)}</div>}
      {mine && !friends.length && <p className="lk-muted" style={{ margin: 0, fontSize: 14 }}>You have no connections yet. <Link to="/connections" className="lk-tag">Find people</Link></p>}
      {!mine && <p className="lk-muted" style={{ margin: 0, fontSize: 14 }}>{firstName}'s full list of connections is private.</p>}
    </div>
  );

  return (
    <AppLayout base="profile" showBack={!mine}>
      <main className="profile-page">
        <section className="profile-hero">
          <div className="cover-photo" style={profile.cover_url ? { backgroundImage: `url("${profile.cover_url}")` } : undefined}>
            <div className="cover-pattern" />
            {profile.cover_url && (
              <button type="button" className="cover-open" aria-label="View cover photo" onClick={() => openCurrent('cover')} />
            )}
            {mine && (
              <>
                <button type="button" className="edit-cover" id="editCoverBtn" disabled={busy} onClick={() => coverRef.current?.click()}>
                  <IconCamera /> Edit cover
                </button>
                <input ref={coverRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { changeCover(e.target.files[0]); e.target.value = ''; }} />
              </>
            )}
          </div>

          <div className="profile-main">
            <div className={`profile-avatar-wrapper${mine && sending ? ' sending' : ''}${storyGroup ? ` has-story ${mine ? `own${newViews ? ' has-views' : ''}` : storyGroup.allSeen ? 'seen' : 'unseen'}` : ''}`}>
              {(() => {
                // with a My Day the picture opens it (like Facebook); otherwise it opens the picture
                const open = storyGroup ? () => setStoryOpen(true) : profile.avatar_url ? () => openCurrent('avatar') : null;
                const label = storyGroup ? `View ${firstName}'s My Day` : 'View profile picture';
                return open ? (
                  <div
                    className="profile-avatar viewable" id="heroAvatar" role="button" tabIndex={0} aria-label={label}
                    onClick={open}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } }}
                  ><AvatarImg profile={profile} /></div>
                ) : (
                  <div className="profile-avatar" id="heroAvatar"><AvatarImg profile={profile} /></div>
                );
              })()}
              {/* like Facebook: a green dot at the bottom of the picture while they are here, a green "40m" badge for the first hour after */}
              {!mine && act.active && <i className="lk-active-dot big" role="img" aria-label="Active now" title="Active now" />}
              {!mine && act.visible && !act.active && activeMins(act.at) > 0 && (
                <i className="lk-active-pill" role="img" aria-label={`Active ${activeMins(act.at)} minutes ago`} title={activeAgo(act.at)}>{activeMins(act.at)}m</i>
              )}
              {mine && (
                <>
                  <button type="button" className="avatar-edit" id="avatarEditBtn" aria-label="Change profile photo" disabled={busy} onClick={() => avatarRef.current?.click()}><IconCamera /></button>
                  <input ref={avatarRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden onChange={(e) => { pickAvatar(e.target.files[0]); e.target.value = ''; }} />
                </>
              )}
            </div>

            <div className="profile-details">
              <div className="profile-name-row">
                <div>
                  <h1>
                    {profile.full_name}
                    {/* always in the same order as the admin panel (Verified, Founder, Co-Founder, Alpha Tester), not the order they were given */}
                    {Object.keys(BADGES).some((b) => (profile.badges || []).includes(b)) && (
                      <span className="profile-badges">
                        {Object.keys(BADGES).filter((b) => (profile.badges || []).includes(b)).map((b) => (
                          <span className="verified" data-tooltip={BADGES[b].label} key={b}><img src={BADGES[b].img} alt={`${BADGES[b].label} badge`} /></span>
                        ))}
                      </span>
                    )}
                  </h1>
                  <p className="username">@{profile.username}</p>
                </div>
              </div>
              {profile.bio && <p className="bio" dir="auto">{profile.bio}</p>}
              <div className="profile-meta">
                {profile.location && <span>{ico('M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z')}{profile.location}</span>}
                <span>{ico('M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z')}Joined {joined}</span>
                <span>{ico('M5 4h14v16H5zM9 8h6M9 12h6M9 16h4')}{plural(counts.posts, 'post')}</span>
              </div>
            </div>

            <div className="profile-actions">
              {mine ? (
                <button type="button" className="primary-btn" id="editProfileBtn" onClick={() => setEditing(true)}><IconPencil /> Edit profile</button>
              ) : (
                <>
                  {blk === 'by_me' && <button type="button" className="primary-btn" onClick={unblock}>Unblock</button>}
                  {blk === 'by_them' && <span className="profile-blocked-note">You can't connect with or message this person.</span>}
                  {!blk && rel.state === 'none' && <button type="button" className="primary-btn" onClick={connect}>Connect</button>}
                  {!blk && rel.state === 'pending_out' && <button type="button" className="primary-btn" onClick={cancel}>Request sent · Cancel</button>}
                  {!blk && rel.state === 'pending_in' && <button type="button" className="primary-btn" onClick={accept}>Accept request</button>}
                  {!blk && rel.state === 'connected' && <button type="button" className="primary-btn" onClick={message}>Message</button>}
                </>
              )}
              <button type="button" className="more-btn" id="moreBtn" aria-label="More options" onClick={() => setMenu(true)}>•••</button>
            </div>
          </div>

          {storyOpen && storyGroup && (
            <StoryViewer groups={[storyGroup]} start={0} onClose={() => { setStoryOpen(false); reloadStory(); }} onChanged={reloadStory} onOwnShown={mine ? ownDayShown : undefined} ownLit={mine && newViews} />
          )}

          <nav className="profile-tabs">
            {tabs.map((t) => (
              <button key={t} type="button" className={`profile-tab${tab === t ? ' active' : ''}`} data-tab={t} onClick={() => setTab(t)}>{TAB_LABEL[t] || t[0].toUpperCase() + t.slice(1)}</button>
            ))}
          </nav>
        </section>

        <section className="profile-content">
          {!phone && (
            <aside className="profile-sidebar">
              {inviteCard}
              {aboutCard('About me', aboutItems)}
              {friendsCard(() => setFriendsModal(true))}
              {photosCard}
            </aside>
          )}

          <div className="profile-feed">
            {/* on a phone About and Connections are tabs, so the Posts tab shows only the posts */}
            {phone && inviteCard}
            {phone && tab === 'about' && aboutCard('About', aboutTabItems)}
            {phone && tab === 'friends' && friendsTab}
            {mine && !['photos', 'about', 'friends'].includes(tab) && (
              <div className="create-post">
                <div className="create-top">
                  <Avatar profile={profile} />
                  <button type="button" className="post-input" id="createPostBtn" onClick={() => setComposer({})}>What's on your mind, {profile.full_name.split(' ')[0]}?</button>
                </div>
                <div className="create-actions">
                  <button type="button" onClick={() => setComposer({ autoPhoto: true })}><span className="action-icon photo-icon">▣</span>Photo</button>
                  <button type="button" onClick={() => setComposer({ panel: 'feeling' })}><span className="action-icon feeling-icon">☺</span>Feeling</button>
                  <button type="button" onClick={() => setComposer({ panel: 'place' })}><span className="action-icon video-icon">⌖</span>Location</button>
                </div>
              </div>
            )}

            {tab === 'posts' && (
              <Feed
                key={profile.id}
                options={{ authorId: profile.id }}
                variant="profile"
                prepend={newPost}
                empty={<div className="post-card"><EmptyState title="No posts yet">{mine ? 'Share your first post with the world.' : `${profile.full_name.split(' ')[0]} has not posted anything you can see yet.`}</EmptyState></div>}
              />
            )}
            {tab === 'photos' && (
              <ProfilePhotos
                items={photoData.items}
                historyOk={photoData.historyOk}
                mine={mine}
                firstName={profile.full_name.split(' ')[0]}
                onOpen={(scope, start) => setViewer({ scope, start })}
              />
            )}
            {tab === 'likes' && mine && <StaticList load={() => fetchLikedPosts(user.id)} empty="Posts you like will appear here." />}
            {tab === 'saved' && mine && <StaticList load={() => fetchSavedPosts(user.id)} empty="Posts you save will appear here." />}
          </div>
        </section>
      </main>

      {editing && <EditProfileModal onClose={() => setEditing(false)} onSaved={(p) => { const newPicture = p.avatar_url !== profile.avatar_url; setProfile(p); if (newPicture) reloadPhotos(p); }} />}
      {composer && <PostComposer autoPhoto={composer.autoPhoto} initialPanel={composer.panel} onClose={() => setComposer(null)} onPosted={(p) => { setNewPost(p); setCounts((c) => ({ ...c, posts: c.posts + 1 })); if (p?.images?.length) reloadPhotos(); }} />}
      {adjust && <PhotoAdjust file={adjust} busy={busy} onCancel={() => setAdjust(null)} onSave={saveAvatar} />}
      {viewer && (
        <PhotoViewer
          items={photosOf(viewer.scope)}
          start={viewer.start}
          owner={profile}
          isMe={mine}
          busy={busy}
          onClose={() => setViewer(null)}
          onMakeCurrent={makeCurrent}
          onDelete={removePhoto}
          onOpenPost={(it) => navigate(`/post/${it.postId}`)}
        />
      )}
      {friendsModal && <PeopleModal title="Connections" people={friends} onClose={() => setFriendsModal(false)} />}
      {menu && (
        <UiModal title="More" onClose={() => setMenu(false)} width={420}>
          <div className="ui-menu">
            {mine ? (
              <>
                <button type="button" onClick={() => { setMenu(false); setEditing(true); }}>✎ Edit profile</button>
                <button type="button" onClick={() => navigate('/settings')}>⚙ Settings</button>
              </>
            ) : (
              <>
                {rel.state === 'connected' && <button type="button" onClick={() => { setMenu(false); cancel(); }}>Disconnect</button>}
                <button type="button" className={blk === 'by_me' ? '' : 'danger'} onClick={blk === 'by_me' ? unblock : block}><IconBlock style={{ width: 16, height: 16, verticalAlign: -3, stroke: 'currentColor', fill: 'none' }} /> {blk === 'by_me' ? 'Unblock user' : 'Block user'}</button>
              </>
            )}
            <button type="button" onClick={async () => { setMenu(false); try { await navigator.clipboard.writeText(`${window.location.origin}/u/${profile.username}`); toast('Profile link copied'); } catch { toast('Could not copy the link', 'error'); } }}>🔗 Copy profile link</button>
          </div>
        </UiModal>
      )}
    </AppLayout>
  );
}

/** A non-paginated list of posts (Likes / Saved tabs). */
function StaticList({ load, empty }) {
  const [posts, setPosts] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => { load().then(setPosts).catch(setError); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (error) return <ErrorBox error={error} />;
  if (!posts) return <Loading />;
  if (!posts.length) return <div className="post-card"><EmptyState title="Nothing here yet">{empty}</EmptyState></div>;
  return posts.map((p) => <PostCard key={p.id} post={p} variant="profile" onDeleted={(id) => setPosts((l) => l.filter((x) => x.id !== id))} />);
}

/* ==========================================================================
   Messages (/messages)
   ========================================================================== */

const EMOJIS = ['😀', '😂', '😍', '🥰', '😎', '🤔', '😢', '😡', '👍', '🙏', '🎉', '🔥', '💙', '👋', '✨', '😊'];
/** The two ways to remove a message, as the confirmation dialog words them. */
const CONFIRM = {
  hide: { title: 'Delete for you?', text: (n) => `This removes the message from your side of the chat only. ${n} can still see it.`, button: 'Delete for me' },
  delete: { title: 'Delete for everyone?', text: (n) => `This removes the message for everyone in this chat. ${n} will see that you unsent it.`, button: 'Delete for everyone' },
  chat: { title: 'Delete chat?', text: (n) => `This deletes your whole chat with ${n} from your side only. ${n} keeps their copy, and you can't get yours back.`, button: 'Delete chat' },
};

/** A message the database refused on purpose (one of you blocked the other) says so, instead of a vague "not allowed". */
const sendError = (e) => (/row-level security/i.test(e?.message || '') ? "You can't message this person." : friendlyError(e));

/** What a reply keeps of the message it answers. */
const quoteOf = (m) => ({ id: m.id, sender_id: m.sender_id, body: m.body, image_url: m.image_url, unsent: Boolean(m.unsent_at) });

/** Grey shimmering bubbles that stand in for a chat while its messages load. */
const SKELETON_ROWS = [['l', 170], ['l', 110], ['r', 210], ['l', 140], ['r', 90], ['r', 160]];
function BubbleSkeleton() {
  return (
    <div className="chat-sk-rows" role="status" aria-label="Loading messages">
      {SKELETON_ROWS.map(([side, w], i) => (
        <div key={i} className={`chat-sk-row ${side}`}>
          {side === 'l' && <i className="chat-sk-av sm" />}
          <i className="chat-sk-bub" style={{ width: w }} />
        </div>
      ))}
    </div>
  );
}

const GROUP_MS = 5 * 60000; // messages from the same person this close together sit tight in one group
const TIME_MS = 30 * 60000; // after a pause this long a time is shown between the messages (like Facebook); never one per message

/** Group consecutive messages (same sender, < 5 min apart), add a day divider for each new day, and a time after a 30 minute pause. */
function buildItems(messages, meId) {
  const items = [];
  let lastDay = null;
  let group = null;
  let prev = null;
  for (const m of messages) {
    const at = new Date(m.created_at);
    const day = at.toDateString();
    if (day !== lastDay) { items.push({ type: 'divider', ts: m.created_at }); lastDay = day; group = null; }
    else if (prev && at - new Date(prev.created_at) >= TIME_MS) { items.push({ type: 'time', ts: m.created_at }); group = null; }
    const mine = m.sender_id === meId;
    if (!group || group.mine !== mine || at - new Date(group.lastTs) > GROUP_MS) {
      group = { type: 'group', mine, messages: [], lastTs: m.created_at };
      items.push(group);
    }
    group.messages.push(m);
    group.lastTs = m.created_at;
    prev = m;
  }
  return items;
}

export function MessagesPage() {
  const { user, profile } = useAuth();
  const { toast, confirm: confirmDialog } = useToast();
  const { refresh: refreshCounts } = useCounts();
  const online = useOnline();
  const leftAt = useLeftAt();
  const { startCall, inCall } = useCall();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [convs, setConvs] = useState(null);
  const [activeId, setActiveId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [hitIds, setHitIds] = useState(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [emoji, setEmoji] = useState(false);
  const [confirm, setConfirm] = useState(null); // { kind: 'hide' | 'delete', msg } or { kind: 'chat', conv }
  const [convMenu, setConvMenu] = useState(null); // { id, el }: the "..." menu of a conversation in the list (a computer)
  const [convSheet, setConvSheet] = useState(null); // id of the conversation whose sheet is open (a phone: hold a conversation)
  const [sheet, setSheet] = useState(null); // id of the message whose action sheet is open (a phone: hold a message)
  const [menu, setMenu] = useState(null); // { id, el }: the "..." menu of a message (a computer)
  const [replyTo, setReplyTo] = useState(null); // the message my next message answers
  const [forwarding, setForwarding] = useState(null); // the message being forwarded
  const [flash, setFlash] = useState(null); // a message just jumped to from its quote
  const [showNew, setShowNew] = useState(false);
  const [lightbox, setLightbox] = useState(null);
  const [infoModal, setInfoModal] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [loadingMsgs, setLoadingMsgs] = useState(false); // the open chat's messages are on their way
  const [theirTyping, setTheirTyping] = useState(false);
  useReactionStyles();
  useStyles([actionsCss]);
  // A phone (or any screen you cannot hover): hold a message to get its actions. A computer: hover it.
  const touchUi = useMediaQuery('(max-width: 600px), (hover: none)');
  const [reacts, setReacts] = useState({}); // message id -> reactions summary
  const [picker, setPicker] = useState(null); // { id, el, mine }: the seven reactions are open on this message
  const [whoFor, setWhoFor] = useState(null); // message whose "who reacted" list is open
  const [rxLive, setRxLive] = useState(false);
  const [rxTick, setRxTick] = useState(0);
  const scroller = useRef(null);
  const fileRef = useRef(null);
  const inputRef = useRef(null);
  const activeRef = useRef(null);
  activeRef.current = activeId;

  const active = convs?.find((c) => c.id === activeId) || null;
  const otherId = active?.other.id;

  // "typing…": tell the other person when I type, and show a bubble when they do
  const typingChan = useRef(null);
  const hideTheirs = useRef(0);
  const mine = useRef({ on: false, last: 0, timer: 0 });
  const stopTyping = useCallback(() => {
    const me = mine.current;
    clearTimeout(me.timer);
    if (me.on) { typingChan.current?.send(false); me.on = false; }
  }, []);
  useEffect(() => {
    setTheirTyping(false);
    if (!activeId || !otherId) return undefined;
    const chan = joinTyping(activeId, user.id, otherId, (on) => {
      clearTimeout(hideTheirs.current);
      setTheirTyping(on);
      // if their "stopped typing" signal is lost, don't leave the bubble up forever
      if (on) hideTheirs.current = setTimeout(() => setTheirTyping(false), 5000);
    });
    typingChan.current = chan;
    return () => {
      clearTimeout(hideTheirs.current);
      stopTyping();
      chan.leave();
      typingChan.current = null;
    };
  }, [activeId, otherId, user.id, stopTyping]);
  const onType = (value) => {
    setText(value);
    const me = mine.current;
    clearTimeout(me.timer);
    if (!value.trim()) { stopTyping(); return; }
    const now = Date.now();
    if (!me.on || now - me.last > 2500) { typingChan.current?.send(true); me.on = true; me.last = now; }
    me.timer = setTimeout(stopTyping, 3500);
  };

  // Blocked, one way or the other: 'by_me' (I blocked them) or 'by_them' (they blocked me). The chat says so and turns off
  // writing and calling. The other person's block shows up within seconds (they can't be told live: nobody may read who blocked them).
  const [blockedState, setBlockedState] = useState(null); // { id: the other person, s: 'by_me' | 'by_them' | null }
  const lookBlock = useCallback(() => {
    if (!otherId) return Promise.resolve();
    return blockState(user.id, otherId).then((s) => setBlockedState({ id: otherId, s })).catch(() => {});
  }, [otherId, user.id]);
  useEffect(() => {
    if (!otherId) return undefined;
    lookBlock();
    const every = setInterval(lookBlock, 15000);
    const back = () => { if (document.visibilityState === 'visible') lookBlock(); };
    document.addEventListener('visibilitychange', back);
    window.addEventListener('focus', lookBlock);
    return () => { clearInterval(every); document.removeEventListener('visibilitychange', back); window.removeEventListener('focus', lookBlock); };
  }, [otherId, lookBlock]);
  const blocked = blockedState && blockedState.id === otherId ? blockedState.s : null;

  // The newest answer wins. Loads can overlap (a message, then its "seen" mark, then a reaction ...), and a slow older
  // answer must never overwrite a newer one: that is how an old copy of the chat used to come back until you refreshed.
  const convTurn = useRef(0);
  const msgTurn = useRef(0);

  const loadConvs = useCallback(async () => {
    const turn = ++convTurn.current;
    try {
      const rows = await fetchConversations(user.id);
      if (turn === convTurn.current) { setConvs(rows); setLoadError(null); }
    } catch (e) {
      if (turn === convTurn.current) { setLoadError(e); setConvs((c) => c || []); }
    }
  }, [user.id]);

  const loadMessages = useCallback(async (id, markSeen = true) => {
    const turn = ++msgTurn.current;
    try {
      const rows = await fetchMessages(id, user.id);
      if (activeRef.current !== id) return; // another chat is open now
      if (turn === msgTurn.current) setMessages(rows);
      if (markSeen && rows.some((m) => !m.read_at && m.sender_id !== user.id)) {
        await markMessagesRead(id, user.id);
        loadConvs(); refreshCounts();
      }
    } catch (e) { if (turn === msgTurn.current) toast(friendlyError(e), 'error'); }
    finally { if (activeRef.current === id && turn === msgTurn.current) setLoadingMsgs(false); }
  }, [user.id, loadConvs, refreshCounts, toast]);

  useEffect(() => { loadConvs(); }, [loadConvs]);

  // Look again, quietly (no loading screen): the list and the open chat. A burst of changes becomes one reload.
  const reloadSoon = useRef(0);
  const refreshAll = useCallback(() => {
    if (reloadSoon.current) return;
    reloadSoon.current = setTimeout(() => {
      reloadSoon.current = 0;
      loadConvs();
      if (activeRef.current) loadMessages(activeRef.current);
    }, 120);
  }, [loadConvs, loadMessages]);
  useEffect(() => () => { clearTimeout(reloadSoon.current); reloadSoon.current = 0; }, []);

  // live updates (and a catch-up when the live connection comes back after a drop)
  useEffect(() => subscribeMessages(user.id, refreshAll, refreshAll), [user.id, refreshAll]);

  // Back on this page after being away (a phone woken up, another tab, the connection returning): what happened in the
  // meantime never arrived live, so fetch it now instead of showing the old copy until a manual refresh.
  useEffect(() => {
    let last = 0;
    const back = () => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - last < 1500) return; // visibilitychange + focus arrive together
      last = now;
      refreshAll();
      setRxTick((t) => t + 1);
    };
    document.addEventListener('visibilitychange', back);
    window.addEventListener('focus', back);
    window.addEventListener('online', back);
    window.addEventListener('pageshow', back);
    return () => {
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('focus', back);
      window.removeEventListener('online', back);
      window.removeEventListener('pageshow', back);
    };
  }, [refreshAll]);

  // reactions on the messages of the open chat (reloaded when the set of messages or someone's reaction changes)
  const idKey = messages.map((m) => m.id).join(',');
  useEffect(() => {
    if (!activeId || !idKey) { setReacts({}); return undefined; }
    let off = false;
    fetchReactions('message', idKey.split(','), user.id).then((r) => {
      if (off) return;
      setReacts(r);
      setRxLive(reactionsAvailable('message'));
    });
    return () => { off = true; };
  }, [idKey, activeId, rxTick, user.id]);
  useEffect(() => {
    if (!rxLive) return undefined;
    return subscribeReactions('message', user.id, () => setRxTick((t) => t + 1));
  }, [rxLive, user.id]);

  const canReact = reactionsAvailable('message');
  const closePicker = useCallback(() => setPicker(null), []);
  const openPicker = (el) => {
    const id = el?.dataset?.id;
    const m = messages.find((x) => x.id === id);
    if (m) setPicker({ id, el, mine: m.sender_id === user.id });
  };
  const closeSheet = useCallback(() => setSheet(null), []);
  const closeMenu = useCallback(() => setMenu(null), []);
  const openSheet = (el) => { // hold a bubble: reactions + actions
    const id = el?.dataset?.id;
    if (!messages.some((x) => x.id === id)) return;
    navigator.vibrate?.(10);
    setPicker(null); setMenu(null); setSheet(id);
  };
  const press = useLongPress(openSheet, 450, touchUi);
  const sheetMsg = sheet ? messages.find((m) => m.id === sheet) : null;
  const menuMsg = menu ? messages.find((m) => m.id === menu.id) : null;
  // the same two ways for a whole conversation in the list: "..." on a computer, hold on a phone
  const closeConvMenu = useCallback(() => setConvMenu(null), []);
  const closeConvSheet = useCallback(() => setConvSheet(null), []);
  const holdConv = (el) => {
    const id = el?.dataset?.id;
    if (!convs?.some((c) => c.id === id)) return;
    navigator.vibrate?.(10);
    setConvMenu(null); setConvSheet(id);
  };
  const convPress = useLongPress(holdConv, 450, touchUi);
  const sheetConv = convSheet ? convs?.find((c) => c.id === convSheet) : null;
  const menuConv = convMenu ? convs?.find((c) => c.id === convMenu.id) : null;
  const askDeleteChat = (c) => { setConvMenu(null); setConvSheet(null); setConfirm({ kind: 'chat', conv: c }); };
  const itemsFor = (m) => messageItems({ mine: m.sender_id === user.id, unsent: Boolean(m.unsent_at), copyable: Boolean(m.body), call: Boolean(parseCallLine(m.body)) });
  const reactTo = async (id, next) => {
    const before = reacts[id];
    setReacts((m) => ({ ...m, [id]: withMine(m[id], next) }));
    try { await setReaction('message', id, user.id, next); }
    catch (e) { setReacts((m) => ({ ...m, [id]: before })); toast(friendlyError(e), 'error'); }
  };

  // open the conversation requested via ?with=<user id>
  useEffect(() => {
    const other = params.get('with');
    if (!other || !convs) return;
    (async () => {
      try {
        const id = await openConversation(user.id, other);
        if (!convs.some((c) => c.id === id)) await loadConvs();
        open(id);
      } catch (e) { toast(friendlyError(e), 'error'); }
      setParams({}, { replace: true });
    })();
  }, [params, convs?.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const open = (id) => {
    setActiveId(id); setMessages([]); setLoadingMsgs(true); setEmoji(false); setPicker(null); setSheet(null); setMenu(null); setReplyTo(null);
    document.body.classList.add('chat-open');
    loadMessages(id);
  };
  const closeChat = () => { document.activeElement?.blur?.(); window.scrollTo(0, 0); setActiveId(null); setPicker(null); setSheet(null); setMenu(null); setReplyTo(null); document.body.classList.remove('chat-open'); };
  useEffect(() => () => document.body.classList.remove('chat-open'), []);

  // On a computer the list and a chat sit side by side, so opening Messages shows your latest conversation straight
  // away instead of an empty pane. A phone starts on the list (a chat would cover it), and a ?with= link opens its own.
  const sideBySide = useMediaQuery('(min-width: 701px)');
  const waiting = !activeId && !loadError && (convs === null || Boolean(params.get('with')) || (sideBySide && convs.some((c) => !c.deleted))); // a chat is about to show: never flash "No conversation selected"
  useEffect(() => {
    const first = convs?.find((c) => !c.deleted);
    if (sideBySide && !activeId && first && !params.get('with')) open(first.id);
  }, [sideBySide, activeId, convs, params]); // eslint-disable-line react-hooks/exhaustive-deps

  // search inside message text
  useEffect(() => {
    if (!query.trim()) { setHitIds(null); return undefined; }
    const t = setTimeout(() => searchMessages(user.id, query).then(setHitIds).catch(() => setHitIds(new Set())), 250);
    return () => clearTimeout(t);
  }, [query, user.id]);

  useEffect(() => { if (scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight; }, [messages.length, activeId]);

  // the reply bar takes room from the messages: if you were at the bottom, stay at the bottom
  useEffect(() => {
    const el = scroller.current;
    if (el && replyTo && el.scrollHeight - el.scrollTop - el.clientHeight < 260) el.scrollTop = el.scrollHeight;
  }, [replyTo?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // a reacted message leaves a little room for its pill (reactions.css): if you were at the bottom of the chat, stay there
  const reactedCount = Object.values(reacts).filter((r) => r?.total).length;
  useEffect(() => {
    const el = scroller.current;
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 40 + 12 * reactedCount) el.scrollTop = el.scrollHeight;
  }, [reactedCount]);

  const lastMessage = messages[messages.length - 1];
  useEffect(() => { if (lastMessage && lastMessage.sender_id !== user.id) setTheirTyping(false); }, [lastMessage?.id, lastMessage?.sender_id, user.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // keep the bubble in view when you're at the bottom of the chat
  useEffect(() => {
    const el = scroller.current;
    if (el && theirTyping && el.scrollHeight - el.scrollTop - el.clientHeight < 160) el.scrollTop = el.scrollHeight;
  }, [theirTyping]);

  const list = useMemo(() => (convs || []).filter((c) => {
    if (c.deleted && c.id !== activeId) return false; // a chat I deleted, with nothing new since
    if (filter === 'unread' && !c.unread) return false;
    if (filter === 'groups') return false;
    const q = query.toLowerCase().trim();
    if (!q) return true;
    return c.other.full_name.toLowerCase().includes(q) || c.other.username.includes(q) || hitIds?.has(c.id);
  }), [convs, filter, query, hitIds, activeId]);

  const send = async (file) => {
    const body = text.trim();
    if ((!body && !file) || !activeId || sending) return;
    stopTyping();
    setSending(true);
    try {
      const m = await sendMessage(user.id, activeId, { body, file, replyTo: replyTo?.id });
      setMessages((l) => [...l, replyTo ? { ...m, quote: quoteOf(replyTo) } : m]);
      setText('');
      setReplyTo(null);
      loadConvs();
    } catch (e) { toast(sendError(e), 'error'); lookBlock(); }
    setSending(false);
  };

  const pickImage = (file) => {
    if (!file) return;
    try { validateImage(file); } catch (e) { toast(e.message, 'error'); return; }
    send(file);
  };

  const copyText = async (text) => {
    try { await navigator.clipboard.writeText(text); toast('Message copied'); return; } catch { /* fall through to the old way */ }
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
    document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length); // the range is for iOS
    let done = false;
    try { done = document.execCommand('copy'); } catch { /* nothing more to try */ }
    ta.remove();
    if (done) toast('Message copied'); else toast('Could not copy the message', 'error');
  };

  const act = (key, m) => {
    setSheet(null); setMenu(null);
    if (key === 'reply') { setReplyTo(m); setTimeout(() => inputRef.current?.focus(), 30); }
    else if (key === 'forward') setForwarding(m);
    else if (key === 'copy') copyText(m.body);
    else setConfirm({ kind: key, msg: m }); // hide | delete
  };

  const jumpTo = (id) => {
    const el = scroller.current?.querySelector(`.bubble-wrap[data-id="${id}"]`);
    if (!el) { toast('That message is not on screen'); return; }
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setFlash(id);
    setTimeout(() => setFlash((f) => (f === id ? null : f)), 1600);
  };

  const runConfirm = async () => {
    const { kind, msg, conv } = confirm; setConfirm(null);
    try {
      if (kind === 'chat') {
        await deleteChat(conv.id);
        // gone from the list right now (not after the next load), and leave it if it is the one open
        setConvs((l) => (l || []).map((c) => (c.id === conv.id ? { ...c, deleted: true, last: null, unread: 0, hasMessages: false } : c)));
        if (activeRef.current === conv.id) closeChat();
        refreshCounts(); loadConvs();
        toast('Chat deleted');
        return;
      }
      if (kind === 'hide') {
        await hideMessage(user.id, activeId, msg.id);
        setMessages((l) => l.filter((x) => x.id !== msg.id));
      } else if (await deleteForEveryone(msg.id) === 'unsent') {
        setMessages((l) => l.map((x) => {
          if (x.id === msg.id) return { ...x, body: null, image_url: null, unsent_at: new Date().toISOString(), reply_to: null, quote: undefined, forwarded: false };
          return x.quote?.id === msg.id ? { ...x, quote: { ...x.quote, body: null, image_url: null, unsent: true } } : x;
        }));
      } else { // the database update is not there yet: the message was removed completely
        setMessages((l) => l.filter((x) => x.id !== msg.id).map((x) => (x.quote?.id === msg.id ? { ...x, quote: undefined, reply_to: null } : x)));
      }
      if (replyTo?.id === msg.id) setReplyTo(null);
      loadConvs();
    } catch (e) { toast(friendlyError(e), 'error'); }
  };

  const forwardTo = async (person) => {
    try {
      const id = await forwardMessage(user.id, person.id, forwarding);
      loadConvs();
      if (id === activeId) loadMessages(id, false);
    } catch (e) { toast(sendError(e), 'error'); throw e; }
  };

  const startWith = async (person) => {
    setShowNew(false);
    try {
      const id = await openConversation(user.id, person.id);
      await loadConvs();
      open(id);
    } catch (e) { toast(friendlyError(e), 'error'); }
  };

  /** Block the person of a conversation (from the "..." menu / hold sheet in the list, or the chat's info panel). */
  const askBlock = async (c) => {
    setConvMenu(null); setConvSheet(null);
    if (!c) return;
    const name = c.other.full_name;
    if (!(await confirmDialog({ title: `Block ${name}?`, message: 'They will not be able to see your posts or message you, and any connection between you will be removed.', confirmLabel: 'Block', danger: true }))) return;
    try {
      await blockUser(user.id, c.other.id);
      toast(`${name} was blocked`);
      if (activeRef.current === c.id) setBlockedState({ id: c.other.id, s: 'by_me' }); // the chat stays open and says so
      loadConvs(); refreshCounts();
    } catch (e) { toast(friendlyError(e), 'error'); }
  };

  const unblockPerson = async (c) => {
    try {
      await unblockUser(user.id, c.other.id);
      toast(`${c.other.full_name} was unblocked`);
      await lookBlock();
    } catch (e) { toast(friendlyError(e), 'error'); }
  };

  const other = active?.other;
  const firstName = other ? other.full_name.split(' ')[0] : '';
  const isOnline = other && online.has(other.id);

  // Messenger-style status under the name: "Active" while they are on LINKA, otherwise "Active 20m ago"
  const [activeAt, setActiveAt] = useState(null);
  const [, setClockTick] = useState(0);
  useEffect(() => {
    setActiveAt(null);
    if (!otherId || isOnline) return undefined;
    let alive = true;
    const load = () => lastActiveAt(otherId).then((at) => { if (alive) setActiveAt(at); }).catch(() => {});
    load(); // also right after they go offline, so it starts at "Active 1m ago"
    const tick = setInterval(() => setClockTick((n) => n + 1), 60000); // "20m ago" becomes "21m ago"
    const again = setInterval(load, 5 * 60000);
    return () => { alive = false; clearInterval(tick); clearInterval(again); };
  }, [otherId, isOnline]);
  // the newer of the database's time and the moment we saw them leave
  const seenLeaving = other ? leftAt(other.id) : null;
  const lastOn = seenLeaving && (!activeAt || seenLeaving > new Date(activeAt).getTime()) ? new Date(seenLeaving).toISOString() : activeAt;
  const status = isOnline ? 'Active' : (activeAgo(lastOn) || 'Offline');
  const items = buildItems(messages, user.id);
  const lastSeen = [...messages].reverse().find((m) => m.sender_id === user.id && m.read_at);
  const sharedImages = messages.filter((m) => m.image_url).map((m) => m.image_url);
  const sharedLinks = messages.flatMap((m) => (m.body?.match(/https?:\/\/[^\s]+/g) || []));

  const preview = (c) => {
    if (!c.last) return 'No messages yet';
    if (c.last.unsent_at) return c.last.sender_id === user.id ? 'You unsent a message' : `${c.other.full_name.split(' ')[0]} unsent a message`;
    const t = parseCallLine(c.last.body)?.preview || c.last.body || '📷 Photo';
    return (c.last.sender_id === user.id ? 'You: ' : '') + t;
  };

  return (
    <AppLayout base="messages">
      <main className={`messages-layout${activeId ? ' chat-open' : ''}`} id="messagesLayout">
        <aside className="conversation-panel">
          <div className="messages-heading">
            <div>
              <h1>Messages</h1>
            </div>
            <button type="button" className="new-message-btn" id="newMessageBtn" aria-label="New message" title="New message" onClick={() => setShowNew(true)}><IconCompose /></button>
          </div>

          <div className="message-search">
            <IconSearch />
            <input type="text" id="messageSearch" placeholder="Search messages" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search messages" />
          </div>

          <div className="message-tabs">
            {[['all', 'All'], ['unread', 'Unread'], ['groups', 'Groups']].map(([k, label]) => (
              <button key={k} type="button" className={`tab${filter === k ? ' active' : ''}`} data-filter={k} onClick={() => setFilter(k)}>{label}</button>
            ))}
          </div>

          <div className="conversation-list" id="conversationList">
            {convs === null && <div className="list-empty">Loading…</div>}
            {loadError && <div className="list-empty">Could not load conversations. {friendlyError(loadError)}</div>}
            {convs && list.map((c) => (
              <div key={c.id} className={`conv-item${touchUi ? '' : ' has-more'}${convMenu?.id === c.id ? ' menu-open' : ''}`}>
              <div className={`conversation${c.id === activeId ? ' active' : ''}`} role="button" tabIndex={0} data-id={c.id} {...convPress}
                onClick={() => open(c.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(c.id); } }}>
                <div className="conversation-avatar">
                  <Avatar profile={c.other} />
                  {online.has(c.other.id) && <span className="online" />}
                </div>
                <div className="conversation-info">
                  <div className="conversation-top">
                    <strong>{c.other.full_name}</strong>
                  </div>
                  <div className="conversation-bottom">
                    <p>{preview(c)}</p>
                  </div>
                </div>
                <div className="conversation-meta">
                  <span className="conversation-time">{c.last ? formatListTime(c.last.created_at) : ''}</span>
                  {c.unread > 0 && <span className="unread-count">{c.unread}</span>}
                </div>
              </div>
              {!touchUi && (
                <button type="button" className={`conv-more${convMenu?.id === c.id ? ' open' : ''}`} aria-label={`More options for your chat with ${c.other.full_name}`}
                  aria-haspopup="menu" aria-expanded={convMenu?.id === c.id}
                  onClick={(e) => { const el = e.currentTarget; setConvSheet(null); setConvMenu((m) => (m?.id === c.id ? null : { id: c.id, el })); }}>
                  <MaIcon name="more" size={20} />
                </button>
              )}
              </div>
            ))}
            {convs && !list.length && !loadError && (
              <div className="list-empty">
                {filter === 'groups' ? 'Group chats are not available yet.' : !convs.some((c) => !c.deleted) ? 'No conversations yet. Tap the new message icon to start one.' : 'No conversations found.'}
              </div>
            )}
          </div>
        </aside>

        <section className={`chat-panel${active ? '' : ' no-chat'}`} id="chatPanel">
          <div className="chat-header">
            <div className="chat-person">
              <button type="button" className="mobile-back" id="mobileBack" aria-label="Back to conversations" onClick={closeChat}><IconBack /></button>
              {other && (
                <>
                  <div className="chat-avatar">
                    <Avatar profile={other} />
                    {isOnline && <span className="online" />}
                  </div>
                  <div className="chat-person-info">
                    <h2>{other.full_name}</h2>
                    <span className={isOnline ? '' : 'offline'}>{status}</span>
                  </div>
                </>
              )}
            </div>
            {other && (
              <div className="chat-actions">
                <button type="button" className="chat-action" aria-label={`Voice call ${other.full_name}`} title="Start a voice call" disabled={inCall || Boolean(blocked)} onClick={() => startCall(other, activeId, 'voice')}><IconPhone /></button>
                <button type="button" className="chat-action" aria-label={`Video call ${other.full_name}`} title="Start a video call" disabled={inCall || Boolean(blocked)} onClick={() => startCall(other, activeId, 'video')}><IconVideo /></button>
              </div>
            )}
          </div>

          {waiting && (
            <div className="chat-sk" role="status" aria-label="Loading messages">
              <div className="chat-sk-head"><i className="chat-sk-av" /><div><i className="chat-sk-line" style={{ width: 130 }} /><i className="chat-sk-line sm" style={{ width: 70 }} /></div></div>
              <div className="chat-sk-body"><BubbleSkeleton /></div>
              <div className="chat-sk-foot"><i className="chat-sk-pill" /></div>
            </div>
          )}
          {!waiting && (
            <div className="chat-empty" id="chatEmpty">
              <div className="chat-empty-icon"><IconChat /></div>
              <h3>No conversation selected</h3>
              <p>Pick a conversation or start a new message.</p>
            </div>
          )}

          <div className="chat-messages" id="chatMessages" ref={scroller}>
            {active && loadingMsgs && !messages.length && <BubbleSkeleton />}
            {active && !loadingMsgs && !messages.length && (
              <div className="chat-hello">
                <Avatar profile={other} className="large-avatar" />
                <strong>{other.full_name}</strong>
                <span>@{other.username}</span>
                <p>This is the start of your conversation. Say hi 👋</p>
              </div>
            )}
            {items.map((it, idx) => {
              if (it.type === 'divider') return <div className="date-divider" key={`d${idx}`}><span>{formatDayLabel(it.ts)} · {formatClock(it.ts)}</span></div>;
              if (it.type === 'time') return <div className="time-divider" key={`t${idx}`}>{formatClock(it.ts)}</div>;
              const lastIdx = it.messages.length - 1;
              const seenIdx = it.messages.findIndex((m) => m.id === lastSeen?.id);
              const seenAvatar = <Avatar profile={other} className="seen-avatar" />;
              return (
                <div className={`message-row ${it.mine ? 'sent' : 'received'}`} key={it.messages[0].id}>
                  {!it.mine && <Avatar profile={other} className="small-avatar" />}
                  <div className="message-content">
                    {it.messages.map((m, pos) => {
                      const unsent = Boolean(m.unsent_at);
                      const call = parseCallLine(m.body);
                      return (
                      <div key={m.id}>
                        {call ? (
                          <div className={`bubble-wrap ma-call${menu?.id === m.id ? ' ma-open' : ''}`} data-id={m.id} {...press}>
                            <CallCard call={call} mine={m.sender_id === user.id} name={firstName} busy={inCall}
                              onCallBack={() => startCall(other, activeId, call.kind)} />
                            {!touchUi && (
                              <div className="ma-tools">
                                <button type="button" className={`ma-tool${menu?.id === m.id ? ' open' : ''}`} title="More" aria-label="More actions" aria-haspopup="menu" aria-expanded={menu?.id === m.id}
                                  onClick={(e) => { e.stopPropagation(); setPicker(null); setMenu(menu?.id === m.id ? null : { id: m.id, el: e.currentTarget }); }}>
                                  <MaIcon name="more" size={18} />
                                </button>
                              </div>
                            )}
                          </div>
                        ) : (
                        <>
                        {!unsent && m.quote && <Quote quote={m.quote} fromMe={m.sender_id === user.id} meId={user.id} name={firstName} onJump={jumpTo} />}
                        <div className={`bubble-wrap${menu?.id === m.id ? ' ma-open' : ''}${flash === m.id ? ' ma-flash' : ''}${!unsent && pos < lastIdx && reacts[m.id]?.total ? ' has-rx' : ''}`} data-id={m.id} {...press}>
                          {unsent ? (
                            <div className="bubble ma-unsent">{m.sender_id === user.id ? 'You unsent a message' : `${firstName} unsent a message`}</div>
                          ) : (
                            <div className={`bubble${m.image_url ? ' has-img' : ''}`}>
                              {m.forwarded && <div className="ma-fwd"><MaIcon name="forward" size={12} />Forwarded</div>}
                              {m.image_url && <img className="lk-chat-img" src={m.image_url} alt="Shared" loading="lazy" onClick={(e) => { e.stopPropagation(); setLightbox([m.image_url]); }} />}
                              {m.body && (m.image_url ? <div className="lk-cap">{m.body}</div> : m.body)}
                            </div>
                          )}
                          {!touchUi && (
                            <div className="ma-tools">
                              {canReact && !unsent && (
                                <button type="button" className={`ma-tool msg-react${picker?.id === m.id ? ' open' : ''}`} title="React" aria-label="React to message" aria-haspopup="true"
                                  onClick={(e) => { e.stopPropagation(); setMenu(null); if (picker?.id === m.id) setPicker(null); else openPicker(e.currentTarget.closest('.bubble-wrap')); }}>
                                  <IconMessengerSmile />
                                </button>
                              )}
                              {!unsent && (
                                <button type="button" className="ma-tool" title="Reply" aria-label="Reply to message" onClick={() => act('reply', m)}><MaIcon name="reply" size={18} /></button>
                              )}
                              <button type="button" className={`ma-tool${menu?.id === m.id ? ' open' : ''}`} title="More" aria-label="More actions" aria-haspopup="menu" aria-expanded={menu?.id === m.id}
                                onClick={(e) => { e.stopPropagation(); setPicker(null); setMenu(menu?.id === m.id ? null : { id: m.id, el: e.currentTarget }); }}>
                                <MaIcon name="more" size={18} />
                              </button>
                            </div>
                          )}
                          {!unsent && <ReactionBadge summary={reacts[m.id]} onClick={(e) => { e.stopPropagation(); setWhoFor(m.id); }} />}
                        </div>
                        </>
                        )}
                        {pos === seenIdx && pos !== lastIdx && <div className="seen-row" title="Seen">{seenAvatar}</div>}
                      </div>
                      );
                    })}
                    {seenIdx === lastIdx && seenIdx !== -1 && <div className="message-meta">{seenAvatar}</div>}
                  </div>
                </div>
              );
            })}
            {active && theirTyping && (
              <div className="message-row received typing-row" role="status">
                <Avatar profile={other} className="small-avatar" />
                <div className="message-content">
                  <div className="typing-bubble" aria-hidden="true"><span /><span /><span /></div>
                  <span className="typing-sr">{other.full_name} is typing…</span>
                </div>
              </div>
            )}
          </div>

          {replyTo && !blocked && <ReplyBar name={replyTo.sender_id === user.id ? 'yourself' : firstName} msg={replyTo} onCancel={() => setReplyTo(null)} />}

          {blocked ? (
            <div className="chat-blocked" role="status">
              <p>{blocked === 'by_me' ? `You blocked ${firstName}. You can't message or call each other.` : "You can't message or call this person."}</p>
              {blocked === 'by_me' && <button type="button" className="chat-unblock" onClick={() => unblockPerson(active)}>Unblock</button>}
            </div>
          ) : (
          <div className="chat-composer">
            <button type="button" className="composer-icon" aria-label="Add photo" disabled={sending} onClick={() => fileRef.current?.click()}><IconCamera /></button>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden onChange={(e) => { pickImage(e.target.files[0]); e.target.value = ''; }} />
            <div className="message-input-wrapper" style={{ position: 'relative' }}>
              <input ref={inputRef} type="text" id="messageInput" placeholder="Write a message..." autoComplete="off" enterKeyHint="send" value={text} maxLength={4000}
                onChange={(e) => onType(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} aria-label="Message" />
              <button type="button" className="emoji-btn" aria-label="Choose an emoji" aria-haspopup="true" aria-expanded={emoji} onClick={() => setEmoji((s) => !s)}><IconMessengerSmile /></button>
              {emoji && (
                <div className="lk-pop" style={{ position: 'absolute', right: 0, bottom: 52, minWidth: 0, width: 232, display: 'grid', gridTemplateColumns: 'repeat(4,1fr)' }}>
                  {EMOJIS.map((em) => <button key={em} type="button" style={{ justifyContent: 'center', fontSize: 22 }} onClick={() => { onType(text + em); setEmoji(false); }}>{em}</button>)}
                </div>
              )}
            </div>
            <button type="button" className="send-btn" id="sendBtn" aria-label="Send message" disabled={sending || !text.trim()} onClick={() => send()}><IconSend /></button>
          </div>
          )}
        </section>

        <aside className="info-panel" id="infoPanel">
          {other && (
            <>
              <div className="info-profile">
                <Avatar profile={other} className="large-avatar" />
                <h3>{other.full_name}</h3>
                <p>@{other.username}</p>
                <span className={`active-status${isOnline ? '' : ' offline'}`}><i /> <span>{status}</span></span>
              </div>
              <div className="info-section">
                <button type="button" className="info-option" onClick={() => (sharedImages.length ? setLightbox(sharedImages) : toast('No shared media in this conversation yet'))}>
                  <span className="option-icon"><IconCamera /></span>Shared media<span>{sharedImages.length || '›'}</span>
                </button>
                <button type="button" className="info-option" onClick={() => setInfoModal('links')}>
                  <span className="option-icon">🔗</span>Shared links<span>{sharedLinks.length || '›'}</span>
                </button>
                <button type="button" className="info-option" onClick={() => navigate(`/u/${other.username}`)}>
                  <span className="option-icon"><IconChat /></span>View profile<span>›</span>
                </button>
              </div>
              <button type="button" className="danger-option with-icon" onClick={() => askDeleteChat(active)}><MaIcon name="trash" size={16} />Delete chat</button>
              {blocked === 'by_me'
                ? <button type="button" className="danger-option with-icon" onClick={() => unblockPerson(active)}><IconBlock />Unblock user</button>
                : <button type="button" className="danger-option" onClick={() => askBlock(active)}><IconBlock /> &nbsp; Block user</button>}
            </>
          )}
        </aside>
      </main>

      {showNew && <NewMessageModal meId={user.id} onClose={() => setShowNew(false)} onPick={startWith} />}

      {confirm && (
        <div className="modal-overlay show" onClick={(e) => { if (e.target === e.currentTarget) setConfirm(null); }}>
          <div className="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="deleteTitle">
            <h2 id="deleteTitle">{CONFIRM[confirm.kind].title}</h2>
            <p>{CONFIRM[confirm.kind].text(confirm.kind === 'chat' ? confirm.conv.other.full_name.split(' ')[0] : firstName)}</p>
            <div className="confirm-preview">{confirm.kind === 'chat' ? confirm.conv.other.full_name : snippet(confirm.msg)}</div>
            <div className="confirm-actions">
              <button type="button" className="confirm-cancel" autoFocus onClick={() => setConfirm(null)}>Cancel</button>
              <button type="button" className="confirm-delete" onClick={runConfirm}>{CONFIRM[confirm.kind].button}</button>
            </div>
          </div>
        </div>
      )}

      {sheetMsg && (
        <MessageSheet mine={sheetMsg.sender_id === user.id} preview={snippet(sheetMsg)} items={itemsFor(sheetMsg)}
          reactions={canReact && !sheetMsg.unsent_at && !parseCallLine(sheetMsg.body) ? { value: reacts[sheetMsg.id]?.mine || null } : null}
          onReact={(k) => { const id = sheetMsg.id; setSheet(null); reactTo(id, k === reacts[id]?.mine ? null : k); }}
          onPick={(key) => act(key, sheetMsg)} onClose={closeSheet} />
      )}
      {menuMsg && <MessageMenu anchor={menu.el} mine={menuMsg.sender_id === user.id} items={itemsFor(menuMsg)} onPick={(key) => act(key, menuMsg)} onClose={closeMenu} />}
      {menuConv && <MessageMenu anchor={convMenu.el} mine label="Chat options" items={chatItems()} onPick={(key) => (key === 'blockUser' ? askBlock(menuConv) : askDeleteChat(menuConv))} onClose={closeConvMenu} />}
      {sheetConv && <MessageSheet label="Chat options" preview={sheetConv.other.full_name} items={chatItems()} onPick={(key) => (key === 'blockUser' ? askBlock(sheetConv) : askDeleteChat(sheetConv))} onClose={closeConvSheet} />}
      {forwarding && <ForwardModal meId={user.id} partners={(convs || []).filter((c) => !c.deleted).map((c) => c.other)} preview={snippet(forwarding)} onSend={forwardTo} onClose={() => setForwarding(null)} />}

      {picker && (
        <FloatingPicker anchor={picker.el} align={picker.mine ? 'end' : 'start'} value={reacts[picker.id]?.mine || null} onClose={closePicker}
          onPick={(k) => { const id = picker.id; setPicker(null); reactTo(id, k === reacts[id]?.mine ? null : k); }} />
      )}
      {whoFor && <ReactionsModal kind="message" id={whoFor} onClose={() => setWhoFor(null)} />}
      {lightbox && <Lightbox images={lightbox} onClose={() => setLightbox(null)} />}
      {infoModal === 'links' && (
        <UiModal title="Shared links" onClose={() => setInfoModal(null)}>
          {!sharedLinks.length && <div className="ui-empty">No links have been shared in this conversation.</div>}
          <div className="ui-list">{sharedLinks.map((l, i) => <a key={i} className="ui-list-item" href={l} target="_blank" rel="noopener noreferrer nofollow" style={{ textDecoration: 'none', wordBreak: 'break-all' }}>{l}</a>)}</div>
        </UiModal>
      )}
    </AppLayout>
  );
}

function NewMessageModal({ meId, onClose, onPick }) {
  const [q, setQ] = useState('');
  const [people, setPeople] = useState(null);
  const [connections, setConnections] = useState([]);

  useEffect(() => { fetchMyConnections(meId).then((c) => setConnections(c.accepted.map((r) => r.other))).catch(() => {}); }, [meId]);
  useEffect(() => {
    const t = setTimeout(async () => {
      if (!q.trim()) { setPeople(null); return; }
      try { setPeople(await searchPeople(q, meId)); } catch { setPeople([]); }
    }, 250);
    return () => clearTimeout(t);
  }, [q, meId]);

  const shown = people ?? connections;
  return (
    <div className="modal-overlay show" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="new-message-modal">
        <div className="modal-header">
          <h2>New message</h2>
          <button type="button" id="closeModal" aria-label="Close" onClick={onClose}>×</button>
        </div>
        <div className="recipient-input">
          <label htmlFor="recipientInput">To</label>
          <input type="text" id="recipientInput" placeholder="Search people..." autoComplete="off" autoFocus value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="contact-list" id="contactList">
          {shown.map((p) => (
            <div className="contact" role="button" tabIndex={0} key={p.id} onClick={() => onPick(p)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onPick(p); } }}>
              <Avatar profile={p} />
              <div><strong>{p.full_name}</strong><span>@{p.username}</span></div>
            </div>
          ))}
          {!shown.length && <div className="list-empty">{q.trim() ? 'No people found.' : 'Search for a person by name or @username to start a chat.'}</div>}
        </div>
      </div>
    </div>
  );
}

/* ==========================================================================
   Connections (/connections)
   ========================================================================== */

export function Connections() {
  const { user } = useAuth();
  const { toast, confirm } = useToast();
  const { refresh } = useCounts();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [mutual, setMutual] = useState({});
  const [people, setPeople] = useState([]);
  const [error, setError] = useState(null);
  const [sent, setSent] = useState({});

  const load = useCallback(async () => {
    try {
      const d = await fetchMyConnections(user.id);
      const sug = await suggestedPeople(12);
      setData(d); setPeople(sug); setError(null);
      setMutual(await mutualCounts(d.incoming.map((r) => r.other.id)));
    } catch (e) { setError(e); }
  }, [user.id]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => subscribeNotifications(user.id, load), [user.id, load]);

  const act = async (fn, msg) => {
    try { await fn(); if (msg) toast(msg); await load(); refresh(); } catch (e) { toast(friendlyError(e), 'error'); }
  };

  const connect = async (p) => {
    try { await sendRequest(user.id, p.id); setSent((s) => ({ ...s, [p.id]: true })); toast(`Request sent to ${p.full_name.split(' ')[0]}`); load(); }
    catch (e) { toast(friendlyError(e), 'error'); }
  };

  const disconnect = async (r) => {
    if (!(await confirm({ title: `Disconnect from ${r.other.full_name}?`, message: `You and ${r.other.full_name} will no longer be connected.`, confirmLabel: 'Disconnect', danger: true }))) return;
    act(() => removeConnection(r.id), `Disconnected from ${r.other.full_name}`);
  };

  return (
    <SectionLayout>
      <PageHead title="Connections" subtitle="Requests and people you may know" />
      {error && <ErrorBox error={error} onRetry={load} />}
      {!data && !error && <Loading />}
      {data && (
        <>
          <section className="fb-card">
            <div className="fb-h2row"><h2>Connection requests</h2>{data.incoming.length > 0 && <span className="fb-cnt">{data.incoming.length}</span>}</div>
            {!data.incoming.length && <EmptyState icon={<IconUser />} title="No pending requests">When someone asks to connect with you, it will show up here.</EmptyState>}
            {data.incoming.map((r) => (
              <div className="fb-req" key={r.id}>
                <Link to={`/u/${r.other.username}`} style={{ display: 'contents' }}><AvatarImg profile={r.other} /></Link>
                <div className="g">
                  <b>{r.other.full_name}</b>
                  <small>{mutual[r.other.id] > 0 ? plural(mutual[r.other.id], 'mutual connection') : `@${r.other.username}`}</small>
                  <div className="fb-acts">
                    <button type="button" className="fb-btn pri" onClick={() => act(() => acceptRequest(r.id), `You and ${r.other.full_name} are now connected`)}>Confirm</button>
                    <button type="button" className="fb-btn sec" onClick={() => act(() => removeConnection(r.id), 'Request deleted')}>Delete</button>
                  </div>
                </div>
              </div>
            ))}
          </section>

          {data.outgoing.length > 0 && (
            <section className="fb-card">
              <h2>Sent requests</h2>
              {data.outgoing.map((r) => (
                <div className="fb-req" key={r.id}>
                  <AvatarImg profile={r.other} />
                  <div className="g">
                    <b>{r.other.full_name}</b><small>Waiting for a response</small>
                    <div className="fb-acts"><button type="button" className="fb-btn sec" onClick={() => act(() => removeConnection(r.id), 'Request cancelled')}>Cancel request</button></div>
                  </div>
                </div>
              ))}
            </section>
          )}

          <section className="fb-card">
            <h2>Your connections{data.accepted.length > 0 && <span className="fb-cnt" style={{ marginLeft: 8 }}>{data.accepted.length}</span>}</h2>
            {!data.accepted.length && <EmptyState icon={<IconUser />} title="No connections yet">Send a request to someone below to start building your network.</EmptyState>}
            {data.accepted.map((r) => (
              <div className="fb-req" key={r.id}>
                <ActiveAvatar id={r.other.id}><Link to={`/u/${r.other.username}`} style={{ display: 'contents' }}><AvatarImg profile={r.other} /></Link></ActiveAvatar>
                <div className="g">
                  <b>{r.other.full_name}</b><small>@{r.other.username}</small>
                  <div className="fb-acts">
                    <button type="button" className="fb-btn pri" onClick={() => navigate(`/messages?with=${r.other.id}`)}>Message</button>
                    <button type="button" className="fb-btn sec" onClick={() => disconnect(r)}>Disconnect</button>
                  </div>
                </div>
              </div>
            ))}
          </section>

          <section className="fb-card">
            <h2>People you may know</h2>
            {!people.length && <EmptyState title="No suggestions right now">As more people join LINKA, you will see them here.</EmptyState>}
            {people.length > 0 && (
              <div className="fb-grid">
                {people.map((p) => (
                  <PersonCard key={p.id} person={p} note={p.mutual > 0 ? plural(p.mutual, 'mutual connection') : `@${p.username}`}
                    action={<button type="button" className="fb-btn pri" disabled={sent[p.id]} onClick={() => connect(p)}>{sent[p.id] ? 'Request sent' : 'Connect'}</button>} />
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </SectionLayout>
  );
}

/* ==========================================================================
   Notifications (/notifications)
   ========================================================================== */

const TYPE_TABS = {
  all: () => true,
  mentions: (n) => n.type === 'mention' || n.type === 'comment' || n.type === 'share',
  connections: (n) => n.type === 'connection_request' || n.type === 'connection_accepted' || n.type === 'relationship_request' || n.type === 'relationship_accepted',
  system: (n) => n.type === 'system',
};

function describe(n) {
  const quote = n.snippet ? `“${n.snippet.length > 80 ? `${n.snippet.slice(0, 80)}…` : n.snippet}”` : '';
  switch (n.type) {
    case 'like': return ['reacted to your post', quote ? `Liked your post ${quote}` : 'Liked your post.'];
    case 'comment': return ['commented on your post', quote];
    case 'mention': return ['mentioned you', quote];
    case 'share': return ['shared your post', quote ? `Shared your post: ${quote}` : 'Shared your post to their profile.'];
    case 'connection_request': return ['sent you a connection request', 'You have a new connection request waiting for you.'];
    case 'connection_accepted': return ['accepted your connection request', 'You are now connected.'];
    case 'story_reaction': return ['reacted to your story', ''];
    // the snippet is the status they chose ("in_relationship", "married", ...)
    case 'relationship_request': return ['wants to list you as their partner', relationshipLabel(n.snippet) || 'Relationship'];
    case 'relationship_accepted': return ['confirmed your relationship', relationshipLabel(n.snippet) ? `You are now listed together: ${relationshipLabel(n.snippet)}.` : 'You are now listed together.'];
    case 'comment_reaction': {
      // the snippet is "<reaction>|<start of your comment>"
      const [key, ...rest] = (n.snippet || '').split('|');
      const text = rest.join('|');
      const label = REACTION_LABELS[key] || 'Liked';
      return ['reacted to your comment', text ? `${label}: “${text.length > 80 ? `${text.slice(0, 80)}…` : text}”` : label];
    }
    default: return ['', n.snippet || ''];
  }
}

export function Notifications() {
  const { user } = useAuth();
  const { toast } = useToast();
  const { refresh } = useCounts();
  const navigate = useNavigate();
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState('all');
  const [accepted, setAccepted] = useState({});

  const load = useCallback(async () => {
    try { setItems(await fetchNotifications(user.id)); setError(null); } catch (e) { setError(e); }
  }, [user.id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => subscribeNotifications(user.id, () => { load(); refresh(); }), [user.id, load, refresh]);

  const read = async (n) => {
    if (n.read_at) return;
    setItems((l) => l.map((x) => (x.id === n.id ? { ...x, read_at: new Date().toISOString() } : x)));
    try { await markNotificationRead(n.id); refresh(); } catch (e) { toast(friendlyError(e), 'error'); }
  };

  const open = (n) => {
    read(n);
    if (n.post_id) navigate(`/post/${n.post_id}`);
    else if ((n.type.startsWith('connection') || n.type.startsWith('relationship')) && n.actor) navigate(`/u/${n.actor.username}`);
    else if (n.type === 'story_reaction') navigate('/');
  };

  const all = async () => {
    try { await markAllRead(user.id); setItems((l) => l.map((x) => ({ ...x, read_at: x.read_at || new Date().toISOString() }))); refresh(); toast('All notifications marked as read'); }
    catch (e) { toast(friendlyError(e), 'error'); }
  };

  const accept = async (n) => {
    try {
      const rel = await relationWith(user.id, n.actor_id);
      if (rel.state === 'pending_in') await acceptRequest(rel.id);
      setAccepted((a) => ({ ...a, [n.id]: true }));
      read(n); toast(`You and ${n.actor.full_name} are now connected`); refresh();
    } catch (e) { toast(friendlyError(e), 'error'); }
  };

  // a partner invitation: Confirm lists the two of us together, Not now declines it (the database removes the notification either way)
  const answerRel = async (n, yes) => {
    try {
      await respondInvitation(n.actor_id, yes);
      setItems((l) => l.filter((x) => x.id !== n.id));
      toast(yes ? `You and ${n.actor.full_name} are now listed together` : 'Invitation declined');
      refresh(); load();
    } catch (e) { toast(friendlyError(e), 'error'); load(); }
  };

  const remove = async (n) => {
    try { await removeNotification(n.id); setItems((l) => l.filter((x) => x.id !== n.id)); refresh(); } catch (e) { toast(friendlyError(e), 'error'); }
  };

  const shown = (items || []).filter(TYPE_TABS[tab]);

  return (
    <SectionLayout base="notifications">
      <PageHead title="Notifications">
        <button id="markAll" className="fb-btn sec" type="button" onClick={all} disabled={!items?.some((n) => !n.read_at)}>Mark all as read</button>
      </PageHead>

      <section className="fb-card fb-npanel">
        <div className="filter-bar fb-tabs">
          {[['all', 'All'], ['mentions', 'Mentions'], ['connections', 'Connections'], ['system', 'System']].map(([k, label]) => (
            <button key={k} type="button" className={`filter${tab === k ? ' active' : ''}`} data-filter={k} onClick={() => setTab(k)}>{label}</button>
          ))}
        </div>

        {error && <ErrorBox error={error} onRetry={load} />}
        {!items && !error && <Loading />}

        <div id="notificationList">
          {shown.map((n) => {
            const [what, detail] = describe(n);
            const pending = n.type === 'connection_request' && !accepted[n.id];
            const partnerAsk = n.type === 'relationship_request' && !!n.actor;
            return (
              <article key={n.id} className={`notification${n.read_at ? '' : ' unread'}`} data-type={n.type}
                onClick={(e) => { if (!e.target.closest('button')) open(n); }} style={{ cursor: 'pointer' }}>
                <div className="notif-avatar">{n.actor ? <AvatarImg profile={n.actor} /> : <span className="fb-sysic">✓</span>}</div>
                <div className="notif-copy">
                  <strong>{n.actor && <b>{n.actor.full_name}</b>} {what}</strong>
                  {detail && <span>{detail}</span>}
                  <time dateTime={n.created_at}>{timeAgoLong(n.created_at)}</time>
                </div>
                {pending ? (
                  <button type="button" className="accept fb-btn pri" onClick={() => accept(n)}>Accept</button>
                ) : partnerAsk ? (
                  <div className="notif-rel-actions">
                    <button type="button" className="accept fb-btn pri" onClick={() => answerRel(n, true)}>Confirm</button>
                    <button type="button" className="fb-btn sec" onClick={() => answerRel(n, false)}>Not now</button>
                  </div>
                ) : (
                  <button type="button" className="more" aria-label="Dismiss notification" title="Dismiss" onClick={() => remove(n)}>•••</button>
                )}
                <i className="fb-dot" style={n.read_at ? { display: 'none' } : undefined} />
              </article>
            );
          })}
        </div>

        {items && !shown.length && (
          <div className="empty" id="empty" style={{ display: 'block' }}>
            {tab === 'all' ? 'No notifications yet. Likes, comments, mentions and connection requests will show up here.' : 'No notifications in this category.'}
          </div>
        )}
      </section>
    </SectionLayout>
  );
}

/* ==========================================================================
   Explore (/explore)
   ========================================================================== */

const COMM_ICON = { 'creative-hub': IconPalette, gaming: IconGamepad, music: IconMusic };

/**
 * Explore is for discovering topics and communities: what's trending, and the communities to join. People are not here;
 * finding someone is what search is for (its results open on their own page, Search results, below).
 * A hashtag link (#design in a post, or a trending tag) opens here and shows the posts with that tag.
 */
export function Explore() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const q = (params.get('q') || '').trim();
  const tag = q.startsWith('#') ? q : ''; // only hashtags are shown here
  const [tab, setTab] = useState('all');
  const [state, setState] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    if (q && !tag) return; // a name or a word: that is a search (see the redirect below)
    setState(null); setError(null);
    try {
      if (tag) {
        setState({ tag: true, posts: await fetchPosts(user.id, { search: tag }) });
      } else {
        const [tags, communities] = await Promise.all([trendingHashtags(8), fetchCommunities()]);
        setState({ tag: false, tags, communities });
      }
    } catch (e) { setError(e); }
  }, [q, tag, user.id]);
  useEffect(() => { load(); }, [load]);

  // an old link like /explore?q=jessica is a search: open it on the search results page
  if (q && !tag) return <Navigate to={`/search/results?q=${encodeURIComponent(q)}`} replace />;

  const show = (k) => tab === 'all' || tab === k;

  return (
    <SectionLayout>
      <PageHead title={tag || 'Explore'} subtitle={tag ? `Posts with ${tag}` : 'Find topics and communities on LINKA'}>
        {tag && <button type="button" className="fb-btn sec" onClick={() => setParams({})}>Back to Explore</button>}
      </PageHead>
      {error && <ErrorBox error={error} onRetry={load} />}
      {!state && !error && <Loading />}

      {state?.tag && (
        <section className="fb-card" style={{ padding: 0, background: 'transparent', boxShadow: 'none' }}>
          {!state.posts.length && <div className="fb-card"><EmptyState title="No posts found">No posts you can see use {tag} yet.</EmptyState></div>}
          {state.posts.map((p) => <PostCard key={p.id} post={p} variant="fb" onDeleted={() => load()} />)}
        </section>
      )}

      {state && !state.tag && (
        <>
          <div className="fb-tabs">
            {[['all', 'For you'], ['trend', 'Trending'], ['com', 'Communities']].map(([k, l]) => (
              <button key={k} type="button" className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>
            ))}
          </div>
          {show('trend') && (
            <section className="fb-card">
              <h2>Trending now</h2>
              {!state.tags.length && <EmptyState title="Nothing is trending yet">Hashtags used in recent public posts will appear here.</EmptyState>}
              {state.tags.map((t, i) => (
                <Link key={t.tag} className="fb-line" to={`/explore?q=${encodeURIComponent(`#${t.tag}`)}`}>
                  <span className="fb-n">{i + 1}</span>
                  <div><b>#{t.tag}</b><small>{plural(Number(t.post_count), 'post')}</small></div>
                </Link>
              ))}
            </section>
          )}
          {show('com') && (
            <section className="fb-card">
              <h2>Communities for you</h2>
              {!state.communities.length && <EmptyState title="No communities yet" />}
              {state.communities.map((c) => {
                const Ic = COMM_ICON[c.slug] || IconPeople;
                return (
                  <Link key={c.slug} className="fb-row" to={`/communities/${c.slug}`}>
                    <span className="fb-ic blue"><Ic /></span>
                    <div className="g"><b>{c.name}</b><small>{c.description} · {plural(c.members, 'member')}</small></div>
                    <span className="fb-btn sec">View</span>
                  </Link>
                );
              })}
            </section>
          )}
        </>
      )}
    </SectionLayout>
  );
}

/* ==========================================================================
   Search results (/search/results?q=...)
   ========================================================================== */

/**
 * What you get when you search (Enter in the search box, or the magnifier on the phone search page): the people whose name
 * or @username matches, then the posts that match, like Facebook's search results. Its own page, separate from Explore.
 */
export function SearchResults() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [params] = useSearchParams();
  const q = (params.get('q') || '').trim();
  const [state, setState] = useState(null);
  const [error, setError] = useState(null);
  const [sent, setSent] = useState({});
  const [rels, setRels] = useState({}); // person id -> { state: 'connected' | 'pending_in' | 'pending_out', id }
  const navigate = useNavigate();

  const load = useCallback(async () => {
    if (!q) return;
    setState(null); setError(null);
    try {
      const [people, posts, blocked, mine] = await Promise.all([
        searchPeople(q, user.id), fetchPosts(user.id, { search: q }),
        listBlocked(user.id).then((rows) => new Set(rows.map((r) => r.blocked_id))).catch(() => new Set()),
        fetchMyConnections(user.id).catch(() => null), // who I am already connected with (or have a request with)
      ]);
      const map = {};
      for (const r of mine?.accepted || []) if (r.other) map[r.other.id] = { state: 'connected', id: r.id };
      for (const r of mine?.incoming || []) if (r.other) map[r.other.id] = { state: 'pending_in', id: r.id };
      for (const r of mine?.outgoing || []) if (r.other) map[r.other.id] = { state: 'pending_out', id: r.id };
      setRels(map);
      setState({ people: people.filter((p) => !blocked.has(p.id)), posts });
    } catch (e) { setError(e); }
  }, [q, user.id]);
  useEffect(() => { load(); }, [load]);

  if (!q) return <Navigate to="/search" replace />; // nothing to search for: open the search page

  const connect = async (p) => {
    try { await sendRequest(user.id, p.id); setSent((s) => ({ ...s, [p.id]: true })); toast(`Request sent to ${p.full_name.split(' ')[0]}`); }
    catch (e) { toast(friendlyError(e), 'error'); }
  };
  const accept = async (p) => {
    try { await acceptRequest(rels[p.id].id); setRels((m) => ({ ...m, [p.id]: { state: 'connected', id: m[p.id].id } })); toast(`You and ${p.full_name} are now connected`); }
    catch (e) { toast(friendlyError(e), 'error'); }
  };
  // the button follows the real relationship: already connected -> Message, they asked me -> Accept, I asked -> Request sent
  const btn = (p) => {
    const rel = rels[p.id]?.state;
    if (rel === 'connected') return <button type="button" className="fb-btn pri" onClick={() => navigate(`/messages?with=${p.id}`)}>Message</button>;
    if (rel === 'pending_in') return <button type="button" className="fb-btn pri" onClick={() => accept(p)}>Accept request</button>;
    const asked = rel === 'pending_out' || sent[p.id];
    return <button type="button" className="fb-btn pri" disabled={asked} onClick={() => connect(p)}>{asked ? 'Request sent' : 'Connect'}</button>;
  };

  return (
    <SectionLayout>
      <PageHead title="Search results" subtitle={`Results for “${q}”`} />
      {error && <ErrorBox error={error} onRetry={load} />}
      {!state && !error && <Loading />}

      {state && (
        <>
          <section className="fb-card">
            <h2>People</h2>
            {!state.people.length && <EmptyState title="No people found">Try a different name or @username.</EmptyState>}
            {state.people.length > 0 && <div className="fb-grid">{state.people.map((p) => <PersonCard key={p.id} person={p} note={`@${p.username}`} action={btn(p)} />)}</div>}
          </section>
          <section className="fb-card" style={{ padding: 0, background: 'transparent', boxShadow: 'none' }}>
            <h2 style={{ padding: '0 4px 8px' }}>Posts</h2>
            {!state.posts.length && <div className="fb-card"><EmptyState title="No posts found">No posts you can see match “{q}”.</EmptyState></div>}
            {state.posts.map((p) => <PostCard key={p.id} post={p} variant="fb" onDeleted={() => load()} />)}
          </section>
        </>
      )}
    </SectionLayout>
  );
}

/* ==========================================================================
   Search (/search)
   ========================================================================== */

const FIRST = 6; // recent searches shown before "See all"

/* Icons carry their own size / stroke inline (no page-wide svg rules are loaded on this page). */
const Svg = ({ children, size = 24, w = 2.4, fill = 'none' }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false" fill={fill} stroke={fill === 'none' ? 'currentColor' : 'none'} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block', flex: 'none' }}>{children}</svg>
);
const BackIcon = () => <Svg><path d="M15 5l-7 7 7 7" /></Svg>;
const SearchIcon = ({ size = 26 }) => <Svg size={size}><path d="M21 21l-4.35-4.35M10.8 18a7.2 7.2 0 1 1 0-14.4 7.2 7.2 0 0 1 0 14.4z" /></Svg>;
const ClockIcon = () => <Svg size={24} w={2.2}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></Svg>;
const DotsIcon = () => <Svg fill="currentColor"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></Svg>;
const ClearIcon = () => <Svg size={20} fill="currentColor"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm4.3 12.9-1.4 1.4L12 13.4l-2.9 2.9-1.4-1.4 2.9-2.9-2.9-2.9 1.4-1.4 2.9 2.9 2.9-2.9 1.4 1.4-2.9 2.9z" /></Svg>;
const TrashIcon = () => <Svg size={22} w={2}><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></Svg>;

function SearchAvatar({ p }) {
  return <span className="sp-av">{p.avatar_url ? <img src={p.avatar_url} alt="" draggable="false" /> : initialOf(p)}</span>;
}

/**
 * The phone search page, like Facebook's: tap the magnifier in the top bar and this opens full screen.
 * Empty box: your recent searches (with "See all" and a "..." menu on each). Typing: people, live.
 * Enter or the magnifier opens the full results (people and posts) on the Search results page.
 */
export function SearchPage() {
  useStyles([searchPageCss]);
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [q, setQ] = useState('');
  const [recent, setRecent] = useState(() => loadRecent(user.id));
  const [showAll, setShowAll] = useState(false);
  const [menu, setMenu] = useState(null); // the recent entry whose "..." sheet is open
  const inputRef = useRef(null);
  const term = q.trim();
  const { people, status } = usePeopleSearch(term, true, user.id);

  // "Back" goes where you came from; if this page was opened directly (a refresh), to Home
  const goBack = () => (location.key !== 'default' ? navigate(-1) : navigate('/', { replace: true }));

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') { if (menu) setMenu(null); else goBack(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  const store = (next) => { setRecent(next); saveRecent(user.id, next); };
  const openPerson = (p) => { store(withRecent(recent, personEntry(p))); navigate(`/u/${p.username}`); };
  const runSearch = (text) => {
    const t = text.trim();
    if (!t) { inputRef.current?.focus(); return; }
    store(withRecent(recent, { t: 'q', q: t }));
    navigate(`/search/results?q=${encodeURIComponent(t)}`);
  };
  const openRecent = (r) => (r.t === 'person' ? openPerson(r) : runSearch(r.q));

  const shown = showAll ? recent : recent.slice(0, FIRST);
  const label = (r) => (r.t === 'person' ? r.full_name : r.q);

  return (
    <main className="sp">
      <header className="sp-head">
        <button type="button" className="sp-back" onClick={goBack} aria-label="Back"><BackIcon /></button>
        <form className="sp-field" role="search" onSubmit={(e) => { e.preventDefault(); runSearch(q); }}>
          <input
            ref={inputRef}
            type="text"
            placeholder="Search..."
            aria-label="Search LINKA"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
            maxLength={80}
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          {q && <button type="button" className="sp-clear" aria-label="Clear" onClick={() => { setQ(''); inputRef.current?.focus(); }}><ClearIcon /></button>}
        </form>
        <button type="button" className="sp-go" onClick={() => runSearch(q)} aria-label="Search"><SearchIcon /></button>
      </header>

      <div className="sp-body">
        {!term && (
          <section aria-label="Recent searches">
            {recent.length > 0 ? (
              <>
                <div className="sp-sec">
                  <h2>Recent</h2>
                  {recent.length > FIRST && <button type="button" onClick={() => setShowAll((v) => !v)}>{showAll ? 'Show less' : 'See all'}</button>}
                </div>
                <ul className="sp-list">
                  {shown.map((r) => (
                    <li className="sp-row" key={r.t === 'person' ? `p${r.id}` : `q${r.q}`}>
                      <button type="button" className="sp-main" onClick={() => openRecent(r)}>
                        {r.t === 'person' ? <SearchAvatar p={r} /> : <span className="sp-ic"><ClockIcon /></span>}
                        <span className="sp-txt"><b>{label(r)}</b></span>
                      </button>
                      <button type="button" className="sp-more" aria-label={`Options for ${label(r)}`} onClick={() => setMenu(r)}><DotsIcon /></button>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="sp-note">Search for people by name or @username.</p>
            )}
          </section>
        )}

        {term && (
          <section aria-label="Search suggestions">
            <ul className="sp-list">
              <li className="sp-row">
                <button type="button" className="sp-main" onClick={() => runSearch(q)}>
                  <span className="sp-ic"><SearchIcon size={24} /></span>
                  <span className="sp-txt"><b>Search for “{term}”</b><small>People and posts</small></span>
                </button>
              </li>
              {people.map((p) => (
                <li className="sp-row" key={p.id}>
                  <button type="button" className="sp-main" onClick={() => openPerson(p)}>
                    <SearchAvatar p={p} />
                    <span className="sp-txt"><b>{mark(p.full_name, term)}</b><small>@{mark(p.username, term.replace(/^@/, ''))}</small></span>
                  </button>
                </li>
              ))}
            </ul>
            {status === 'loading' && !people.length && <p className="sp-note">Searching…</p>}
            {status === 'done' && !people.length && <p className="sp-note">No people found for “{term}”.</p>}
            {status === 'error' && <p className="sp-note">Could not search right now. Tap the first row to try the full search.</p>}
          </section>
        )}
      </div>

      {menu && (
        <div className="sp-backdrop" onClick={() => setMenu(null)}>
          <div className="sp-sheet" role="dialog" aria-modal="true" aria-label="Recent search options" onClick={(e) => e.stopPropagation()}>
            <span className="sp-grab" aria-hidden="true" />
            <p className="sp-sheet-title">{label(menu)}</p>
            <button type="button" onClick={() => { store(withoutRecent(recent, menu)); setMenu(null); }}><TrashIcon />Remove from recent searches</button>
            <button type="button" onClick={() => { store([]); setMenu(null); }}><TrashIcon />Clear all recent searches</button>
          </div>
        </div>
      )}
    </main>
  );
}

/* ==========================================================================
   Saved (/saved)
   ========================================================================== */

export function Saved() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [posts, setPosts] = useState(null);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState('all');
  const load = useCallback(async () => { try { setPosts(await fetchSavedPosts(user.id)); setError(null); } catch (e) { setError(e); } }, [user.id]);
  useEffect(() => { load(); }, [load]);

  const remove = async (p) => {
    try { await setSaved(user.id, p.id, false); setPosts((l) => l.filter((x) => x.id !== p.id)); toast('Removed from saved'); }
    catch (e) { toast(friendlyError(e), 'error'); }
  };
  const shown = (posts || []).filter((p) => tab === 'all' || (tab === 'photos' ? p.images?.length : !p.images?.length));

  return (
    <SectionLayout>
      <PageHead title="Saved" subtitle="Posts and photos you kept for later" />
      <div className="fb-tabs">
        {[['all', 'All'], ['posts', 'Text posts'], ['photos', 'Photos']].map(([k, l]) => <button key={k} type="button" className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {error && <ErrorBox error={error} onRetry={load} />}
      {!posts && !error && <Loading />}
      {posts && !shown.length && (
        <section className="fb-card fb-empty">
          <div className="fb-bigic"><span className="fb-ic blue lg"><IconBookmark /></span></div>
          <h3>{posts.length ? 'Nothing in this category' : 'Nothing saved yet'}</h3>
          <p>Use the bookmark on any post to keep it here for later.</p>
        </section>
      )}
      {shown.length > 0 && (
        <section className="fb-card">
          {shown.map((p) => (
            <div className="fb-saved" key={p.id}>
              {p.images?.[0] ? <img src={p.images[0]} alt="" /> : <AvatarImg profile={p.author} />}
              <div className="g">
                <b><Link to={`/post/${p.id}`} style={{ color: 'inherit' }}>{p.author?.full_name}’s post</Link></b>
                <small>{timeAgo(p.created_at)}{p.images?.length ? ' · Photo' : ''}</small>
                <p>{(p.body || '').slice(0, 140)}</p>
              </div>
              <button type="button" className="fb-btn sec" onClick={() => remove(p)}>Remove</button>
            </div>
          ))}
        </section>
      )}
    </SectionLayout>
  );
}

/* ==========================================================================
   Create (/create)
   ========================================================================== */

export function Create() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState(null); // 'post' | 'photo' | 'story'
  const close = () => setMode(null);
  return (
    <SectionLayout>
      <PageHead title="Create" subtitle="What would you like to share?" />
      <section className="fb-card fb-composer">
        <div className="fb-crow">
          <AvatarImg profile={profile} />
          <button type="button" className="fb-input" onClick={() => setMode('post')}>What's on your mind, {firstName(profile)}?</button>
        </div>
        <hr />
        <div className="fb-cacts">
          <button type="button" onClick={() => setMode('photo')}><span className="fb-ic gr"><IconPhoto /></span>Photo</button>
          <button type="button" onClick={() => setMode('story')}><span className="fb-ic bl"><IconCamera /></span>Story</button>
          <button type="button" onClick={() => navigate('/explore')}><span className="fb-ic or"><IconPeople /></span>Communities</button>
        </div>
      </section>
      <section className="fb-card">
        <h2>More ways to create</h2>
        <button type="button" className="fb-row" onClick={() => setMode('post')}><span className="fb-ic blue"><IconPencil /></span><div className="g"><b>Post</b><small>Share an update with your connections</small></div></button>
        <button type="button" className="fb-row" onClick={() => setMode('story')}><span className="fb-ic blue"><IconCamera /></span><div className="g"><b>Story</b><small>Share a photo, video or text for 24 hours</small></div></button>
        <Link className="fb-row" to="/explore"><span className="fb-ic blue"><IconPeople /></span><div className="g"><b>Community post</b><small>Join a community, then share inside it</small></div></Link>
      </section>
      {(mode === 'post' || mode === 'photo') && <PostComposer onClose={close} autoPhoto={mode === 'photo'} onPosted={() => { close(); navigate('/'); }} />}
      {mode === 'story' && <StoryCreator onClose={close} onCreated={() => { close(); navigate('/'); }} />}
    </SectionLayout>
  );
}

/* ==========================================================================
   Community (/communities/:slug)
   ========================================================================== */

const COVER = { 'creative-hub': 'cr', gaming: 'gm', music: 'ms' };

export function Community() {
  const { slug } = useParams();
  const { user, profile } = useAuth();
  const { toast } = useToast();
  const [c, setC] = useState(undefined);
  const [error, setError] = useState(null);
  const [composer, setComposer] = useState(false);
  const [fresh, setFresh] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setC((await fetchCommunity(slug, user.id)) || null); setError(null); } catch (e) { setError(e); setC(null); }
  }, [slug, user.id]);
  useEffect(() => { setC(undefined); load(); }, [load]);

  const toggle = async () => {
    setBusy(true);
    try { await setMembership(slug, user.id, !c.joined); toast(c.joined ? `You left ${c.name}` : `Welcome to ${c.name}`); await load(); }
    catch (e) { toast(friendlyError(e), 'error'); }
    setBusy(false);
  };

  return (
    <SectionLayout>
      {c === undefined && <Loading />}
      {error && <ErrorBox error={error} onRetry={load} />}
      {c === null && !error && <section className="fb-card"><EmptyState title="Community not found" /></section>}
      {c && (
        <>
          <PageHead title={c.name} subtitle={c.description}>
            <button type="button" className={`fb-btn ${c.joined ? 'sec' : 'pri'} fb-join`} disabled={busy} onClick={toggle}>{c.joined ? 'Joined' : 'Join'}</button>
          </PageHead>
          <section className="fb-card fb-hero">
            <div className={`fb-cover ${COVER[slug] || 'cr'}`} />
            <div className="fb-hbody"><div><b>{c.name}</b><small>{plural(c.members, 'member')} · Public community</small></div></div>
          </section>
          {c.joined ? (
            <section className="fb-card fb-composer">
              <div className="fb-crow"><AvatarImg profile={profile} /><button type="button" className="fb-input" onClick={() => setComposer(true)}>Write something to the community…</button></div>
            </section>
          ) : (
            <section className="fb-card"><p className="fb-sec-note" style={{ margin: 0 }}>Join this community to post in it. Anyone can read what is shared here.</p></section>
          )}
          <Feed options={{ community: slug }} variant="fb" prepend={fresh}
            empty={<section className="fb-card"><EmptyState title="No posts yet">Be the first to share something in {c.name}.</EmptyState></section>} />
          {composer && <PostComposer community={slug} onClose={() => setComposer(false)} onPosted={(p) => { setComposer(false); setFresh(p); load(); }} />}
        </>
      )}
    </SectionLayout>
  );
}

/* ==========================================================================
   PostPage (/post/:id)
   ========================================================================== */

export function PostPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [post, setPost] = useState(undefined);
  const [error, setError] = useState(null);
  useEffect(() => {
    setPost(undefined);
    fetchPost(user.id, id).then(setPost).catch((e) => { setError(e); setPost(null); });
  }, [id, user.id]);

  return (
    <SectionLayout>
      <PageHead title="Post"><button type="button" className="fb-btn sec" onClick={() => navigate(-1)}>Back</button></PageHead>
      {post === undefined && <Loading />}
      {error && <ErrorBox error={error} />}
      {post === null && !error && <section className="fb-card"><EmptyState title="Post not found">It may have been deleted, or you may not have permission to see it.</EmptyState></section>}
      {post && <PostCard post={post} variant="fb" onDeleted={() => navigate('/')} />}
    </SectionLayout>
  );
}

/* ==========================================================================
   Settings (/settings)
   ========================================================================== */

function Switch({ checked, onChange, disabled }) {
  return <label className="switch"><input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} /><i /></label>;
}

/** "Push notifications on this device": messages, calls and activity arrive even when LINKA is closed. Where they cannot work it says why. */
function PushRow() {
  const push = usePush();
  const { toast } = useToast();
  if (!push.supported && !push.installFirst && !push.reason) return null;
  const blocked = push.permission === 'denied';
  const text = push.installFirst ? 'On iPhone, tap Share, then “Add to Home Screen”, and open LINKA from there.'
    : !push.supported ? push.reason
    : blocked ? 'Blocked in your browser settings. Allow notifications for LINKA there, then come back.'
    : push.on ? 'Messages, calls and activity reach this device even when LINKA is closed.'
    : 'Get messages and calls on this device, even when LINKA is closed.';
  const change = async (on) => {
    if (!on) { await push.disable(); toast('Notifications are off on this device'); return; }
    const result = await push.enable();
    if (result === 'on') toast('Notifications are on');
    else if (result === 'denied') toast('Notifications are blocked. Allow them for LINKA in your browser settings.', 'error');
    else if (result === 'error') toast('Could not turn on notifications. Try again in a moment.', 'error');
  };
  return (
    <div className="setting-row"><span className="fb-ic blue"><IconBell /></span><div className="setting-copy"><strong>Push notifications on this device</strong><span>{text}</span></div>
      <Switch checked={push.on} disabled={push.busy || blocked || push.installFirst || !push.supported} onChange={change} /></div>
  );
}

/** A way to get the newest version of LINKA at once (an installed app has no refresh button). */
function VersionRow() {
  const [busy, setBusy] = useState(false);
  const go = () => { setBusy(true); reloadLatest(); };
  return (
    <div className="setting-row"><span className="fb-ic blue"><IconSettings /></span><div className="setting-copy"><strong>App version</strong><span>Click Get latest to get the newest version.</span></div>
      <button type="button" className="fb-btn sec" onClick={go} disabled={busy}>{busy ? 'Updating…' : 'Get latest'}</button></div>
  );
}

export function Settings() {
  const { user, profile, setProfile, signOut } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [edit, setEdit] = useState(false);

  const set = async (patch, msg) => {
    const prev = profile;
    setProfile({ ...profile, ...patch });
    try { setProfile(await updateProfile(user.id, patch)); if (msg) toast(msg); }
    catch (e) { setProfile(prev); toast(friendlyError(e), 'error'); }
  };
  const logout = async () => { await signOut('local'); navigate('/login'); };

  const Link2 = ({ to, icon: Ic, title, text, danger, onClick }) => {
    const inner = (<><span className={`fb-ic ${danger ? 'red' : 'blue'}`}><Ic /></span><div className="setting-copy"><strong>{title}</strong><span>{text}</span></div><b>›</b></>);
    return onClick
      ? <a className={`setting-row link-row${danger ? ' danger' : ''}`} href="#logout" onClick={(e) => { e.preventDefault(); onClick(); }}>{inner}</a>
      : <Link className="setting-row link-row" to={to}>{inner}</Link>;
  };

  return (
    <SectionLayout base="settings">
      <PageHead title="Settings" subtitle="Manage your account and preferences" />
      <section className="fb-card">
        <div className="settings-profile fb-sprof">
          <AvatarImg profile={profile} />
          <div className="g"><b>{profile.full_name}</b><small>@{profile.username}</small></div>
          <button type="button" className="fb-btn sec" onClick={() => setEdit(true)}>Edit profile</button>
        </div>
      </section>
      <section className="fb-card">
        <h2>Preferences</h2>
        <PushRow />
        <div className="setting-row"><span className="fb-ic blue"><IconBell /></span><div className="setting-copy"><strong>Activity notifications</strong><span>Likes, comments, mentions and connection requests.</span></div>
          <Switch checked={profile.notify_activity} onChange={(v) => set({ notify_activity: v })} /></div>
        <div className="setting-row"><span className="fb-ic blue"><IconChat /></span><div className="setting-copy"><strong>Message notifications</strong><span>An unread badge, and a push notification, when someone messages you.</span></div>
          <Switch checked={profile.notify_messages} onChange={(v) => set({ notify_messages: v })} /></div>
        <div className="setting-row"><span className="fb-ic blue"><IconSettings /></span><div className="setting-copy"><strong>Dark mode</strong><span>Use a darker theme on this account.</span></div>
          <Switch checked={profile.dark_mode} onChange={(v) => set({ dark_mode: v })} /></div>
      </section>
      <section className="fb-card">
        <h2>Account</h2>
        <Link2 to="/account" icon={IconAccount} title="Account" text="Name, username, email and bio." />
        <Link2 to="/privacy" icon={IconLock} title="Privacy settings" text="Choose who can see your posts and find you." />
        <Link2 to="/security" icon={IconShield} title="Security" text="Change your password and sign out of other devices." />
        <Link2 to="/blocked" icon={IconBlock} title="Blocked accounts" text="People you have blocked." />
      </section>
      <section className="fb-card">
        <h2>App</h2>
        <Link2 to="/help" icon={IconHelp} title="Help Center" text="Find answers and contact support." />
        <VersionRow />
        <Link2 danger icon={IconLogout} title="Log out" text="Sign out of this device." onClick={logout} />
      </section>
      {edit && <EditProfileModal onClose={() => setEdit(false)} />}
    </SectionLayout>
  );
}

/* ==========================================================================
   Account (/account)
   ========================================================================== */

export function Account() {
  const { user, profile, setProfile } = useAuth();
  const { toast } = useToast();
  const [f, setF] = useState({ full_name: profile.full_name || '', email: user.email || '', bio: profile.bio || '' });
  const [err, setErr] = useState({});
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => { setF((x) => ({ ...x, [k]: e.target.value })); setErr((x) => ({ ...x, [k]: '' })); };

  const save = async (e) => {
    e.preventDefault();
    const er = {};
    const email = f.email.trim().toLowerCase();
    if (f.full_name.trim().length < 2) er.full_name = 'Enter your full name.';
    if (!isValidEmail(email)) er.email = 'Enter a valid email address.';
    if (f.bio.length > 300) er.bio = 'Bio can be at most 300 characters.';
    setErr(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    try {
      setProfile(await updateProfile(user.id, { full_name: f.full_name.trim(), bio: f.bio.trim() }));
      if (email !== (user.email || '').toLowerCase()) {
        const { error } = await supabase.auth.updateUser({ email });
        if (error) throw error;
        toast('Saved. Check both inboxes to confirm your new email address.');
      } else toast('Account updated');
    } catch (x) { toast(friendlyError(x), 'error'); }
    setBusy(false);
  };

  return (
    <SectionLayout>
      <PageHead title="Account" />
      <form className="fb-card fb-form" onSubmit={save} noValidate>
        <label>Full name<input value={f.full_name} onChange={set('full_name')} maxLength={80} />{err.full_name && <small className="lk-ferr">{err.full_name}</small>}</label>
        {/* chosen when the account was made; only an admin can change it */}
        <label>Username<input className="lk-fixed" value={`@${profile.username}`} readOnly aria-describedby="acct-user-note" /><small id="acct-user-note" className="lk-fixed-note">Your username can't be changed.</small></label>
        <label>Email<input type="email" value={f.email} onChange={set('email')} />{err.email && <small className="lk-ferr">{err.email}</small>}</label>
        <label>Bio<textarea value={f.bio} onChange={set('bio')} maxLength={300} rows={4} />{err.bio && <small className="lk-ferr">{err.bio}</small>}</label>
        <button className="ui-btn primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
      </form>
    </SectionLayout>
  );
}

/* ==========================================================================
   Security (/security)
   ========================================================================== */

function ChangePassword({ onClose }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [cur, setCur] = useState(''); const [next, setNext] = useState(''); const [again, setAgain] = useState('');
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (passwordScore(next) < Object.keys(passwordRules).length) return setError('Use at least 8 characters with upper and lower case letters, a number and a symbol.');
    if (next !== again) return setError('The new passwords do not match.');
    if (next === cur) return setError('Choose a password different from the current one.');
    setBusy(true); setError('');
    try { await changePassword(user.email, cur, next); toast('Password changed'); onClose(); }
    catch (x) { setError(friendlyError(x)); }
    setBusy(false);
  };
  return (
    <UiModal title="Change password" onClose={onClose}>
      <form onSubmit={submit} className="lk-modal-form" noValidate>
        <div className="input-group"><label htmlFor="cp-cur">Current password</label><PasswordField id="cp-cur" value={cur} onChange={(e) => setCur(e.target.value)} placeholder="Current password" autoComplete="current-password" /></div>
        <div className="input-group"><label htmlFor="cp-new">New password</label><PasswordField id="cp-new" value={next} onChange={(e) => setNext(e.target.value)} placeholder="New password" autoComplete="new-password" /></div>
        <div className="input-group"><label htmlFor="cp-again">Confirm new password</label><PasswordField id="cp-again" value={again} onChange={(e) => setAgain(e.target.value)} placeholder="Confirm new password" autoComplete="new-password" /></div>
        {error && <p className="lk-ferr" role="alert">{error}</p>}
        <div className="ui-actions"><button type="button" className="ui-btn" onClick={onClose}>Cancel</button><button className="ui-btn primary" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</button></div>
      </form>
    </UiModal>
  );
}

export function Security() {
  const { user, signOut } = useAuth();
  const { toast, confirm } = useToast();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const last = user.last_sign_in_at ? new Date(user.last_sign_in_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'Unknown';
  const hasPassword = user.app_metadata?.provider === 'email' || user.identities?.some((i) => i.provider === 'email');

  const everywhere = async () => {
    if (!(await confirm({ title: 'Sign out everywhere?', message: 'You will be signed out on every device, including this one.', confirmLabel: 'Sign out everywhere', danger: true }))) return;
    try { await signOut('global'); navigate('/login'); } catch (e) { toast(friendlyError(e), 'error'); }
  };

  return (
    <SectionLayout>
      <PageHead title="Security" />
      <div className="fb-card fb-list">
        <div className="section-row"><div className="grow"><strong>Password</strong><small>{hasPassword ? 'Change the password you use to log in.' : 'You sign in with a social account, so there is no LINKA password.'}</small></div>
          {hasPassword && <button type="button" onClick={() => setOpen(true)}>Change</button>}</div>
        <div className="section-row"><div className="grow"><strong>Last sign-in</strong><small>{last}</small></div></div>
        <div className="section-row"><div className="grow"><strong>Sign out of all devices</strong><small>Ends every active session for your account.</small></div>
          <button type="button" className="secondary" onClick={everywhere}>Sign out</button></div>
      </div>
      {open && <ChangePassword onClose={() => setOpen(false)} />}
    </SectionLayout>
  );
}

/* ==========================================================================
   Blocked (/blocked)
   ========================================================================== */

export function Blocked() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  const load = useCallback(async () => { try { setRows(await listBlocked(user.id)); setError(null); } catch (e) { setError(e); } }, [user.id]);
  useEffect(() => { load(); }, [load]);
  const unblock = async (r) => {
    try { await unblockUser(user.id, r.blocked_id); setRows((l) => l.filter((x) => x !== r)); toast(`Unblocked ${r.profile.full_name}`); }
    catch (e) { toast(friendlyError(e), 'error'); }
  };
  return (
    <SectionLayout>
      <PageHead title="Blocked Accounts" />
      {error && <ErrorBox error={error} onRetry={load} />}
      {!rows && !error && <Loading />}
      {rows && (
        <div className="fb-card fb-list">
          {!rows.length && <div className="section-row"><div className="grow"><strong>No blocked accounts</strong><small>People you block will appear here.</small></div></div>}
          {rows.map((r) => (
            <div className="section-row" key={r.blocked_id}>
              <span className="lk-blk-av"><AvatarImg profile={r.profile} /></span>
              <div className="grow"><strong>{r.profile.full_name}</strong><small>@{r.profile.username}</small></div>
              <button type="button" className="secondary" onClick={() => unblock(r)}>Unblock</button>
            </div>
          ))}
        </div>
      )}
    </SectionLayout>
  );
}

/* ==========================================================================
   Privacy (/privacy)
   ========================================================================== */

export function Privacy() {
  const { user, profile, setProfile } = useAuth();
  const { toast } = useToast();
  const set = async (patch) => {
    const prev = profile;
    setProfile({ ...profile, ...patch });
    try { setProfile(await updateProfile(user.id, patch)); toast('Privacy settings saved'); }
    catch (e) { setProfile(prev); toast(friendlyError(e), 'error'); }
  };
  return (
    <SectionLayout>
      <PageHead title="Privacy Settings" />
      <div className="fb-card fb-list">
        <div className="section-row"><div className="grow"><strong>Post visibility</strong><small>Default audience for new posts.</small></div>
          <select aria-label="Post visibility" value={profile.default_audience} onChange={(e) => set({ default_audience: e.target.value })}>
            <option value="public">Everyone</option><option value="connections">Connections</option><option value="me">Only me</option>
          </select></div>
        <div className="section-row"><div className="grow"><strong>Show when I'm active</strong><small>People you are connected with or chat with see a green dot, and when you were last on LINKA. Turn it off to hide that from everyone.</small></div>
          <button type="button" className="secondary" onClick={() => set({ show_active: profile.show_active === false })}>{profile.show_active === false ? 'Disabled' : 'Enabled'}</button></div>
        <div className="section-row"><div className="grow"><strong>Search visibility</strong><small>Allow people to find you in search and suggestions.</small></div>
          <button type="button" className="secondary" onClick={() => set({ searchable: !profile.searchable })}>{profile.searchable ? 'Enabled' : 'Disabled'}</button></div>
      </div>
    </SectionLayout>
  );
}

/* ==========================================================================
   Help (/help)
   ========================================================================== */

const SUPPORT = import.meta.env.VITE_SUPPORT_EMAIL || '';

const GUIDES = {
  start: { icon: <IconHelp />, title: 'Getting started', text: 'Learn how profiles, posts, connections, and messages work.', button: 'Open guide',
    body: ['Edit your profile from the Profile page: add a photo, a bio and your details.', 'Share updates from Home. Choose who can see each post: everyone, your connections, or only you.', 'Find people in Explore and send a connection request. Once accepted you can message each other.', 'Post a story from the My Day row on Home. Stories disappear after 24 hours.'] },
  safety: { icon: <IconShield />, title: 'Safety', text: 'Privacy, reporting, and account safety information.', button: 'Safety center',
    body: ['Control who sees your posts under Settings › Privacy settings.', 'Block anyone from their profile. Blocked people cannot see your posts or message you.', 'Use a strong, unique password and sign out of other devices from Settings › Security.', 'Never share your password with anyone.'] },
};

// The shortcuts on the phone Menu page, each with its own colour (--c) like Facebook's coloured tiles.
const MENU_TILES = [
  { to: '/explore', label: 'Explore', icon: IconExplore, c: '#1877f2' },
  { to: '/messages', label: 'Messages', icon: IconChat, c: '#8b5cf6', badge: 'messages' },
  { to: '/connections', label: 'Connections', icon: IconUser, c: '#10b981', badge: 'connections' },
  { to: '/notifications', label: 'Notifications', icon: IconBell, c: '#f59e0b', badge: 'notifications' },
  { to: '/saved', label: 'Saved', icon: IconStar, c: '#a855f7' },
  { to: '/create', label: 'Create', icon: IconPlusCircle, c: '#1264e8' },
  { to: '/communities/creative-hub', label: 'Creative Hub', icon: IconPalette, c: '#ef4444' },
  { to: '/communities/gaming', label: 'Gaming', icon: IconGamepad, c: '#14b8a6' },
  { to: '/communities/music', label: 'Music Lovers', icon: IconMusic, c: '#ec4899' },
];

/**
 * The phone "Menu" page, like Facebook's: tap your picture in the top bar on a phone and you land here (your profile card,
 * your shortcuts, Settings & privacy, Help & support, Log out). On a computer the same page opens inside the normal layout.
 */
export function MenuPage() {
  const { user, profile, setProfile, signOut } = useAuth();
  const counts = useCounts();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [open, setOpen] = useState(null); // which folded row is open: 'settings' | 'help'
  useBodyClass('lk-menu-page'); // on a phone this page has its own "Menu" header instead of the top bar

  const back = () => { if (window.history.length > 1) navigate(-1); else navigate('/'); };
  const toggleFold = (k) => setOpen((cur) => (cur === k ? null : k));
  const logout = async () => { await signOut('local'); navigate('/login'); };
  const toggleDark = async () => {
    const prev = profile;
    const dark_mode = !profile.dark_mode;
    setProfile({ ...profile, dark_mode });
    try { setProfile(await updateProfile(user.id, { dark_mode })); }
    catch (e) { setProfile(prev); toast(friendlyError(e), 'error'); }
  };
  // "Invite friends": the phone's share sheet with the link to LINKA; where there is none, the link is copied instead
  const invite = async () => {
    const data = { title: 'LINKA', text: 'Come and join me on LINKA', url: window.location.origin };
    try {
      if (navigator.share) await navigator.share(data);
      else { await navigator.clipboard.writeText(data.url); toast('Link copied. Send it to your friends.'); }
    } catch (e) { if (e?.name !== 'AbortError') toast('Could not share the link', 'error'); }
  };

  // a row that folds open (a plain function, not a component, so the button keeps keyboard focus when it opens)
  const fold = (id, Ic, title, children) => (
    <div className="lk-menu-fold" key={id}>
      <button type="button" className="lk-menu-row" aria-expanded={open === id} onClick={() => toggleFold(id)}>
        <span className="lk-menu-ic"><Ic /></span><span className="lk-menu-label">{title}</span><IconChevronDown className="lk-menu-caret" />
      </button>
      {open === id && <div className="lk-menu-sub">{children}</div>}
    </div>
  );

  return (
    <SectionLayout>
      <div className="lk-menu">
        <header className="lk-menu-head">
          <button type="button" className="lk-menu-iconbtn" onClick={back} aria-label="Back"><IconBack /></button>
          <h1>Menu</h1>
          <Link className="lk-menu-iconbtn" to="/search" aria-label="Search"><IconSearch /></Link>
        </header>

        <Link className="lk-menu-card lk-menu-me" to="/profile">
          <span className="lk-menu-av"><AvatarImg profile={profile} /></span>
          <span className="lk-menu-who"><b>{profile.full_name}</b><small>View your profile</small></span>
          <span className="lk-menu-go" aria-hidden="true"><IconBack /></span>
        </Link>

        <button type="button" className="lk-menu-card lk-menu-invite" onClick={invite}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 2.7 5 6.1 5c2 0 3.4 1.1 4.1 2.2L12 9.6l1.8-2.4C14.5 6.1 15.9 5 17.9 5c3.4 0 5.2 3.4 3.7 6.8C19.5 16.4 12 21 12 21z" /></svg>
          <span>Invite friends</span>
        </button>

        <nav className="lk-menu-grid" aria-label="Shortcuts">
          {MENU_TILES.map(({ to, label, icon: Ic, c, badge }) => (
            <Link key={to} className="lk-menu-card lk-menu-tile" to={to} style={{ '--c': c }}>
              <Ic />
              <span>{label}</span>
              {badge && counts[badge] > 0 && <i className="lk-menu-badge">{counts[badge] > 99 ? '99+' : counts[badge]}</i>}
            </Link>
          ))}
        </nav>

        <div className="lk-menu-list">
          {fold('settings', IconSettings, 'Settings & privacy', <>
            <Link className="lk-menu-sublink" to="/settings">Settings</Link>
            <Link className="lk-menu-sublink" to="/account">Account</Link>
            <Link className="lk-menu-sublink" to="/privacy">Privacy</Link>
            <Link className="lk-menu-sublink" to="/security">Security</Link>
            <Link className="lk-menu-sublink" to="/blocked">Blocked people</Link>
            <button type="button" className="lk-menu-sublink" role="switch" aria-checked={Boolean(profile.dark_mode)} onClick={toggleDark}>
              <span>Dark mode</span><i className="lk-menu-switch" aria-hidden="true" />
            </button>
          </>)}
          {fold('help', IconHelp, 'Help & support', <Link className="lk-menu-sublink" to="/help">Help Center</Link>)}
          <button type="button" className="lk-menu-row" onClick={logout}>
            <span className="lk-menu-ic"><IconLogout /></span><span className="lk-menu-label">Log out</span>
          </button>
        </div>
      </div>
    </SectionLayout>
  );
}

export function Help() {
  const [open, setOpen] = useState(null);
  return (
    <SectionLayout>
      <PageHead title="Help Center" />
      <div className="fb-cards">
        {Object.entries(GUIDES).map(([k, g]) => (
          <div className="section-card" key={k}><div className="big-icon">{g.icon}</div><h3>{g.title}</h3><p>{g.text}</p><button type="button" onClick={() => setOpen(k)}>{g.button}</button></div>
        ))}
        <div className="section-card"><div className="big-icon"><IconMail /></div><h3>Contact support</h3>
          <p>{SUPPORT ? 'Send us a message and we will get back to you.' : 'Support email has not been configured for this site yet.'}</p>
          {SUPPORT ? <a className="lk-btn-link" href={`mailto:${SUPPORT}?subject=LINKA%20support`}><button type="button">Contact us</button></a> : <button type="button" disabled>Contact us</button>}
        </div>
      </div>
      {open && (
        <UiModal title={GUIDES[open].title} onClose={() => setOpen(null)}>
          <ul className="lk-guide">{GUIDES[open].body.map((t) => <li key={t}>{t}</li>)}</ul>
          <div className="ui-actions"><button type="button" className="ui-btn primary" onClick={() => setOpen(null)}>Got it</button></div>
        </UiModal>
      )}
    </SectionLayout>
  );
}
