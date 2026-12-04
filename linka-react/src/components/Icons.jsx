/* Inline icons copied from the original LINKA markup. */
const S = ({ children, ...p }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...p}>{children}</svg>
);

export const IconSearch = (p) => <S {...p}><path d="M21 21l-4.35-4.35M10.8 18a7.2 7.2 0 1 1 0-14.4 7.2 7.2 0 0 1 0 14.4z" /></S>;
export const IconBell = (p) => <S {...p}><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></S>;
export const IconChat = (p) => <S {...p}><path d="M21 11.5a8.4 8.4 0 0 1-9 8.5 9.8 9.8 0 0 1-4.2-.9L3 21l1.8-4.4A8.1 8.1 0 0 1 3 11.5 8.4 8.4 0 0 1 12 3a8.4 8.4 0 0 1 9 8.5z" /></S>;
export const IconChevronDown = (p) => <S {...p}><path d="M6 9l6 6 6-6" /></S>;
export const IconBack = (p) => <S {...p}><path d="M15 5l-7 7 7 7" /></S>;
export const IconHome = (p) => <S {...p}><path d="M3 11.5L12 4l9 7.5V21a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" /></S>;
export const IconExplore = (p) => <S {...p}><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></S>;
export const IconUser = (p) => <S {...p}><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></S>;
export const IconStar = (p) => <S {...p}><path d="M12 2l3.1 6.3L22 9.2l-5 4.9 1.2 6.9-6.2-3.3-6.2 3.3L7 14.1 2 9.2l6.9-.9L12 2z" /></S>;
export const IconSettings = (p) => (
  <S {...p}>
    <path d="M12 3l1.2 2.5 2.7.4-2 2 .5 2.8-2.4-1.3-2.4 1.3.5-2.8-2-2 2.7-.4L12 3z" />
    <circle cx="12" cy="15" r="3" />
    <path d="M19 15a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3.9a7 7 0 0 0-2-1.2L14.3 6h-4.6l-.4 2.6a7 7 0 0 0-2 1.2L5 8.9l-2 3.4 2 1.5A7 7 0 0 0 5 15c0 .4 0 .8.1 1.2l-2 1.5 2 3.4 2.3-.9a7 7 0 0 0 2 1.2l.4 2.6h4.6l.4-2.6a7 7 0 0 0 2-1.2l2.3.9 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z" />
  </S>
);
export const IconPlusCircle = (p) => <S {...p}><circle cx="12" cy="12" r="9" /><path d="M12 8v8M8 12h8" /></S>;
export const IconPalette = (p) => (
  <S {...p}>
    <path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-.9 2-1.8 0-1.3-1.1-1.6-1.1-2.8 0-1 .8-1.6 1.8-1.6H17a4 4 0 0 0 4-4C21 6.8 17 3 12 3z" />
    <circle cx="7.6" cy="11.2" r="1" fill="currentColor" /><circle cx="10" cy="7.4" r="1" fill="currentColor" /><circle cx="14.4" cy="7.4" r="1" fill="currentColor" />
  </S>
);
export const IconGamepad = (p) => <S {...p}><path d="M7 8h10a5 5 0 0 1 4.5 7.2l-1.2 2.2a2.5 2.5 0 0 1-4.3.2L15 16H9l-1 1.6a2.5 2.5 0 0 1-4.3-.2l-1.2-2.2A5 5 0 0 1 7 8z" /><path d="M8 11v4M6 13h4M16 12h.01M18 14h.01" /></S>;
export const IconMusic = (p) => <S {...p}><path d="M9 18V6l10-2v12" /><circle cx="6" cy="18" r="3" /><circle cx="16" cy="16" r="3" /></S>;
export const IconPhoto = (p) => <S {...p}><rect x="3" y="5" width="18" height="14" rx="3" /><circle cx="9" cy="10.5" r="1.6" /><path d="m21 15-4.5-4.5L8 19" /></S>;
export const IconSmile = (p) => <S {...p}><circle cx="12" cy="12" r="9" /><path d="M8.5 14.2a4.2 4.2 0 0 0 7 0M9 9.8h.01M15 9.8h.01" /></S>;
export const IconCamera = (p) => <S {...p}><rect x="3.5" y="6.5" width="17" height="14" rx="2" /><circle cx="12" cy="13.5" r="3" /><path d="M8 6.5 9.4 4h5.2L16 6.5" /></S>;
export const IconPin = (p) => <S {...p}><path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11z" /><circle cx="12" cy="10" r="2.5" /></S>;
export const IconLock = (p) => <S {...p}><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></S>;
export const IconShield = (p) => <S {...p}><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" /></S>;
export const IconBlock = (p) => <S {...p}><circle cx="12" cy="12" r="9" /><path d="M5.6 5.6l12.8 12.8" /></S>;
export const IconAccount = (p) => <S {...p}><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></S>;
export const IconMail = (p) => <S {...p}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 7l9 6 9-6" /></S>;
export const IconHelp = (p) => <S {...p}><circle cx="12" cy="12" r="9" /><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01" /></S>;
export const IconLogout = (p) => <S {...p}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" /></S>;
export const IconBookmark = (p) => <S {...p}><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z" /></S>;
export const IconPeople = (p) => <S {...p}><circle cx="9" cy="8" r="3.5" /><path d="M2 21a7 7 0 0 1 14 0M17 4.5a3.5 3.5 0 0 1 0 7M22 21a7 7 0 0 0-4-6.3" /></S>;
export const IconSend = (p) => <S {...p}><path d="M22 2 11 13M22 2l-7 20-4-9-9-4z" /></S>;
export const IconPencil = (p) => <S {...p}><path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" /></S>;
export const IconPlus = (p) => <S {...p}><path d="M12 5v14M5 12h14" /></S>;
/** "New message" compose icon (square with a pen), like Messenger's. */
export const IconCompose = (p) => <S {...p}><path d="M11 4H6.5A2.5 2.5 0 0 0 4 6.5v11A2.5 2.5 0 0 0 6.5 20h11a2.5 2.5 0 0 0 2.5-2.5V13" /><path d="M18.3 3.7a1.9 1.9 0 0 1 2.7 2.7L12 15.4l-3.6.9.9-3.6 9-9.1z" /></S>;
/** Messenger-style emoji button: a filled circle (current colour) with a white smiling face. Fills are inline because the page CSS turns SVG fills off. */
const SMILE_BG = { fill: 'currentColor', stroke: 'none' };
const SMILE_FG = { fill: '#fff', stroke: 'none' };
export const IconMessengerSmile = (p) => (
  <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" {...p}>
    <circle cx="12" cy="12" r="11" style={SMILE_BG} />
    <circle cx="8.5" cy="9.4" r="1.55" style={SMILE_FG} />
    <circle cx="15.5" cy="9.4" r="1.55" style={SMILE_FG} />
    <path d="M6.9 13.3c.9 2.5 2.7 3.9 5.1 3.9s4.2-1.4 5.1-3.9c.1-.3-.1-.6-.4-.6H7.3c-.3 0-.5.3-.4.6z" style={SMILE_FG} />
  </svg>
);

