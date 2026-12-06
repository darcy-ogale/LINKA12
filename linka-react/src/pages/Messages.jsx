import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useCounts } from '../context/CountsContext';
import { useOnline } from '../context/PresenceContext';
import { useCall } from '../context/CallContext';
import AppLayout from '../layouts/AppLayout';
import Avatar from '../components/Avatar';
import { Lightbox } from '../components/Gallery';
import UiModal from '../components/UiModal';
import { ReactionBadge, FloatingPicker, ReactionsModal, useLongPress, useReactionStyles } from '../components/Reactions';
import { MessageSheet, MessageMenu, ReplyBar, Quote, ForwardModal, MaIcon, messageItems, snippet } from '../components/MessageActions';
import CallCard from '../components/CallCard';
import { parseCallLine } from '../lib/callLine';
import { IconSearch, IconBack, IconBlock, IconChat, IconCompose, IconSend, IconCamera, IconMessengerSmile, IconPhone, IconVideo } from '../components/Icons';
import {
  fetchConversations, fetchMessages, sendMessage, deleteForEveryone, hideMessage, forwardMessage, markRead, openConversation, searchMessages, subscribeMessages, joinTyping,
} from '../services/messages';
import { fetchMyConnections, blockUser } from '../services/connections';
import { fetchReactions, setReaction, withMine, reactionsAvailable, subscribeReactions } from '../services/reactions';
import { searchPeople } from '../services/profiles';
import { validateImage } from '../services/storage';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useStyles } from '../hooks/useStyles';
import actionsCss from '../styles/message-actions.css?inline';
import { formatClock, formatListTime, formatDayLabel, friendlyError } from '../lib/format';

const EMOJIS = ['😀', '😂', '😍', '🥰', '😎', '🤔', '😢', '😡', '👍', '🙏', '🎉', '🔥', '💙', '👋', '✨', '😊'];
/** The two ways to remove a message, as the confirmation dialog words them. */
const CONFIRM = {
  hide: { title: 'Delete for you?', text: (n) => `This removes the message from your side of the chat only. ${n} can still see it.`, button: 'Delete for me' },
  delete: { title: 'Delete for everyone?', text: (n) => `This removes the message for everyone in this chat. ${n} will see that you unsent it.`, button: 'Delete for everyone' },
};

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

