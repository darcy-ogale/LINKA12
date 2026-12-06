/** Is this error "the request never reached the server" (no signal, DNS, offline), as opposed to a refusal like a wrong password? */
export function isNetworkError(error) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const m = `${error?.name || ''} ${error?.message || ''}`;
  return /failed to fetch|networkerror|network request failed|load failed|fetch failed|err_internet|err_network|AuthRetryableFetchError/i.test(m);
}

export const NETWORK_EVENT = 'linka:network-problem';

/** Ask the floating "can't connect" popup (components/NetworkStatus.jsx) to show, instead of writing an error into a form. */
export function reportNetworkProblem() {
  window.dispatchEvent(new CustomEvent(NETWORK_EVENT));
}
