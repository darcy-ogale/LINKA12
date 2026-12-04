import { useLayoutEffect } from 'react';

/**
 * The original LINKA design is made of per-page stylesheets that are not meant
 * to be loaded together. This hook attaches the stylesheets a page needs (in
 * order) while that page is mounted and removes them on unmount, so every page
 * renders with exactly the same cascade it had as a standalone HTML file.
 */
export function useStyles(sheets) {
  useLayoutEffect(() => {
    const nodes = sheets.map((css) => {
      const el = document.createElement('style');
      el.setAttribute('data-linka-page-style', '');
      el.textContent = css;
      document.head.appendChild(el);
      return el;
    });
    return () => nodes.forEach((n) => n.remove());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, sheets);
}

/** Add classes to <body> while mounted (e.g. "fb" for the section pages). */
export function useBodyClass(...classes) {
  useLayoutEffect(() => {
    const list = classes.filter(Boolean);
    list.forEach((c) => document.body.classList.add(c));
    return () => list.forEach((c) => document.body.classList.remove(c));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, classes);
}
