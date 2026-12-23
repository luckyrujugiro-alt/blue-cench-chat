(function () {
  try {
    var p = localStorage.getItem('bc.theme') || 'dark';
    var hr = new Date().getHours(), light = p === 'light' || (p === 'clock' && hr >= 7 && hr < 19) || (p === 'system' && matchMedia('(prefers-color-scheme: light)').matches);
    document.documentElement.setAttribute('data-theme', light ? 'light' : 'dark');
  } catch (e) {}
})();
