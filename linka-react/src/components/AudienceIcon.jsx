/**
 * Who can see a post, as a Facebook-style icon (not an emoji): a globe for public, two people for connections,
 * a padlock for only me. They are solid shapes that take the colour of the text around them.
 */
export const AUDIENCES = [
  { key: 'public', label: 'Public', desc: 'Anyone on or off LINKA' },
  { key: 'connections', label: 'Connections', desc: 'Your connections' },
  { key: 'me', label: 'Only me', desc: 'Only you' },
];

const PATHS = {
  public: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z',
  connections: 'M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z',
  me: 'M7 10V7a5 5 0 0 1 10 0v3h.5a2.5 2.5 0 0 1 2.5 2.5v6a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 18.5v-6A2.5 2.5 0 0 1 6.5 10H7zm2.2 0h5.6V7a2.8 2.8 0 0 0-5.6 0v3z',
};

/** kind: 'public' | 'connections' | 'me'. Draws nothing for anything else. `decorative` when the name is written right beside it. */
export default function AudienceIcon({ kind, size = 14, title, decorative = false }) {
  const d = PATHS[kind];
  if (!d) return null;
  const name = title || AUDIENCES.find((a) => a.key === kind)?.label;
  return (
    <svg className="aud-ico" viewBox="0 0 24 24" width={size} height={size} fill="currentColor" fillRule="evenodd"
      {...(decorative ? { 'aria-hidden': 'true' } : { role: 'img', 'aria-label': name })}
      // inline on purpose: some pages (the profile) style every bare <svg> as a 20px outline icon, which would beat the attributes
      style={{ display: 'inline-block', verticalAlign: '-0.15em', flex: 'none', width: size, height: size, fill: 'currentColor', stroke: 'none' }}>
      {!decorative && <title>{name}</title>}
      <path d={d} />
    </svg>
  );
}