/* Call icons. Stroke styles are inline because several pages turn SVG strokes off. */
const CALL_STROKE = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' };
const C = ({ children, style, ...p }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" style={{ ...CALL_STROKE, ...style }} {...p}>{children}</svg>
);
const PHONE = 'M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z';
export const IconPhone = (p) => <C {...p}><path d={PHONE} /></C>;
export const IconPhoneDown = (p) => <C {...p}><g transform="rotate(135 12 12)"><path d={PHONE} /></g></C>;
export const IconVideo = (p) => <C {...p}><path d="M23 7l-7 5 7 5V7z" /><rect x="1" y="5" width="15" height="14" rx="2" /></C>;
export const IconVideoOff = (p) => <C {...p}><path d="M16 16v1a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2m5.66 0H14a2 2 0 0 1 2 2v3.34l1 1L23 7v10" /><path d="M1 1l22 22" /></C>;
export const IconMic = (p) => <C {...p}><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" /><path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v4" /></C>;
export const IconMicOff = (p) => <C {...p}><path d="M9 9v3a3 3 0 0 0 5.12 2.12M15 9.34V4a3 3 0 0 0-5.94-.6" /><path d="M17 16.95A7 7 0 0 1 5 12v-2m14 0v2a7 7 0 0 1-.11 1.23M12 19v4M1 1l22 22" /></C>;