export default function MessagesPage() {
  const { user, profile } = useAuth();
  const { toast } = useToast();
  const { refresh: refreshCounts } = useCounts();
  const online = useOnline();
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
  const [confirm, setConfirm] = useState(null); // { kind: 'hide' | 'delete', msg }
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
        await markRead(id, user.id);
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
  const itemsFor = (m) => messageItems({ mine: m.sender_id === user.id, unsent: Boolean(m.unsent_at), copyable: Boolean(m.body) });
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
  const waiting = !activeId && !loadError && (convs === null || Boolean(params.get('with')) || (sideBySide && convs.length > 0)); // a chat is about to show: never flash "No conversation selected"
  useEffect(() => {
    if (sideBySide && !activeId && convs?.length && !params.get('with')) open(convs[0].id);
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
    if (filter === 'unread' && !c.unread) return false;
    if (filter === 'groups') return false;
    const q = query.toLowerCase().trim();
    if (!q) return true;
    return c.other.full_name.toLowerCase().includes(q) || c.other.username.includes(q) || hitIds?.has(c.id);
  }), [convs, filter, query, hitIds]);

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
    } catch (e) { toast(friendlyError(e), 'error'); }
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
    const { kind, msg } = confirm; setConfirm(null);
    try {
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
    } catch (e) { toast(friendlyError(e), 'error'); throw e; }
  };

  const startWith = async (person) => {
    setShowNew(false);
    try {
      const id = await openConversation(user.id, person.id);
      await loadConvs();
      open(id);
    } catch (e) { toast(friendlyError(e), 'error'); }
  };

  const block = async () => {
    if (!active) return;
    try { await blockUser(user.id, active.other.id); toast(`${active.other.full_name} was blocked`); closeChat(); loadConvs(); } catch (e) { toast(friendlyError(e), 'error'); }
  };

  const other = active?.other;
  const firstName = other ? other.full_name.split(' ')[0] : '';
  const isOnline = other && online.has(other.id);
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
              <div key={c.id} className={`conversation${c.id === activeId ? ' active' : ''}`} role="button" tabIndex={0}
                onClick={() => open(c.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(c.id); } }}>
                <div className="conversation-avatar">
                  <Avatar profile={c.other} />
                  {online.has(c.other.id) && <span className="online" />}
                </div>
                <div className="conversation-info">
                  <div className="conversation-top">
                    <strong>{c.other.full_name}</strong>
                    <span>{c.last ? formatListTime(c.last.created_at) : ''}</span>
                  </div>
                  <div className="conversation-bottom">
                    <p>{preview(c)}</p>
                    {c.unread > 0 && <span className="unread-count">{c.unread}</span>}
                  </div>
                </div>
              </div>
            ))}
            {convs && !list.length && !loadError && (
              <div className="list-empty">
                {filter === 'groups' ? 'Group chats are not available yet.' : !convs.length ? 'No conversations yet. Tap the new message icon to start one.' : 'No conversations found.'}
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
                    <span className={isOnline ? '' : 'offline'}>{isOnline ? 'Active now' : 'Offline'}</span>
                  </div>
                </>
              )}
            </div>
            {other && (
              <div className="chat-actions">
                <button type="button" className="chat-action" aria-label={`Voice call ${other.full_name}`} title="Start a voice call" disabled={inCall} onClick={() => startCall(other, activeId, 'voice')}><IconPhone /></button>
                <button type="button" className="chat-action" aria-label={`Video call ${other.full_name}`} title="Start a video call" disabled={inCall} onClick={() => startCall(other, activeId, 'video')}><IconVideo /></button>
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
                          <CallCard call={call} mine={m.sender_id === user.id} name={firstName} busy={inCall}
                            onCallBack={() => startCall(other, activeId, call.kind)} />
                        ) : (
                        <div className={`bubble-wrap${menu?.id === m.id ? ' ma-open' : ''}${flash === m.id ? ' ma-flash' : ''}${!unsent && pos < lastIdx && reacts[m.id]?.total ? ' has-rx' : ''}`} data-id={m.id} {...press}>
                          {unsent ? (
                            <div className="bubble ma-unsent">{m.sender_id === user.id ? 'You unsent a message' : `${firstName} unsent a message`}</div>
                          ) : (
                            <div className={`bubble${m.image_url ? ' has-img' : ''}`}>
                              {m.forwarded && <div className="ma-fwd"><MaIcon name="forward" size={12} />Forwarded</div>}
                              {m.quote && <Quote quote={m.quote} who={m.quote.sender_id === user.id ? 'You' : firstName} onJump={jumpTo} />}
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

          {replyTo && <ReplyBar name={replyTo.sender_id === user.id ? 'yourself' : firstName} msg={replyTo} onCancel={() => setReplyTo(null)} />}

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
        </section>

        <aside className="info-panel" id="infoPanel">
          {other && (
            <>
              <div className="info-profile">
                <Avatar profile={other} className="large-avatar" />
                <h3>{other.full_name}</h3>
                <p>@{other.username}</p>
                <span className={`active-status${isOnline ? '' : ' offline'}`}><i /> <span>{isOnline ? 'Active now' : 'Offline'}</span></span>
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
              <button type="button" className="danger-option" onClick={block}><IconBlock /> &nbsp; Block user</button>
            </>
          )}
        </aside>
      </main>

      {showNew && <NewMessageModal meId={user.id} onClose={() => setShowNew(false)} onPick={startWith} />}

      {confirm && (
        <div className="modal-overlay show" onClick={(e) => { if (e.target === e.currentTarget) setConfirm(null); }}>
          <div className="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="deleteTitle">
            <h2 id="deleteTitle">{CONFIRM[confirm.kind].title}</h2>
            <p>{CONFIRM[confirm.kind].text(firstName)}</p>
            <div className="confirm-preview">{snippet(confirm.msg)}</div>
            <div className="confirm-actions">
              <button type="button" className="confirm-cancel" autoFocus onClick={() => setConfirm(null)}>Cancel</button>
              <button type="button" className="confirm-delete" onClick={runConfirm}>{CONFIRM[confirm.kind].button}</button>
            </div>
          </div>
        </div>
      )}

      {sheetMsg && (
        <MessageSheet mine={sheetMsg.sender_id === user.id} preview={snippet(sheetMsg)} items={itemsFor(sheetMsg)}
          reactions={canReact && !sheetMsg.unsent_at ? { value: reacts[sheetMsg.id]?.mine || null } : null}
          onReact={(k) => { const id = sheetMsg.id; setSheet(null); reactTo(id, k === reacts[id]?.mine ? null : k); }}
          onPick={(key) => act(key, sheetMsg)} onClose={closeSheet} />
      )}
      {menuMsg && <MessageMenu anchor={menu.el} mine={menuMsg.sender_id === user.id} items={itemsFor(menuMsg)} onPick={(key) => act(key, menuMsg)} onClose={closeMenu} />}
      {forwarding && <ForwardModal meId={user.id} partners={(convs || []).map((c) => c.other)} preview={snippet(forwarding)} onSend={forwardTo} onClose={() => setForwarding(null)} />}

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
