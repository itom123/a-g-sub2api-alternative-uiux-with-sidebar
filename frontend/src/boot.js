// Runs before the first paint, before the app: see index.html. A classic script, so it may import nothing.
(function () {
  try {
    var root = document.documentElement
    var theme = localStorage.getItem('theme')
    if (theme === 'dark' || (!theme && window.matchMedia('(prefers-color-scheme: dark)').matches)) root.classList.add('dark')
    var signedIn = !!localStorage.getItem('auth_token')
    var appPage = /^\/(dashboard|keys|usage|admin|connections|glaud|subscriptions?|purchase|orders|redeem|affiliate|profile|available-channels|monitor|settings|batch-image|telegram)(\/|$)/.test(location.pathname)
    if (signedIn && appPage) root.classList.add('ag-boot-shell')
    if (localStorage.getItem('ag_sidebar') === 'closed') root.classList.add('ag-boot-closed')
  } catch (e) { /* storage blocked: plain paper */ }
})()
