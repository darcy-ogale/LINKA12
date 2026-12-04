/** Friendly empty / error / loading messages that fit every page. */
export function EmptyState({ icon, title, children, className = '' }) {
  return (
    <div className={`lk-empty ${className}`}>
      {icon && <div className="lk-empty-ic">{icon}</div>}
      <h3>{title}</h3>
      {children && <p>{children}</p>}
    </div>
  );
}

export function Loading({ label = 'Loading…' }) {
  return <div className="lk-loading" role="status"><i className="lk-spin" /> {label}</div>;
}

export function ErrorBox({ error, onRetry }) {
  return (
    <div className="lk-error" role="alert">
      <b>Something went wrong.</b> <span>{error?.message || String(error)}</span>
      {onRetry && <button type="button" onClick={() => onRetry()}>Try again</button>}
    </div>
  );
}
