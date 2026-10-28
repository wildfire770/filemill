// Set the theme before first paint so there's no flash. app.js keeps it in sync afterwards.
// A file rather than an inline script, so the Content-Security-Policy can forbid inline scripts (FM-114).
(function () {
  var t = null;
  try { t = localStorage.getItem('filemill-theme'); } catch (e) {}
  if (t !== 'light' && t !== 'dark') t = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', t);
})();
