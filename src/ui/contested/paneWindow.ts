/**
 * A separate browser window holding one comparison pane. It is a blank page of
 * this site, filled by a React portal: the pane keeps running in the app that
 * opened it, so selection and word links need no syncing between windows, and the
 * service worker has no second page to serve.
 */
export interface PaneWindow {
  win: Window;
  /** The element in the new window that the pane is rendered into. */
  host: HTMLElement;
}

/** The app's styles as text, so the new window needs no download (offline too). */
function copyStyles(from: Document, to: Document): void {
  for (const sheet of Array.from(from.styleSheets)) {
    const owner = sheet.ownerNode as Element | null;
    let copy: HTMLElement;
    try {
      copy = to.createElement('style');
      copy.textContent = Array.from(sheet.cssRules, (rule) => rule.cssText).join('\n');
    } catch {
      // Another site's sheet does not show its rules.
      if (!sheet.href) continue;
      copy = to.createElement('link');
      copy.setAttribute('rel', 'stylesheet');
      copy.setAttribute('href', sheet.href);
    }
    const media = owner?.getAttribute('media');
    if (media) copy.setAttribute('media', media);
    to.head.appendChild(copy);
  }
}

/** Open a window for a pane, or return null when the browser refuses. Call it from a click. */
export function openPaneWindow(title: string, width: number, height: number): PaneWindow | null {
  let win: Window | null = null;
  try {
    win = window.open('', '', `popup,width=${Math.round(width)},height=${Math.round(height)}`);
    if (!win || win.closed) return null;
    const page = win.document;
    page.documentElement.lang = document.documentElement.lang;
    page.title = title;
    copyStyles(document, page);
    const host = page.createElement('div');
    host.className = 'vc-window';
    page.body.appendChild(host);
    // The app listens for Escape on its own window only.
    win.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    return { win, host };
  } catch {
    win?.close();
    return null;
  }
}

/** False once the window was closed, reloaded or sent to another page. */
export function isPaneWindowOpen({ win, host }: PaneWindow): boolean {
  try {
    return !win.closed && win.document === host.ownerDocument;
  } catch {
    return false;
  }
}
