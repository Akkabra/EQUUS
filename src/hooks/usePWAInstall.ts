import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface Window {
    __equusInstallPrompt?: BeforeInstallPromptEvent | null;
    __equusAppInstalled?: boolean;
  }
}

let globalDeferredPrompt: BeforeInstallPromptEvent | null = null;
let globalIsInstalled = false;
const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach((listener) => listener());
}

function checkStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  const mediaQuery = window.matchMedia('(display-mode: standalone)');
  return (
    mediaQuery.matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

if (typeof window !== 'undefined') {
  globalDeferredPrompt = window.__equusInstallPrompt ?? null;
  globalIsInstalled = Boolean(window.__equusAppInstalled) || checkStandaloneMode();

  const onPromptReady = () => {
    globalDeferredPrompt = window.__equusInstallPrompt ?? null;
    notifyListeners();
  };

  window.addEventListener('equus:install-prompt-ready', onPromptReady);

  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    const promptEvt = e as BeforeInstallPromptEvent;
    window.__equusInstallPrompt = promptEvt;
    globalDeferredPrompt = promptEvt;
    notifyListeners();
  });

  const onAppInstalled = () => {
    window.__equusInstallPrompt = null;
    window.__equusAppInstalled = true;
    globalIsInstalled = true;
    globalDeferredPrompt = null;
    notifyListeners();
  };

  window.addEventListener('equus:app-installed', onAppInstalled);
  window.addEventListener('appinstalled', onAppInstalled);
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    () => globalDeferredPrompt ?? (typeof window !== 'undefined' ? window.__equusInstallPrompt ?? null : null)
  );
  const [isInstalled, setIsInstalled] = useState<boolean>(
    () => globalIsInstalled || checkStandaloneMode()
  );
  const [isIOS, setIsIOS] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);
  const [isInIframe, setIsInIframe] = useState(false);

  useEffect(() => {
    const syncState = () => {
      if (window.__equusInstallPrompt && !globalDeferredPrompt) {
        globalDeferredPrompt = window.__equusInstallPrompt;
      }
      if (window.__equusAppInstalled) {
        globalIsInstalled = true;
      }
      setDeferredPrompt(globalDeferredPrompt);
      setIsInstalled(globalIsInstalled || checkStandaloneMode());
    };

    listeners.add(syncState);
    syncState();

    const ua = window.navigator.userAgent.toLowerCase();
    const isAppleMobile =
      /iphone|ipad|ipod/.test(ua) ||
      (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
    setIsIOS(isAppleMobile);
    setIsAndroid(/android/.test(ua));

    try {
      setIsInIframe(window.self !== window.top);
    } catch {
      setIsInIframe(true);
    }

    const mediaQuery = window.matchMedia('(display-mode: standalone)');
    const handleDisplayModeChange = () => {
      globalIsInstalled = checkStandaloneMode();
      syncState();
    };

    mediaQuery.addEventListener?.('change', handleDisplayModeChange);

    return () => {
      listeners.delete(syncState);
      mediaQuery.removeEventListener?.('change', handleDisplayModeChange);
    };
  }, []);

  const install = async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    const promptEvent =
      deferredPrompt ??
      (typeof window !== 'undefined' ? window.__equusInstallPrompt ?? null : null);
    if (!promptEvent) return 'unavailable';

    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      globalDeferredPrompt = null;
      if (typeof window !== 'undefined') {
        window.__equusInstallPrompt = null;
      }
      if (outcome === 'accepted') {
        globalIsInstalled = true;
        if (typeof window !== 'undefined') {
          window.__equusAppInstalled = true;
        }
      }
      notifyListeners();
      return outcome;
    } catch {
      globalDeferredPrompt = null;
      if (typeof window !== 'undefined') {
        window.__equusInstallPrompt = null;
      }
      notifyListeners();
      return 'unavailable';
    }
  };

  return {
    isInstallable: !!deferredPrompt,
    isInstalled,
    isIOS,
    isAndroid,
    isInIframe,
    install,
  };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const on = () => setIsOnline(true);
    const off = () => setIsOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  return isOnline;
}
