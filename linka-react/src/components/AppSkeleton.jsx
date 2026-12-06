import { useBodyClass, useStyles } from '../hooks/useStyles';
import { skeletonCss, skeletonInner } from '../lib/skeleton';
import networkCss from '../styles/network.css?inline';
import { OfflineNote } from './NetworkStatus';

/**
 * What a REFRESHED page shows while the app signs in: the same grey app skeleton index.html already put on screen
 * before any script ran, so the page does not change when React takes over. (A first visit shows the logo screen.)
 */
export default function AppSkeleton() {
  useStyles([skeletonCss, networkCss]);
  useBodyClass('lk-booting');
  return (
    <>
      <div className="lk-sk" role="status" aria-label="Loading LINKA" dangerouslySetInnerHTML={{ __html: skeletonInner }} />
      <OfflineNote float detail="Waiting to reconnect…" />
    </>
  );
}
