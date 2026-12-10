// Dedicated sign-in handler for /staff-login (STAFF and ADMIN only)
(function initStaffLogin() {
  const api = window.CanteenApi;
  const CONFIG = window.APP_CONFIG || { brandName: 'DSATM CANTEEN' };
  const brandEl = document.getElementById('staff-brand-title');
  if (brandEl) brandEl.textContent = CONFIG.brandName;
  document.title = `${CONFIG.brandName} — Staff & Admin Portal`;

  const form = document.getElementById('staff-login-form');
  const errBox = document.getElementById('staff-error');
  const submitBtn = document.getElementById('staff-submit-btn');

  function showError(msg) {
    errBox.textContent = msg;
    errBox.classList.remove('hidden');
  }

  // If already signed in as STAFF or ADMIN, go straight to portal
  (async function checkExisting() {
    if (!api.getToken()) return;
    try {
      const data = await api.me();
      if (data.user && (data.user.role === 'STAFF' || data.user.role === 'ADMIN')) {
        window.location.href = '/';
      }
    } catch {
      api.setToken('');
    }
  })();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errBox.classList.add('hidden');
    submitBtn.disabled = true;

    try {
      const identifier = document.getElementById('staff-identifier').value.trim();
      const password = document.getElementById('staff-password').value;
      const data = await api.staffLogin(identifier, password);
      api.setToken(data.token);
      window.location.href = '/';
    } catch (err) {
      showError(err.message);
      submitBtn.disabled = false;
    }
  });
})();
