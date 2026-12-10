import type { ResolvedTheme, ThemePreference } from '@routine/core';

export const THEME_META_COLOR: Record<ResolvedTheme, string> = {
  clarity: '#EEF1F5',
  midnight: '#070910',
};

export function resolveTheme(pref: ThemePreference): ResolvedTheme {
  if (pref === 'light') return 'clarity';
  if (pref === 'dark') return 'midnight';
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'midnight' : 'clarity';
  }
  return 'clarity';
}

export function applyThemeToDocument(pref: ThemePreference, scriptFontSize: 15 | 17 | 19 = 17): ResolvedTheme {
  const resolved = resolveTheme(pref);
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', resolved);
    document.documentElement.style.setProperty('--font-script-size', `${scriptFontSize}px`);
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'theme-color';
      document.head.appendChild(meta);
    }
    meta.content = THEME_META_COLOR[resolved];
  }
  return resolved;
}
