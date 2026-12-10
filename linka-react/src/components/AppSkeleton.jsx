import { useLayoutEffect } from 'react';
import { useBodyClass, useStyles } from '../hooks/useStyles';
import { skeletonCss, skeletonInner, skeletonView } from '../lib/skeleton';
import networkCss from '../styles/network.css?inline';
import { OfflineNote } from './NetworkStatus';

/**
 * What a REFRESHED page shows while the app signs in: the same grey app skeleton index.html already put on screen
 * before any script ran, so the page does not change when React takes over. (A first visit shows the logo screen.)
 * The layout matches the page being opened (Home, Profile, Messages or another page): <html> gets lk-skv-<layout>.
 */
export default function AppSkeleton() {
  useStyles([skeletonCss, networkCss]);
  useBodyClass('lk-booting');
  const view = skeletonView(window.location.pathname);
  useLayoutEffect(() => {
    const h = document.documentElement;
    [...h.classList].filter((c) => c.startsWith('lk-skv-')).forEach((c) => h.classList.remove(c));
    h.classList.add(`lk-skv-${view}`);
  }, [view]);
  return (
    <>
      <div className="lk-sk" role="status" aria-label="Loading LINKA" dangerouslySetInnerHTML={{ __html: skeletonInner }} />
      <OfflineNote float detail="Waiting to reconnect…" />
    </>
  );
}
