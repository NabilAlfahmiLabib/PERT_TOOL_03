/* Opening splash: shows branding on load; auto-closes, or click / any key to skip. */
(function () {
  var el = document.getElementById("splash"); if (!el) return;
  var done = false, DURATION = 2800;
  function close() { if (done) return; done = true; el.classList.add("out"); setTimeout(function () { el.remove(); }, 600); }
  el.addEventListener("click", close);
  document.addEventListener("keydown", close, { once: true });
  setTimeout(close, DURATION);
})();
