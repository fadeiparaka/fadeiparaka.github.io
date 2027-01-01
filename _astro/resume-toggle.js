(function(){
  var btns = document.querySelectorAll('.resume__trigger[data-resume-toggle]');
  for (var i = 0; i < btns.length; i++) {
    (function(btn){
      // all resume tabs start closed, whatever the markup carried
      var start = btn.closest('.resume__job');
      if (start && start.classList.contains('is-open')) {
        start.classList.remove('is-open');
        btn.setAttribute('aria-expanded', 'false');
      }
      btn.addEventListener('click', function(){
        var job = btn.closest('.resume__job');
        if (!job) return;
        var open = job.classList.toggle('is-open');
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
    })(btns[i]);
  }
})();