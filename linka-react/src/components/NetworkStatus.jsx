import { useEffect, useRef, useState } from 'react';
import { useNetwork } from '../hooks/useNetwork';
import { useStyles } from '../hooks/useStyles';
import networkCss from '../styles/network.css?inline';

/** Icons carry their own size / colour inline: page-wide `svg {}` rules would otherwise restyle them. */
const ICON = { width: 20, height: 20, display: 'block', fill: 'currentColor', stroke: 'none' };
export const WifiOffIcon = ({ size = 20 }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" style={{ ...ICON, width: size, height: size }}>
    <path d="M22.99 9C19.15 5.16 13.8 3.76 8.84 4.78l2.52 2.52c3.47-.17 6.99 1.05 9.63 3.7l2-2zm-4 4a9.793 9.793 0 0 0-4.49-2.56l3.53 3.53.96-.97zM2 3.05 5.07 6.1C3.6 6.82 2.22 7.78 1 9l1.99 2c1.24-1.24 2.67-2.16 4.2-2.77l2.24 2.24A9.684 9.684 0 0 0 5 13v.01L6.99 15a7.042 7.042 0 0 1 4.92-2.06L18.98 20l1.27-1.26L3.29 1.79 2 3.05zM9 17l3 3 3-3a4.237 4.237 0 0 0-6 0z" />
  </svg>
);
const CheckIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" style={ICON}><path d="M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" /></svg>
);

/**
 * The "No network connection" popup. It shows on every screen while the device is offline and turns into a short
 * "Back online" when the connection returns. It never blocks a tap. (The loading screens show <OfflineNote /> instead.)
 */
export default function NetworkStatus() {
  useStyles([networkCss]);
  const online = useNetwork();
  const [back, setBack] = useState(false);
  const wasOffline = useRef(false);

  useEffect(() => {
    if (!online) { wasOffline.current = true; setBack(false); return undefined; }
    if (!wasOffline.current) return undefined;
    wasOffline.current = false;
    setBack(true);
    const t = setTimeout(() => setBack(false), 2600);
    return () => clearTimeout(t);
  }, [online]);

  if (online && !back) return null;
  return (
    <div className={`lk-net ${online ? 'ok' : 'off'}`} role="status" aria-live="polite">
      <span className="lk-net-ic">{online ? <CheckIcon /> : <WifiOffIcon />}</span>
      <span className="lk-net-tx">
        <strong>{online ? 'Back online' : 'No network connection'}</strong>
        {!online && <small>Check your connection. LINKA will reconnect on its own.</small>}
      </span>
    </div>
  );
}

/** The offline indicator for a loading screen: renders nothing while there is a connection. */
export function OfflineNote({ float = false, detail }) {
  const online = useNetwork();
  if (online) return null;
  return (
    <div className={`lk-offnote${float ? ' float' : ''}`} role="status" aria-live="polite">
      <span className="lk-net-ic"><WifiOffIcon size={20} /></span>
      <span>No network connection{detail && <small>{detail}</small>}</span>
    </div>
  );
}
