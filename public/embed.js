/* تضمين سُفرة سلام: <div data-salam-iftar="https://donate.example.org"></div><script src="https://donate.example.org/embed.js" async></script> */
(function () {
  document.querySelectorAll('[data-salam-iftar]').forEach(function (el) {
    if (el.dataset.ready) return;
    el.dataset.ready = '1';
    var origin = new URL(el.getAttribute('data-salam-iftar')).origin;
    var q = new URLSearchParams({ origin: location.origin });
    if (el.dataset.campaign) q.set('campaign', el.dataset.campaign);
    ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'].forEach(function (k) {
      var v = new URLSearchParams(location.search).get(k); if (v) q.set(k, v);
    });
    var f = document.createElement('iframe');
    f.src = origin + '/iftar/embed?' + q; f.title = 'سُفرة سلام لإفطار الصائمين';
    f.style.cssText = 'width:100%;border:0;height:1400px;display:block';
    el.appendChild(f);
    var a = document.createElement('a');
    a.href = origin + '/iftar?' + q; a.textContent = 'افتح السُّفرة في صفحة مستقلة'; a.target = '_top';
    el.appendChild(a);
    addEventListener('message', function (e) {
      if (e.origin !== origin || e.source !== f.contentWindow || !e.data || e.data.type !== 'salam-iftar:height') return;
      var h = Number(e.data.height); if (h > 200 && h < 8000) f.style.height = h + 'px';
    });
  });
})();
