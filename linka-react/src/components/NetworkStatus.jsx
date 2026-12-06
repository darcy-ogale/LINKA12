import { useEffect, useRef, useState } from 'react';
import { useNetwork } from '../hooks/useNetwork';
import { useStyles } from '../hooks/useStyles';
import { NETWORK_EVENT } from '../lib/network';
import networkCss from '../styles/network.css?inline';

/** Icons carry their own size / colour inline: page-wide `svg {}` rules would otherwise restyle them. */
const ICON = { display: 'block', fill: 'currentColor', stroke: 'none' };
export const WifiOffIcon = ({ size = 20 }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" style={{ ...ICON, width: size, height: size }}>
    <path d="M22.99 9C19.15 5.16 13.8 3.76 8.84 4.78l2.52 2.52c3.47-.17 6.99 1.05 9.63 3.7l2-2zm-4 4a9.793 9.793 0 0 0-4.49-2.56l3.53 3.53.96-.97zM2 3.05 5.07 6.1C3.6 6.82 2.22 7.78 1 9l1.99 2c1.24-1.24 2.67-2.16 4.2-2.77l2.24 2.24A9.684 9.684 0 0 0 5 13v.01L6.99 15a7.042 7.042 0 0 1 4.92-2.06L18.98 20l1.27-1.26L3.29 1.79 2 3.05zM9 17l3 3 3-3a4.237 4.237 0 0 0-6 0z" />
  </svg>
);
const CheckIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" style={{ ...ICON, width: 18, height: 18 }}><path d="M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" /></svg>
);

/**
 * The network popup, in Facebook's calm style (a plain dark pill, nothing red). It floats on every screen, never blocks a tap:
 *   - "No network connection" while the device is offline;
 *   - "Can't connect right now" for a few seconds after something fails to reach the server (a failed sign-in, say),
 *     asked for with reportNetworkProblem() from lib/network.js, so no error text is written into a form;
 *   - "Back online" for a moment when the connection returns.
 * (The loading screens show <OfflineNote /> instead.)
 */
export default function NetworkStatus() {
  useStyles([networkCss]);
  const online = useNetwork();
  const [back, setBack] = useState(false);
  const [trouble, setTrouble] = useState(false);
  const wasOffline = useRef(false);

  useEffect(() => {
    if (!online) { wasOffline.current = true; setBack(false); return undefined; }
    if (!wasOffline.current) return undefined;
    wasOffline.current = false;
    setBack(true);
    const t = setTimeout(() => setBack(false), 2600);
    return () => clearTimeout(t);
  }, [online]);

  useEffect(() => {
    let t = 0;
    const on = () => { setTrouble(true); clearTimeout(t); t = setTimeout(() => setTrouble(false), 4500); };
    window.addEventListener(NETWORK_EVENT, on);
    return () => { window.removeEventListener(NETWORK_EVENT, on); clearTimeout(t); };
  }, []);

  let mode = null;
  if (!online) mode = 'off';
  else if (trouble) mode = 'trouble';
  else if (back) mode = 'ok';
  if (!mode) return null;

  const text = {
    off: ['No network connection', "We'll reconnect as soon as you're back online."],
    trouble: ["Can't connect right now", 'Check your connection and try again.'],
    ok: ['Back online'],
  }[mode];
  return (
    <div className={`lk-net ${mode}`} role="status" aria-live="polite">
      <span className="lk-net-ic">{mode === 'ok' ? <CheckIcon /> : <WifiOffIcon size={18} />}</span>
      <span className="lk-net-tx">
        <strong>{text[0]}</strong>
        {text[1] && <small>{text[1]}</small>}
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
