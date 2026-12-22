(function () {
  try {
    var p = localStorage.getItem('bc.theme') || 'dark';
    var light = p === 'light' || (p === 'system' && matchMedia('(prefers-color-scheme: light)').matches);
    document.documentElement.setAttribute('data-theme', light ? 'light' : 'dark');
  } catch (e) {}
})();
