'use strict';
/*
 * Owlz Corner is a dark-theme-only storefront.
 * Apply this synchronously on every page that includes theme.js,
 * including admin pages, and ignore any previously saved light preference.
 */
(function () {
  const root = document.documentElement;
  root.dataset.theme = 'dark';
  root.style.colorScheme = 'dark';

  const hideControls = document.createElement('style');
  hideControls.textContent = '[data-theme-toggle], .theme-toggle, .admin-theme-toggle { display:none !important; }';
  document.head.appendChild(hideControls);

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