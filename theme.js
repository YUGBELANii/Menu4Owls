'use strict';
/*
 * Owlz Corner is a dark-theme-only storefront.
 * This applies before paint on every page that includes theme.js,
 * including admin pages. Saved light-theme preferences are ignored.
 */
(function () {
  const root = document.documentElement;
  root.dataset.theme = 'dark';
  root.style.colorScheme = 'dark';

  try { localStorage.setItem('owlz-theme', 'dark'); } catch (_) {}

  function removeThemeControls() {
    document.querySelectorAll('[data-theme-toggle], .theme-toggle, .admin-theme-toggle')
      .forEach(control => control.remove());
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', removeThemeControls, { once: true });
  } else {
    removeThemeControls();
  }
})();