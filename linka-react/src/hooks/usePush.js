import { useCallback, useEffect, useState } from 'react';
import { currentSubscription, disablePush, enablePush, needsInstall, pushPermission, pushSupported, pushUnavailableReason } from '../lib/push';

/**
 * The state of push notifications on this device, for the Home prompt and the Settings switch.
 *   supported   this browser can get them and the site is set up for it (otherwise show nothing)
 *   permission  'default' (never asked) | 'granted' | 'denied' (blocked in the browser's settings)
 *   on          allowed AND this device is registered
 */
export function usePush() {
  const supported = pushSupported();
  const [permission, setPermission] = useState(pushPermission);
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    setPermission(pushPermission());
    if (!supported) return;
    const sub = await currentSubscription().catch(() => null);
    setOn(Boolean(sub) && pushPermission() === 'granted');
  }, [supported]);

  useEffect(() => {
    refresh();
    window.addEventListener('focus', refresh); // the person may have changed it in the browser's settings
    return () => window.removeEventListener('focus', refresh);
  }, [refresh]);

  const enable = useCallback(async () => {
    setBusy(true);
    const result = await enablePush();
    await refresh();
    setBusy(false);
    return result;
  }, [refresh]);

  const disable = useCallback(async () => {
    setBusy(true);
    await disablePush();
    await refresh();
    setBusy(false);
  }, [refresh]);

  return { supported, installFirst: needsInstall(), reason: pushUnavailableReason(), permission, on, busy, enable, disable };
}
