import { useEffect, useState } from 'react';

const read = () => typeof navigator === 'undefined' || navigator.onLine !== false;

/** true while the device has a network connection, false when the browser says it is offline. */
export function useNetwork() {
  const [online, setOnline] = useState(read);
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    setOnline(read());
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);
  return online;
}
