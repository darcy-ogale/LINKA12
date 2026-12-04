import { useState } from 'react';

const EYE_OFF = (
  <>
    <path d="M3 3L21 21" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    <path d="M10.58 10.59 A2 2 0 0 0 13.41 13.42" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    <path d="M9.88 5.09 C10.56 4.89 11.27 4.8 12 4.8 C18.5 4.8 22 12 22 12 C21.34 13.35 20.4 14.58 19.25 15.6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    <path d="M6.61 6.61 C3.78 8.35 2 12 2 12 C2 12 5.5 19.2 12 19.2 C13.44 19.2 14.78 18.9 15.99 18.38" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </>
);
const EYE_ON = (
  <>
    <path d="M2 12C2 12 5.5 5 12 5C18.5 5 22 12 22 12C22 12 18.5 19 12 19C5.5 19 2 12 2 12Z" stroke="currentColor" strokeWidth="1.8" />
    <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.8" />
  </>
);

const LOCK = (
  <svg className="input-icon" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect x="4" y="10" width="16" height="11" rx="2" stroke="currentColor" strokeWidth="1.8" />
    <path d="M8 10V7C8 4.79 9.79 3 12 3C14.21 3 16 4.79 16 7V10" stroke="currentColor" strokeWidth="1.8" />
  </svg>
);

export const MailIcon = (
  <svg className="input-icon" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M4 6H20C21.1 6 22 6.9 22 8V16C22 17.1 21.1 18 20 18H4C2.9 18 2 17.1 2 16V8C2 6.9 2.9 6 4 6Z" stroke="currentColor" strokeWidth="1.8" />
    <path d="M22 8L12 13L2 8" stroke="currentColor" strokeWidth="1.8" />
  </svg>
);

/** Password input with the original lock icon + show/hide eye. */
export default function PasswordField({ id, value, onChange, placeholder = 'Password', autoComplete = 'current-password', eyeClass = '' }) {
  const [show, setShow] = useState(false);
  return (
    <div className="input-wrapper">
      {LOCK}
      <input type={show ? 'text' : 'password'} id={id} value={value} onChange={onChange} placeholder={placeholder} autoComplete={autoComplete} required />
      <button type="button" className={`password-toggle ${eyeClass}`} aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow((s) => !s)}>
        <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">{show ? EYE_ON : EYE_OFF}</svg>
      </button>
    </div>
  );
}
