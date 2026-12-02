(() => {
  const dialog = document.getElementById('site-update');
  if (!dialog) return;
  function showUpdate() {
    if (typeof dialog.showModal === 'function') {
      dialog.addEventListener('cancel', event => event.preventDefault());
      dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
      dialog.setAttribute('role', 'dialog');
    }
  }
  const launch = document.getElementById('club-launch');
  if (launch) launch.addEventListener('club-launch-end', showUpdate, {once: true});
  else showUpdate();
})();
