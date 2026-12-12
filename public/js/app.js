// DSATM CANTEEN Frontend Application
(function initApp() {
  const api = window.CanteenApi;
  const CONFIG = window.APP_CONFIG || {
    brandName: 'DSATM CANTEEN',
    tagline: 'Fresh Campus Food & Express Pickup',
    location: 'DSATM Campus · Food Court',
    timings: 'Mon–Sat · 8:00 AM – 6:00 PM',
    paymentLabels: {
      UPI: 'Pay at counter - UPI',
      COUNTER: 'Pay at counter - Cash',
    },
    quotes: ['Good food brings the whole campus together.'],
  };

  const SPLASH_SESSION_KEY = 'dsatm_canteen_splash_seen';
  const THEME_KEY = 'dsatm_canteen_theme';

  const state = {
    user: null,
    activeTab: 'home',
    isLoading: false,
    quoteIndex: 0,
    healthCounts: null,
    spunItem: null,
    knownReadyOrderIds: new Set(),
    readyOrderBaselineLoaded: false,
    pushSupported: false,
    pushSubscribed: false,
    pushBusy: false,
    swRegistration: null,
    menuItems: [],
    allMenuItems: [],
    categories: [],
    selectedCategory: 'All',
    searchQuery: '',
    availableOnly: false,
    vegOnly: false,
    sortBy: '',
    cart: {}, // { [menuItemId]: { item, quantity } }
    myOrders: [],
    publicQueue: [],
    publicQueueSummary: null,
    staffQueue: [],
    staffStatusFilter: 'ACTIVE',
    manageMenuItems: [],
    adminSummary: null,
    adminUsers: [],
    feedbackList: [],
    editingMenuItemId: null,
    pollTimer: null,
  };

  // DOM references
  const confettiLayer = document.getElementById('confetti-layer');
  const sessionSplash = document.getElementById('session-splash');
  const splashBrand = document.getElementById('splash-brand');
  const splashQuote = document.getElementById('splash-quote');
  const splashStartBtn = document.getElementById('splash-start-btn');
  const brandHomeBtn = document.getElementById('brand-home-btn');
  const headerBrandName = document.getElementById('header-brand-name');
  const headerBrandSub = document.getElementById('header-brand-sub');
  const openStatusBadge = document.getElementById('open-status-badge');
  const locationChipText = document.getElementById('location-chip-text');
  const topSearchInput = document.getElementById('top-search-input');
  const topSearchWrap = topSearchInput ? topSearchInput.closest('.topbar-search-wrap') : null;
  const themeToggleBtn = document.getElementById('theme-toggle-btn');
  const themeIcon = document.getElementById('theme-icon');
  const topCartBtn = document.getElementById('top-cart-btn');
  const topCartBadge = document.getElementById('top-cart-badge');
  const healthPill = document.getElementById('health-pill');
  const healthPillText = document.getElementById('health-pill-text');
  const userChip = document.getElementById('user-chip');
  const changePwBtn = document.getElementById('change-pw-btn');
  const authToggleBtn = document.getElementById('auth-toggle-btn');
  const authPanel = document.getElementById('auth-panel');
  const authCloseBtn = document.getElementById('auth-close-btn');
  const modeLoginBtn = document.getElementById('mode-login-btn');
  const modeRegisterBtn = document.getElementById('mode-register-btn');
  const loginForm = document.getElementById('login-form');
  const registerForm = document.getElementById('register-form');
  const navTabs = document.getElementById('nav-tabs');
  const viewRoot = document.getElementById('view-root');
  const toastBanner = document.getElementById('toast-banner');

  const floatingCartBtn = document.getElementById('floating-cart-btn');
  const floatingCartText = document.getElementById('floating-cart-text');
  const mobileBottomNav = document.getElementById('mobile-bottom-nav');
  const readyAlertModal = document.getElementById('ready-alert-modal');
  const readyAlertBody = document.getElementById('ready-alert-body');
  const readyAlertCloseBtn = document.getElementById('ready-alert-close-btn');
  const readyAlertOkBtn = document.getElementById('ready-alert-ok-btn');
  const readyAlertOrdersBtn = document.getElementById('ready-alert-orders-btn');

  const checkoutModal = document.getElementById('checkout-modal');
  const checkoutCloseBtn = document.getElementById('checkout-close-btn');
  const checkoutItemsList = document.getElementById('checkout-items-list');
  const checkoutSubtotal = document.getElementById('checkout-subtotal');
  const checkoutStudentInfo = document.getElementById('checkout-student-info');
  const checkoutUserName = document.getElementById('checkout-user-name');
  const checkoutUserPhone = document.getElementById('checkout-user-phone');
  const checkoutForm = document.getElementById('checkout-form');
  const checkoutOrderType = document.getElementById('checkout-order-type');
  const pickupTimeWrap = document.getElementById('pickup-time-wrap');
  const checkoutPickupTime = document.getElementById('checkout-pickup-time');
  const checkoutPaymentMode = document.getElementById('checkout-payment-mode');

  const reviewsModal = document.getElementById('reviews-modal');
  const reviewsCloseBtn = document.getElementById('reviews-close-btn');
  const reviewsHeading = document.getElementById('reviews-heading');
  const reviewsBody = document.getElementById('reviews-body');

  const receiptModal = document.getElementById('receipt-modal');
  const receiptCloseBtn = document.getElementById('receipt-close-btn');
  const receiptBody = document.getElementById('receipt-body');
  const printReceiptBtn = document.getElementById('print-receipt-btn');

  const passwordModal = document.getElementById('password-modal');
  const passwordCloseBtn = document.getElementById('password-close-btn');
  const accountProfileLine = document.getElementById('account-profile-line');
  const changePasswordForm = document.getElementById('change-password-form');

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatMoney(amount) {
    const num = Number(amount || 0);
    return `₹${Number.isInteger(num) ? num : num.toFixed(2)}`;
  }

  function formatPaymentLabel(mode) {
    return (CONFIG.paymentLabels && CONFIG.paymentLabels[mode]) || mode;
  }

  // Global onerror handler for missing/broken food photos -> shows colourful emoji fallback
  window.__dishImgError = function handleDishImgError(imgEl) {
    imgEl.classList.add('hidden');
    const fallbackEl = imgEl.nextElementSibling;
    if (fallbackEl) fallbackEl.classList.remove('hidden');
  };

  function getDishEmoji(item) {
    const name = String(item?.name || '').toLowerCase();
    const cat = String(item?.category || '').toLowerCase();
    if (name.includes('coffee') || name.includes('chai') || name.includes('tea')) return '☕';
    if (name.includes('dosa') || name.includes('idli')) return '🥞';
    if (name.includes('samosa') || name.includes('puff')) return '🥟';
    if (name.includes('sandwich')) return '🥪';
    if (name.includes('rice') || name.includes('thali') || name.includes('rajma')) return '🍛';
    if (name.includes('poha')) return '🍲';
    if (cat === 'beverages') return '🥤';
    if (cat === 'snacks') return '🍟';
    if (cat === 'breakfast') return '🍽️';
    return '🍛';
  }

  function getFallbackVariantClass(category) {
    const cat = String(category || '').toLowerCase();
    if (cat === 'breakfast') return 'dish-fallback-breakfast';
    if (cat === 'meals') return 'dish-fallback-meals';
    if (cat === 'snacks') return 'dish-fallback-snacks';
    if (cat === 'beverages') return 'dish-fallback-beverages';
    return 'dish-fallback-default';
  }

  function renderPlateMedia(item, { soldOut = false, sticker = '' } = {}) {
    const imgUrl = String(item?.image_url || '').trim();
    const emoji = getDishEmoji(item);
    const hasUrl = Boolean(imgUrl);

    const imgHtml = hasUrl
      ? `<img class="dish-photo" src="${escapeHtml(imgUrl)}" alt="${escapeHtml(item.name)}" loading="lazy" onerror="window.__dishImgError(this)" />`
      : '';

    const soldOutOverlay = soldOut
      ? '<div class="sold-out-overlay">Sold out</div>'
      : '';

    let stickerHtml = '';
    if (sticker) {
      const cls =
        sticker === 'Hot Deal'
          ? 'sticker-hot'
          : sticker === 'New'
            ? 'sticker-new'
            : 'sticker-bestseller';
      stickerHtml = `<span class="sticker-badge ${cls}">${escapeHtml(sticker)}</span>`;
    }

    return `${stickerHtml}<div class="plate-wrap ${soldOut ? 'is-sold-out' : ''}">
      ${imgHtml}
      <div class="dish-fallback ${hasUrl ? 'hidden' : ''}">
        <span class="dish-emoji" aria-hidden="true">${emoji}</span>
      </div>
      ${soldOutOverlay}
    </div>`;
  }

  function launchConfetti() {
    if (!confettiLayer) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    const colors = ['#5b2bd1', '#ff3d7f', '#ffb300', '#12c2a0', '#35b6ff'];
    for (let i = 0; i < 32; i += 1) {
      const piece = document.createElement('span');
      piece.className = 'confetti-piece';
      piece.style.left = `${Math.random() * 100}%`;
      piece.style.background = colors[i % colors.length];
      piece.style.animationDelay = `${(Math.random() * 0.35).toFixed(2)}s`;
      confettiLayer.appendChild(piece);
      setTimeout(() => piece.remove(), 2200);
    }
  }

  function playReadyChime() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const notes = [587.33, 880, 1174.66];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.value = freq;
        const start = ctx.currentTime + idx * 0.11;
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(0.18, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.3);
      });
    } catch {
      // Ignore audio autoplay blocks cleanly
    }
  }

  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; i += 1) {
      outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
  }

  async function initPushSupport() {
    state.pushSupported =
      'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    if (!state.pushSupported) return;
    try {
      state.swRegistration = await navigator.serviceWorker.register('/sw.js');
    } catch {
      state.pushSupported = false;
    }
  }

  async function syncPushSubscriptionState() {
    if (!state.user || state.user.role !== 'STUDENT') {
      state.pushSubscribed = false;
      return;
    }
    try {
      if (state.swRegistration && Notification.permission === 'granted') {
        const sub = await state.swRegistration.pushManager.getSubscription();
        if (sub) {
          await api.subscribePush(sub.toJSON ? sub.toJSON() : sub).catch(() => {});
          state.pushSubscribed = true;
          return;
        }
      }
      const status = await api.getPushStatus().catch(() => ({ subscribed: false }));
      state.pushSubscribed = Boolean(status.subscribed);
    } catch {
      state.pushSubscribed = false;
    }
  }

  async function enableMobilePushAlerts() {
    if (!state.user || state.user.role !== 'STUDENT') {
      showToast('Sign in as a Student to enable pickup alerts', true);
      return;
    }
    if (!state.pushSupported || !state.swRegistration) {
      showToast('Push notifications are not supported in this browser.', true);
      return;
    }

    state.pushBusy = true;
    renderActiveTab();
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        showToast('Please allow notifications in browser settings to receive ready alerts.', true);
        return;
      }

      const { publicKey } = await api.getVapidPublicKey();
      let sub = await state.swRegistration.pushManager.getSubscription();
      if (!sub) {
        sub = await state.swRegistration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        });
      }
      await api.subscribePush(sub.toJSON ? sub.toJSON() : sub);
      state.pushSubscribed = true;
      playReadyChime();
      showToast('Mobile Ready Alerts enabled!');
    } catch (err) {
      showToast(err.message || 'Could not enable mobile push alerts', true);
    } finally {
      state.pushBusy = false;
      renderActiveTab();
    }
  }

  function showReadyAlertPopup(order) {
    if (!readyAlertModal || !readyAlertBody || !order) return;
    const itemSummary = (order.items || [])
      .map((i) => `${i.item_name} × ${i.quantity}`)
      .join(', ');
    readyAlertBody.innerHTML = `
      <h2 id="ready-alert-heading">Your Food Is Ready!</h2>
      <div class="ready-token-pill">${escapeHtml(order.order_number)}</div>
      <p style="font-weight:700;">Please collect your order from the DSATM CANTEEN counter.</p>
      ${itemSummary ? `<p class="muted" style="margin-top:0.35rem;">${escapeHtml(itemSummary)}</p>` : ''}
    `;
    readyAlertModal.classList.remove('hidden');
  }

  function checkStudentReadyOrders(orders, allowAlerts = true) {
    if (!Array.isArray(orders)) return;
    const prevReady = state.knownReadyOrderIds;
    const newlyReady = orders.filter((o) => o.status === 'READY' && !prevReady.has(o.id));
    orders.forEach((o) => {
      if (o.status === 'READY') prevReady.add(o.id);
    });

    if (!state.readyOrderBaselineLoaded) {
      state.readyOrderBaselineLoaded = true;
      return;
    }

    if (allowAlerts && newlyReady.length > 0) {
      const firstReady = newlyReady[0];
      launchConfetti();
      playReadyChime();
      showToast(`Order ${firstReady.order_number} is READY for pickup!`);
      showReadyAlertPopup(firstReady);

      if (
        document.hidden &&
        state.swRegistration &&
        'Notification' in window &&
        Notification.permission === 'granted'
      ) {
        state.swRegistration
          .showNotification('Order Ready for Pickup!', {
            body: `Token ${firstReady.order_number} is ready at DSATM CANTEEN.`,
            icon: '/images/canteen-icon-192.png',
            tag: `dsatm-canteen-${firstReady.id}`,
            renotify: true,
          })
          .catch(() => {});
      }
    }
  }

  function renderPushAlertCard() {
    if (!state.user || state.user.role !== 'STUDENT') return '';
    const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    const permission = 'Notification' in window ? Notification.permission : 'unsupported';

    if (!state.pushSupported) {
      return `
        <div class="push-banner">
          <div>
            <strong>Pickup Alerts</strong>
            <p class="muted">${isIos && !isStandalone ? 'On iPhone, tap Share → Add to Home Screen first to enable mobile push alerts.' : 'Keep this page open to hear the chime & popup when your order is Ready.'}</p>
          </div>
        </div>
      `;
    }

    if (permission === 'denied') {
      return `
        <div class="push-banner">
          <div>
            <strong>Mobile Notifications Blocked</strong>
            <p class="muted">Allow notifications in browser site settings to receive background Ready alerts.</p>
          </div>
        </div>
      `;
    }

    if (state.pushSubscribed) {
      return `
        <div class="push-banner">
          <div>
            <strong>Mobile Ready Alerts Active</strong>
            <p class="muted">You will receive a phone notification as soon as Staff marks your order Ready.</p>
          </div>
          <button type="button" id="test-push-btn" class="btn btn-outline btn-xs" ${state.pushBusy ? 'disabled' : ''}>Send Test Alert</button>
        </div>
      `;
    }

    return `
      <div class="push-banner">
        <div>
          <strong>Get Mobile Push Alerts When Food Is Ready</strong>
          <p class="muted">Receive a phone notification even when you switch apps or lock your screen.</p>
        </div>
        <button type="button" id="enable-push-btn" class="btn btn-mint btn-xs" ${state.pushBusy ? 'disabled' : ''}>${state.pushBusy ? 'Enabling...' : 'Enable Mobile Alerts'}</button>
      </div>
    `;
  }

  function updateOpenStatus() {
    if (!openStatusBadge) return;
    const now = new Date();
    const day = now.getDay(); // 0=Sun, 1=Mon..6=Sat
    const hour = now.getHours();
    const openDays = CONFIG.openDays || [1, 2, 3, 4, 5, 6];
    const openHour = CONFIG.openHour ?? 8;
    const closeHour = CONFIG.closeHour ?? 18;
    const isOpen = openDays.includes(day) && hour >= openHour && hour < closeHour;

    openStatusBadge.textContent = isOpen ? 'Open' : 'Closed';
    openStatusBadge.className = `open-status-pill ${isOpen ? 'is-open' : 'is-closed'}`;
  }

  function applyTheme(theme) {
    const isDark = theme === 'dark';
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
    if (themeIcon) themeIcon.textContent = isDark ? '☀️' : '🌙';
  }

  function initTheme() {
    const saved = localStorage.getItem(THEME_KEY) || 'light';
    applyTheme(saved);
    if (themeToggleBtn) {
      themeToggleBtn.addEventListener('click', () => {
        const current = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
        const next = current === 'dark' ? 'light' : 'dark';
        localStorage.setItem(THEME_KEY, next);
        applyTheme(next);
      });
    }
  }

  let toastTimeout = null;
  function showToast(message, isError = false) {
    toastBanner.textContent = message;
    toastBanner.className = `toast ${isError ? 'toast-err' : 'toast-ok'}`;
    if (toastTimeout) clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
      toastBanner.classList.add('hidden');
    }, 4500);
  }

  function statusTagClass(status) {
    switch (status) {
      case 'PLACED':
        return 'tag-info';
      case 'PREPARING':
        return 'tag-warn';
      case 'READY':
      case 'COMPLETED':
      case 'PAID':
        return 'tag-ok';
      case 'CANCELLED':
      case 'FAILED':
        return 'tag-err';
      default:
        return 'tag-neutral';
    }
  }

  // Tabs available per role
  function getTabsForRole(role) {
    if (role === 'STAFF') {
      return [
        { id: 'staff-queue', label: 'Kitchen Queue' },
        { id: 'stock', label: 'Stock Control' },
        { id: 'public-queue', label: 'Live Board' },
        { id: 'feedback', label: 'Feedback' },
      ];
    }
    if (role === 'ADMIN') {
      return [
        { id: 'analytics', label: 'Analytics' },
        { id: 'manage-menu', label: 'Manage Menu' },
        { id: 'staff-queue', label: 'Kitchen Queue' },
        { id: 'users', label: 'Manage Staff' },
        { id: 'feedback', label: 'Feedback' },
        { id: 'public-queue', label: 'Live Board' },
      ];
    }
    if (role === 'STUDENT') {
      return [
        { id: 'home', label: 'Home' },
        { id: 'menu', label: 'Menu & Order' },
        { id: 'my-orders', label: 'My Orders' },
        { id: 'public-queue', label: 'Live Board' },
      ];
    }
    return [
      { id: 'home', label: 'Home' },
      { id: 'menu', label: 'Menu' },
      { id: 'public-queue', label: 'Live Board' },
    ];
  }

  function setDefaultTabForRole() {
    const tabs = getTabsForRole(state.user?.role);
    if (!tabs.some((t) => t.id === state.activeTab)) {
      state.activeTab = tabs[0].id;
    }
  }

  async function checkHealth() {
    try {
      const data = await api.health();
      state.healthCounts = data.counts || null;
      if (healthPillText) {
        healthPillText.textContent = data.database === 'connected' ? 'Online' : 'DB Error';
      }
      healthPill.className = `health-pill ${data.database === 'connected' ? 'health-ok' : 'health-err'}`;
    } catch {
      if (healthPillText) healthPillText.textContent = 'Offline';
      healthPill.className = 'health-pill health-err';
    }
  }

  async function restoreSession() {
    if (!api.getToken()) {
      state.user = null;
      return;
    }
    try {
      const data = await api.me();
      state.user = data.user;
    } catch {
      api.setToken('');
      state.user = null;
    }
  }

  function updateHeaderAndNav() {
    if (state.user) {
      userChip.textContent = `${state.user.name} (${state.user.role})`;
      userChip.classList.remove('hidden');
      changePwBtn.classList.remove('hidden');
      authToggleBtn.textContent = 'Sign Out';
    } else {
      userChip.classList.add('hidden');
      changePwBtn.classList.add('hidden');
      authToggleBtn.textContent = 'Sign In';
    }

    const isCustomerOrGuest = !state.user || state.user.role === 'STUDENT';
    if (topSearchWrap) topSearchWrap.classList.toggle('hidden', !isCustomerOrGuest);
    if (topCartBtn) topCartBtn.classList.toggle('hidden', !isCustomerOrGuest);

    setDefaultTabForRole();
    const tabs = getTabsForRole(state.user?.role);
    navTabs.innerHTML = tabs
      .map(
        (t) =>
          `<button type="button" class="nav-tab ${state.activeTab === t.id ? 'active' : ''}" data-tab="${t.id}">${escapeHtml(t.label)}</button>`
      )
      .join('');

    if (mobileBottomNav) {
      mobileBottomNav.classList.toggle('hidden', !isCustomerOrGuest);
      mobileBottomNav.querySelectorAll('[data-mob-tab]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.mobTab === state.activeTab);
      });
    }

    updateMobileCartBar();
  }

  function getCartEntries() {
    return Object.values(state.cart).filter((entry) => entry.quantity > 0);
  }

  function updateMobileCartBar() {
    const entries = getCartEntries();
    const totalQty = entries.reduce((sum, e) => sum + e.quantity, 0);
    const totalPrice = entries.reduce((sum, e) => sum + Number(e.item.price) * e.quantity, 0);

    if (topCartBadge) {
      topCartBadge.textContent = String(totalQty);
      topCartBadge.classList.toggle('hidden', totalQty === 0);
    }

    const canShow =
      ['home', 'menu'].includes(state.activeTab) &&
      entries.length > 0 &&
      (!state.user || state.user.role === 'STUDENT');

    if (floatingCartBtn && floatingCartText) {
      if (!canShow) {
        floatingCartBtn.classList.add('hidden');
      } else {
        floatingCartText.textContent = `${totalQty} ${totalQty === 1 ? 'item' : 'items'} · ${formatMoney(totalPrice)}`;
        floatingCartBtn.classList.remove('hidden');
      }
    }
  }

  function adjustCart(itemId, delta) {
    const item =
      state.menuItems.find((m) => m.id === itemId) ||
      state.allMenuItems.find((m) => m.id === itemId);
    if (!item) return;

    const current = state.cart[itemId]?.quantity || 0;
    const next = current + delta;

    if (next <= 0) {
      delete state.cart[itemId];
      showToast(`${item.name} removed`);
    } else if (next > item.stock_qty) {
      showToast(`Only ${item.stock_qty} available for ${item.name}`, true);
      return;
    } else if (next > 20) {
      showToast('Max 20 units per item in one order', true);
      return;
    } else {
      state.cart[itemId] = { item, quantity: next };
      if (delta > 0) showToast(`${item.name} added`);
    }

    renderActiveTab();
    updateMobileCartBar();
    if (!checkoutModal.classList.contains('hidden')) {
      renderCheckoutDrawerItems();
    }
  }

  function renderCheckoutDrawerItems() {
    const entries = getCartEntries();
    if (entries.length === 0) {
      checkoutModal.classList.add('hidden');
      return;
    }

    let subtotal = 0;
    checkoutItemsList.innerHTML = entries
      .map(({ item, quantity }) => {
        const line = Number(item.price) * quantity;
        subtotal += line;
        return `<div class="checkout-row">
          <div>
            <strong>${escapeHtml(item.name)}</strong>
            <div class="muted">${formatMoney(item.price)} each</div>
          </div>
          <div class="inline-edit-row">
            <div class="stepper">
              <button type="button" data-drawer-dec="${item.id}" aria-label="Decrease quantity">-</button>
              <span>${quantity}</span>
              <button type="button" data-drawer-inc="${item.id}" aria-label="Increase quantity">+</button>
            </div>
            <strong>${formatMoney(line)}</strong>
          </div>
        </div>`;
      })
      .join('');

    checkoutSubtotal.textContent = formatMoney(subtotal);
  }

  function openCheckoutModal() {
    if (!state.user) {
      authPanel.classList.remove('hidden');
      showToast('Please sign in as a Student to place an order', true);
      return;
    }
    if (state.user.role !== 'STUDENT') {
      showToast('Only STUDENT accounts can place orders', true);
      return;
    }

    const entries = getCartEntries();
    if (entries.length === 0) return;

    renderCheckoutDrawerItems();

    if (checkoutStudentInfo && checkoutUserName && checkoutUserPhone) {
      checkoutUserName.value = state.user.name || '';
      checkoutUserPhone.value = state.user.phone || '';
      checkoutStudentInfo.classList.remove('hidden');
    }

    pickupTimeWrap.classList.toggle('hidden', checkoutOrderType.value !== 'PRE_ORDER');
    checkoutModal.classList.remove('hidden');
  }

  // Data loaders for each tab
  async function loadTabData(tabId) {
    state.isLoading = true;
    try {
      if (tabId === 'home') {
        const [menuData, queueData] = await Promise.all([
          api.getMenu(),
          api.getPublicQueue().catch(() => ({ queue: [], summary: null })),
        ]);
        state.menuItems = menuData.items || [];
        state.allMenuItems = menuData.items || [];
        state.categories = menuData.categories || [];
        state.publicQueue = queueData.queue || [];
        state.publicQueueSummary = queueData.summary || null;
      } else if (tabId === 'menu') {
        const data = await api.getMenu({
          category: state.selectedCategory,
          search: state.searchQuery,
          availableOnly: state.availableOnly,
          vegOnly: state.vegOnly,
          sort: state.sortBy,
        });
        state.menuItems = data.items || [];
        state.categories = data.categories || [];
        if (
          state.selectedCategory === 'All' &&
          !state.searchQuery &&
          !state.availableOnly &&
          !state.vegOnly &&
          !state.sortBy
        ) {
          state.allMenuItems = data.items || [];
        } else if (state.allMenuItems.length === 0) {
          const allData = await api.getMenu();
          state.allMenuItems = allData.items || [];
        }
      } else if (tabId === 'my-orders') {
        const data = await api.getMyOrders();
        state.myOrders = data.orders || [];
        checkStudentReadyOrders(state.myOrders, true);
      } else if (tabId === 'public-queue') {
        const requests = [api.getPublicQueue()];
        if (state.user && state.user.role === 'STUDENT') {
          requests.push(api.getMyOrders().catch(() => ({ orders: [] })));
        }
        const [data, myData] = await Promise.all(requests);
        state.publicQueue = data.queue || [];
        state.publicQueueSummary = data.summary || null;
        if (myData && Array.isArray(myData.orders)) {
          state.myOrders = myData.orders;
          checkStudentReadyOrders(myData.orders, true);
        }
      } else if (tabId === 'staff-queue') {
        const data = await api.getStaffQueue(state.staffStatusFilter);
        state.staffQueue = data.orders || [];
      } else if (tabId === 'stock' || tabId === 'manage-menu') {
        const data = await api.getManageMenu();
        state.manageMenuItems = data.items || [];
      } else if (tabId === 'analytics') {
        state.adminSummary = await api.getAdminSummary();
      } else if (tabId === 'users') {
        const data = await api.getAdminUsers();
        state.adminUsers = data.users || [];
      } else if (tabId === 'feedback') {
        const data = await api.getAllFeedback();
        state.feedbackList = data.feedback || [];
      }
    } catch (err) {
      showToast(err.message, true);
    } finally {
      state.isLoading = false;
    }
  }

  // Renderers
  function renderFoodCard(item, stickerLabel = '') {
    const qtyInCart = state.cart[item.id]?.quantity || 0;
    const isOut = !item.is_available || item.stock_qty <= 0;
    const isLow = !isOut && item.stock_qty <= 5;
    const isVeg = item.is_veg !== 0;
    const ratingText =
      item.rating_count > 0 ? `★ ${item.avg_rating} (${item.rating_count})` : '★ New';

    let actionControl = '<span class="tag tag-err">Sold out</span>';
    if (!isOut) {
      actionControl =
        qtyInCart > 0
          ? `<div class="stepper">
              <button type="button" data-cart-dec="${item.id}" aria-label="Decrease quantity">-</button>
              <span>${qtyInCart}</span>
              <button type="button" data-cart-inc="${item.id}" aria-label="Increase quantity">+</button>
            </div>`
          : `<button type="button" class="btn btn-primary btn-xs" data-cart-inc="${item.id}">+ Add</button>`;
    }

    const lowStockBadge = isLow
      ? `<span class="tag tag-warn">Only ${item.stock_qty} left</span>`
      : '';

    return `<article class="plate-card reveal">
      ${renderPlateMedia(item, { soldOut: isOut, sticker: stickerLabel })}
      <div class="menu-top">
        <div class="menu-name-row">
          <span class="diet-badge ${isVeg ? 'veg' : 'nonveg'}" title="${isVeg ? 'Veg' : 'Non-Veg'}"></span>
          <h3 class="menu-title">${escapeHtml(item.name)}</h3>
        </div>
        <span class="menu-price">${formatMoney(item.price)}</span>
      </div>
      <p class="menu-desc" title="${escapeHtml(item.description)}">${escapeHtml(item.description)}</p>
      <div class="menu-meta">
        <div>
          <button type="button" class="link-btn" data-open-reviews="${item.id}" data-item-name="${escapeHtml(item.name)}">
            ${escapeHtml(ratingText)}
          </button>
          ${lowStockBadge}
        </div>
        ${actionControl}
      </div>
    </article>`;
  }

  function renderHomeView() {
    const quotes = CONFIG.quotes && CONFIG.quotes.length ? CONFIG.quotes : ['Fresh campus food made daily.'];
    const currentQuote = quotes[state.quoteIndex % quotes.length];
    const available = state.allMenuItems.filter((i) => i.is_available && i.stock_qty > 0);
    const sourceItems = available.length > 0 ? available : state.allMenuItems;
    const specials = sourceItems.slice(0, 3);
    const stickerTags = ['Bestseller', 'Hot Deal', 'New'];

    const ordersCount = state.healthCounts?.orders ?? state.publicQueue.length;
    const avgWait = state.publicQueueSummary?.estimatedNewOrderWaitMins || 6;
    const minMealPrice = sourceItems.length
      ? Math.min(...sourceItems.map((i) => Number(i.price)))
      : 20;

    // Meal of the Day combo items (e.g. Masala Dosa + Filter Coffee, or first two available)
    const comboItemA =
      sourceItems.find((i) => i.name.toLowerCase().includes('dosa')) || sourceItems[0];
    const comboItemB =
      sourceItems.find((i) => i.name.toLowerCase().includes('coffee') || i.name.toLowerCase().includes('chai')) ||
      sourceItems[1];
    const comboBannerHtml =
      comboItemA && comboItemB
        ? `<section class="combo-banner reveal">
            <span class="combo-save-badge">SAVE ₹14</span>
            <div>
              <span class="tag tag-neutral">Meal of the Day</span>
              <h2 class="section-title" style="margin-top:0.35rem;">${escapeHtml(comboItemA.name)} + ${escapeHtml(comboItemB.name)}</h2>
              <p style="font-weight:600;margin-top:0.2rem;">Campus favourite combo &middot; Fresh &amp; ready fast (${formatMoney(Number(comboItemA.price) + Number(comboItemB.price))})</p>
            </div>
            <button type="button" id="grab-combo-btn" class="btn btn-purple btn-lg" data-combo-ids="${comboItemA.id},${comboItemB.id}">
              Grab the combo
            </button>
          </section>`
        : '';

    const specialsHtml =
      state.isLoading && specials.length === 0
        ? '<div class="skeleton-card"></div><div class="skeleton-card"></div><div class="skeleton-card"></div>'
        : specials.length === 0
          ? '<div class="card"><p class="muted">Menu items are being prepared. Check back shortly!</p></div>'
          : specials.map((item, idx) => renderFoodCard(item, stickerTags[idx % stickerTags.length])).join('');

    const spunHtml = state.spunItem
      ? `<div class="spin-result-card">
          <div>
            <span class="tag tag-ok">Your Lucky Pick!</span>
            <h3 class="menu-title" style="margin-top:0.25rem;">${escapeHtml(state.spunItem.name)} — ${formatMoney(state.spunItem.price)}</h3>
            <p class="muted">${escapeHtml(state.spunItem.description)}</p>
          </div>
          <button type="button" class="btn btn-primary btn-sm" data-cart-inc="${state.spunItem.id}">Add to Cart</button>
        </div>`
      : '';

    const secondaryCta = state.user
      ? `<button type="button" class="btn btn-mango btn-lg" data-go-tab="my-orders">My Orders</button>`
      : `<button type="button" id="hero-signin-btn" class="btn btn-mango btn-lg">Sign In</button>`;

    const marqueeUnit = `${escapeHtml(CONFIG.marqueeText || 'Hot Chai · Fresh Dosa · Quick Pickup · Samosa Time')} &nbsp;&bull;&nbsp; `;

    viewRoot.innerHTML = `
      <section class="hero-banner reveal">
        <div class="hero-layout">
          <div>
            <div class="hero-kicker">
              <span>${escapeHtml(CONFIG.brandName)} &middot; ${escapeHtml(CONFIG.timings)}</span>
            </div>
            <h1 class="hero-headline">Fresh Campus Meals, Zero Counter Chaos.</h1>
            <p id="hero-quote" class="hero-quote quote-fade">&ldquo;${escapeHtml(currentQuote)}&rdquo;</p>
            <div class="hero-cta-row">
              <button type="button" class="btn btn-mint btn-lg" data-go-tab="menu">Order Now</button>
              ${secondaryCta}
            </div>
          </div>

          <div class="hero-float-stage" aria-hidden="true">
            <div class="float-food-item float-food-1">
              <div class="chai-steam"><span></span><span></span><span></span></div>
              <img class="float-cutout" src="/images/masala-chai.jpg" alt="" />
              <span class="float-tag">Hot Chai</span>
            </div>
            <div class="float-food-item float-food-2">
              <img class="float-cutout" src="/images/masala-dosa.jpg" alt="" />
              <span class="float-tag">Masala Dosa</span>
            </div>
            <div class="float-food-item float-food-3">
              <img class="float-cutout" src="/images/veg-grilled-sandwich.jpg" alt="" />
              <span class="float-tag">Grill &amp; Bite</span>
            </div>
            <div class="float-food-item float-food-4">
              <img class="float-cutout" src="/images/samosa.jpg" alt="" />
              <span class="float-tag">Samosa</span>
            </div>
          </div>
        </div>
      </section>

      <div class="marquee-ribbon" aria-hidden="true">
        <div class="marquee-track">
          <span class="marquee-chunk">${marqueeUnit}${marqueeUnit}${marqueeUnit}${marqueeUnit}</span>
          <span class="marquee-chunk">${marqueeUnit}${marqueeUnit}${marqueeUnit}${marqueeUnit}</span>
        </div>
      </div>

      <section class="home-stats-row reveal">
        <div class="home-stat-pill">
          <strong>${ordersCount}</strong>
          <span>Orders today</span>
        </div>
        <div class="home-stat-pill">
          <strong>~${avgWait} mins</strong>
          <span>Average wait</span>
        </div>
        <div class="home-stat-pill">
          <strong>From ₹${Number.isInteger(minMealPrice) ? minMealPrice : minMealPrice.toFixed(0)}</strong>
          <span>Fresh dishes</span>
        </div>
      </section>

      <section class="reveal">
        <div class="section-header">
          <h2 class="section-title">What are you craving?</h2>
        </div>
        <div class="cat-orbit-row">
          <button type="button" class="cat-orbit-btn" data-cat-jump="Breakfast">
            <span class="cat-circle cat-bg-breakfast" aria-hidden="true">🥞</span>
            <span>Breakfast</span>
          </button>
          <button type="button" class="cat-orbit-btn" data-cat-jump="Meals">
            <span class="cat-circle cat-bg-meals" aria-hidden="true">🍛</span>
            <span>Meals</span>
          </button>
          <button type="button" class="cat-orbit-btn" data-cat-jump="Snacks">
            <span class="cat-circle cat-bg-snacks" aria-hidden="true">🥟</span>
            <span>Snacks</span>
          </button>
          <button type="button" class="cat-orbit-btn" data-cat-jump="Beverages">
            <span class="cat-circle cat-bg-drinks" aria-hidden="true">☕</span>
            <span>Drinks</span>
          </button>
          <button type="button" class="cat-orbit-btn" data-cat-jump="All">
            <span class="cat-circle cat-bg-all" aria-hidden="true">🍽️</span>
            <span>All</span>
          </button>
        </div>
      </section>

      ${comboBannerHtml}

      <section class="reveal">
        <div class="section-header">
          <h2 class="section-title">Today's Special</h2>
          <button type="button" class="link-btn" data-go-tab="menu">See full menu</button>
        </div>
        <div class="special-strip">${specialsHtml}</div>
      </section>

      <section class="spin-box reveal">
        <div>
          <h2 class="section-title">Can't decide what to eat?</h2>
          <p style="color:#ffedd5;margin-top:0.2rem;">Let the canteen wheel pick a fresh dish for you!</p>
        </div>
        <button type="button" id="spin-dish-btn" class="btn btn-mango btn-lg">🎲 Spin &amp; Pick!</button>
      </section>
      ${spunHtml ? `<div style="margin-top:-0.8rem;margin-bottom:1.4rem;">${spunHtml}</div>` : ''}

      <section class="reveal">
        <div class="section-header">
          <h2 class="section-title">Campus Love</h2>
        </div>
        <div class="reviews-grid">
          <article class="review-tilt-card review-tilt-1">
            <div>★★★★★</div>
            <p style="font-weight:700;margin:0.35rem 0;">"Pre-ordering Masala Dosa between labs saves my whole 15-minute break!"</p>
            <span class="muted" style="color:#181024;">— CSE 3rd Year</span>
          </article>
          <article class="review-tilt-card review-tilt-2">
            <div>★★★★★</div>
            <p style="font-weight:700;margin:0.35rem 0;">"Live Board shows right when my Filter Coffee is ready. Zero crowding."</p>
            <span class="muted" style="color:#181024;">— ECE 2nd Year</span>
          </article>
          <article class="review-tilt-card review-tilt-3">
            <div>★★★★★</div>
            <p style="font-weight:700;margin:0.35rem 0;">"Samosa plate + Masala Chai combo is unbeatable after afternoon classes."</p>
            <span class="muted" style="color:#181024;">— ISE 4th Year</span>
          </article>
        </div>
      </section>

      <div class="wavy-footer-wrap">
        <svg class="wave-svg" viewBox="0 0 1200 120" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0,36 C180,108 360,0 600,48 C840,96 1020,12 1200,48 L1200,120 L0,120 Z" fill="#181024"></path>
        </svg>
        <footer class="home-footer">
          <div>
            <strong style="font-size:1.08rem;">${escapeHtml(CONFIG.brandName)}</strong>
            <p class="subtitle">${escapeHtml(CONFIG.location)}</p>
          </div>
          <div>
            <strong>Canteen Timings</strong>
            <p class="subtitle">${escapeHtml(CONFIG.timings)}</p>
          </div>
          <div class="action-row" style="margin-top:0;">
            <button type="button" class="btn btn-mango btn-sm" data-go-tab="menu">Browse Menu</button>
            <button type="button" class="btn btn-mint btn-sm" data-go-tab="public-queue">Live Board</button>
          </div>
        </footer>
      </div>
    `;
  }

  function getCategoryIcon(category) {
    const c = String(category || '').toLowerCase();
    if (c === 'all') {
      return '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>';
    }
    if (c === 'breakfast') {
      return '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="13" r="6"/><path d="M5 19h14"/></svg>';
    }
    if (c === 'meals') {
      return '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 11h16a8 8 0 0 1-16 0Z"/><path d="M7 19h10"/></svg>';
    }
    if (c === 'snacks') {
      return '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 4 4 19h16L12 4Z"/></svg>';
    }
    if (c === 'beverages') {
      return '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 8h11v7a5 5 0 0 1-11 0V8Z"/><path d="M16 10h2a2 2 0 0 1 0 4h-2"/></svg>';
    }
    return '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 3a6 6 0 0 0-6 6c0 4 6 12 6 12s6-8 6-12a6 6 0 0 0-6-6Z"/></svg>';
  }

  function renderMenuView() {
    const standardCats = ['All', 'Breakfast', 'Meals', 'Snacks', 'Beverages', 'Desserts'];
    const mergedCats = [...standardCats];
    for (const c of state.categories) {
      if (!mergedCats.includes(c)) mergedCats.push(c);
    }

    const chipsHtml = mergedCats
      .map(
        (c) =>
          `<button type="button" class="chip ${state.selectedCategory === c ? 'active' : ''}" data-cat="${escapeHtml(c)}">${getCategoryIcon(c)}<span>${escapeHtml(c)}</span></button>`
      )
      .join('');

    const greeting = state.user
      ? `Hey ${escapeHtml(state.user.name.split(' ')[0])}! Ready to order something delicious?`
      : 'Freshly cooked campus dishes, ready when you are.';

    const isUnfilteredOverview =
      state.selectedCategory === 'All' &&
      !state.searchQuery &&
      !state.availableOnly &&
      !state.vegOnly &&
      !state.sortBy;

    let menuContentHtml = '';
    if (state.isLoading && state.menuItems.length === 0) {
      menuContentHtml =
        '<div class="menu-grid"><div class="skeleton-card"></div><div class="skeleton-card"></div><div class="skeleton-card"></div><div class="skeleton-card"></div></div>';
    } else if (state.menuItems.length === 0) {
      menuContentHtml = `<div class="card" style="text-align:center;padding:1.5rem;">
        <h3 class="menu-title" style="margin-bottom:0.35rem;">No dishes found</h3>
        <p class="muted" style="margin-bottom:0.85rem;">Nothing matched your current search or filter settings.</p>
        <button type="button" id="reset-menu-filters-btn" class="btn btn-primary btn-sm">Show All Dishes</button>
      </div>`;
    } else if (isUnfilteredOverview) {
      const grouped = new Map();
      for (const item of state.menuItems) {
        const list = grouped.get(item.category) || [];
        list.push(item);
        grouped.set(item.category, list);
      }
      menuContentHtml = Array.from(grouped.entries())
        .map(
          ([cat, list]) => `<section class="menu-section">
            <div class="section-header">
              <h2 class="section-title">${escapeHtml(cat)} (${list.length})</h2>
            </div>
            <div class="menu-grid">${list.map((it) => renderFoodCard(it)).join('')}</div>
          </section>`
        )
        .join('');
    } else {
      menuContentHtml = `<section class="menu-section">
        <div class="section-header">
          <h2 class="section-title">${escapeHtml(state.selectedCategory === 'All' ? 'Matching Dishes' : state.selectedCategory)} (${state.menuItems.length})</h2>
        </div>
        <div class="menu-grid">${state.menuItems.map((it) => renderFoodCard(it)).join('')}</div>
      </section>`;
    }

    viewRoot.innerHTML = `
      <div class="card" style="padding:0.9rem 1rem;">
        <p style="font-weight:700;margin-bottom:0.6rem;">${greeting}</p>
        <div class="filter-bar" style="margin-bottom:0;">
          <div class="chip-row">${chipsHtml}</div>
          <div class="menu-controls-row">
            <button type="button" id="toggle-veg-btn" class="chip chip-veg ${state.vegOnly ? 'active' : ''}">
              <span class="diet-badge veg" aria-hidden="true"></span>
              <span>Veg only</span>
            </button>
            <button type="button" id="toggle-available-btn" class="chip ${state.availableOnly ? 'active' : ''}">In stock only</button>
            <select id="menu-sort-select" class="sort-select" aria-label="Sort menu items">
              <option value="" ${state.sortBy === '' ? 'selected' : ''}>Sort: Default</option>
              <option value="price_asc" ${state.sortBy === 'price_asc' ? 'selected' : ''}>Price: Low to High</option>
              <option value="price_desc" ${state.sortBy === 'price_desc' ? 'selected' : ''}>Price: High to Low</option>
              <option value="rating_desc" ${state.sortBy === 'rating_desc' ? 'selected' : ''}>Top Rated</option>
            </select>
          </div>
        </div>
      </div>
      ${menuContentHtml}
    `;
  }

  function renderMyOrdersView() {
    const pushCard = renderPushAlertCard();
    if (state.myOrders.length === 0) {
      viewRoot.innerHTML = `${pushCard}<div class="card"><h2>My Orders</h2><p class="muted">You haven't placed any orders yet. Head to Menu &amp; Order to start!</p></div>`;
      return;
    }

    viewRoot.innerHTML = pushCard + state.myOrders
      .map((order) => {
        const itemsHtml = order.items
          .map((item) => {
            let feedbackHtml = '';
            if (order.status === 'COMPLETED') {
              if (item.feedback) {
                feedbackHtml = `<span class="tag tag-ok">Rated ★ ${item.feedback.rating}/5${item.feedback.comment ? ' — ' + escapeHtml(item.feedback.comment) : ''}</span>`;
              } else {
                feedbackHtml = `<form class="feedback-inline" data-feedback-form="${item.id}">
                  <div class="inline-edit-row">
                    <select name="rating" required>
                      <option value="5">★ 5 — Excellent</option>
                      <option value="4">★ 4 — Good</option>
                      <option value="3">★ 3 — Okay</option>
                      <option value="2">★ 2 — Below Avg</option>
                      <option value="1">★ 1 — Poor</option>
                    </select>
                    <input name="comment" type="text" placeholder="Optional comment..." maxlength="400" />
                    <button class="btn btn-primary btn-xs" type="submit">Submit Rating</button>
                  </div>
                </form>`;
              }
            }

            return `<li class="order-item-line">
              <span>${escapeHtml(item.item_name)} &times; ${item.quantity} (${formatMoney(item.unit_price)} each)</span>
              <strong>${formatMoney(item.line_total)}</strong>
              ${feedbackHtml}
            </li>`;
          })
          .join('');

        const historyHtml = order.status_history
          .map(
            (h) =>
              `<div>${escapeHtml(h.from_status || 'NEW')} &rarr; <strong>${escapeHtml(h.to_status)}</strong> &middot; ${escapeHtml(h.changed_by_name)} (${escapeHtml(h.created_at)})</div>`
          )
          .join('');

        return `<article class="order-card">
          <div class="order-head">
            <div>
              <strong>${escapeHtml(order.order_number)}</strong>
              <span class="tag ${statusTagClass(order.status)}">${escapeHtml(order.status)}</span>
              <span class="tag ${statusTagClass(order.payment_status)}">${escapeHtml(formatPaymentLabel(order.payment_mode))}: ${escapeHtml(order.payment_status)}</span>
            </div>
            <strong>${formatMoney(order.subtotal)}</strong>
          </div>
          <p class="muted">${escapeHtml(order.order_type)}${order.pickup_time ? ' &middot; Pickup: ' + escapeHtml(order.pickup_time) : ''}${order.estimated_wait_mins ? ' &middot; Est. wait: ~' + order.estimated_wait_mins + ' mins' : ''} &middot; ${escapeHtml(order.created_at)}</p>
          <ul class="order-items-ul">${itemsHtml}</ul>
          <div class="action-row">
            <button type="button" class="btn btn-outline btn-xs" data-open-receipt="${order.id}">Token Receipt</button>
            ${
              order.status === 'PLACED'
                ? `<button type="button" class="btn btn-danger btn-xs" data-cancel-order="${order.id}">Cancel Order</button>`
                : ''
            }
          </div>
          <details class="timeline">
            <summary>Status Timeline (${order.status_history.length})</summary>
            ${historyHtml}
          </details>
        </article>`;
      })
      .join('');
  }

  function renderOrderTracker(order) {
    if (!order || order.status === 'CANCELLED') return '';
    const steps = [
      { key: 'PLACED', label: 'Ordered' },
      { key: 'PREPARING', label: 'Cooking' },
      { key: 'READY', label: 'Ready' },
      { key: 'COMPLETED', label: 'Picked up' },
    ];
    const currentIndex = steps.findIndex((s) => s.key === order.status);

    return `
      <section class="card">
        <div class="card-header-row">
          <h2>Your Order Tracker · ${escapeHtml(order.order_number)}</h2>
          <span class="tag ${statusTagClass(order.status)}">${escapeHtml(order.status)}</span>
        </div>
        <div class="tracker-stepper">
          ${steps
            .map((step, idx) => {
              const cls =
                idx < currentIndex
                  ? 'is-done'
                  : idx === currentIndex
                    ? 'is-current'
                    : '';
              return `<div class="tracker-step ${cls}">${escapeHtml(step.label)}</div>`;
            })
            .join('')}
        </div>
      </section>
    `;
  }

  function renderPublicQueueView() {
    const ready = state.publicQueue.filter((o) => o.status === 'READY');
    const cooking = state.publicQueue.filter((o) => o.status === 'PLACED' || o.status === 'PREPARING');
    const myOrderNumbers = new Set((state.myOrders || []).map((o) => o.order_number));
    const latestTrackableOrder = (state.myOrders || []).find((o) => o.status !== 'CANCELLED') || null;

    const renderList = (list, cardClass, label) =>
      list.length === 0
        ? `<p class="muted" style="margin-top:0.4rem;">None right now</p>`
        : `<div class="token-grid">${list
            .map((o) => {
              const isMine = myOrderNumbers.has(o.order_number);
              return `<div class="token-card ${cardClass} ${isMine ? 'token-card-mine' : ''}">
                ${isMine ? '<div class="tag tag-info" style="margin-bottom:0.25rem;">YOUR ORDER</div>' : ''}
                <div class="token-number-lg">${escapeHtml(o.order_number)}</div>
                <div style="font-size:0.78rem;font-weight:800;margin-top:0.2rem;">${escapeHtml(label)}</div>
                <div class="helper-note" style="color:#181024;">${escapeHtml(o.order_type)}${o.pickup_time ? ' · ' + escapeHtml(o.pickup_time) : ''}${o.estimated_wait_mins ? ' · ~' + o.estimated_wait_mins + 'm' : ''}</div>
              </div>`;
            })
            .join('')}</div>`;

    const estBanner = state.publicQueueSummary
      ? ` &middot; Est. wait for new orders: <strong>~${state.publicQueueSummary.estimatedNewOrderWaitMins} mins</strong>`
      : '';

    viewRoot.innerHTML = `
      ${renderPushAlertCard()}
      ${renderOrderTracker(latestTrackableOrder)}
      <div class="card">
        <div class="card-header-row">
          <h2>Live Canteen Queue Board</h2>
          <button type="button" class="btn btn-outline btn-xs" id="refresh-queue-btn">Refresh</button>
        </div>
        <p class="muted">Auto-refreshes every 10 seconds. Collect your order when your token turns green Ready!${estBanner}</p>
      </div>
      <div class="queue-board-grid">
        <section class="card">
          <h2>Ready (${ready.length})</h2>
          ${renderList(ready, 'token-card-ready', 'Ready')}
        </section>
        <section class="card">
          <h2>Cooking (${cooking.length})</h2>
          ${renderList(cooking, 'token-card-cooking', 'Cooking')}
        </section>
      </div>
    `;
  }

  function renderStaffQueueView() {
    const filters = ['ACTIVE', 'PLACED', 'PREPARING', 'READY', 'COMPLETED', 'CANCELLED'];
    const filterHtml = filters
      .map(
        (f) =>
          `<button type="button" class="chip ${state.staffStatusFilter === f ? 'active' : ''}" data-staff-filter="${f}">${f}</button>`
      )
      .join('');

    const ordersHtml =
      state.staffQueue.length === 0
        ? `<div class="card"><p class="muted">No orders in ${escapeHtml(state.staffStatusFilter)}.</p></div>`
        : state.staffQueue
            .map((order) => {
              const itemsHtml = order.items
                .map(
                  (i) =>
                    `<li class="order-item-line"><span>${escapeHtml(i.item_name)} &times; ${i.quantity}</span><span>${formatMoney(i.line_total)}</span></li>`
                )
                .join('');

              const buttons = [];
              if (order.status === 'PLACED') {
                buttons.push(`<button type="button" class="btn btn-primary btn-xs" data-next-status="${order.id}:PREPARING">Start Preparing</button>`);
                buttons.push(`<button type="button" class="btn btn-danger btn-xs" data-cancel-order="${order.id}">Cancel</button>`);
              } else if (order.status === 'PREPARING') {
                buttons.push(`<button type="button" class="btn btn-success btn-xs" data-next-status="${order.id}:READY">Mark Ready</button>`);
                buttons.push(`<button type="button" class="btn btn-danger btn-xs" data-cancel-order="${order.id}">Cancel</button>`);
              } else if (order.status === 'READY') {
                buttons.push(`<button type="button" class="btn btn-primary btn-xs" data-next-status="${order.id}:COMPLETED">Complete Pickup</button>`);
              }

              if (order.status !== 'CANCELLED' && order.payment_status === 'PENDING') {
                buttons.push(`<button type="button" class="btn btn-outline btn-xs" data-mark-paid="${order.id}">Mark Paid</button>`);
              }
              buttons.push(`<button type="button" class="btn btn-outline btn-xs" data-open-receipt="${order.id}">Token Receipt</button>`);

              return `<article class="order-card">
                <div class="order-head">
                  <div>
                    <strong>${escapeHtml(order.order_number)}</strong>
                    <span class="tag ${statusTagClass(order.status)}">${escapeHtml(order.status)}</span>
                    <span class="tag ${statusTagClass(order.payment_status)}">${escapeHtml(formatPaymentLabel(order.payment_mode))}: ${escapeHtml(order.payment_status)}</span>
                  </div>
                  <strong>${formatMoney(order.subtotal)}</strong>
                </div>
                <p class="muted">${escapeHtml(order.student_name)} (${escapeHtml(order.student_usn || order.student_phone)}) &middot; ${escapeHtml(order.order_type)}${order.pickup_time ? ' · ' + escapeHtml(order.pickup_time) : ''}</p>
                <ul class="order-items-ul">${itemsHtml}</ul>
                <div class="action-row">${buttons.join('')}</div>
              </article>`;
            })
            .join('');

    viewRoot.innerHTML = `
      <div class="card">
        <div class="card-header-row">
          <h2>Kitchen Queue</h2>
          <button type="button" class="btn btn-outline btn-xs" id="refresh-staff-queue-btn">Refresh</button>
        </div>
        <div class="chip-row">${filterHtml}</div>
      </div>
      ${ordersHtml}
    `;
  }

  function renderStockControlView() {
    viewRoot.innerHTML = `
      <div class="card">
        <h2>Daily Stock &amp; Availability Control</h2>
        <p class="muted">Adjust stock counts or quickly mark dishes Sold Out.</p>
      </div>
      ${state.manageMenuItems
        .filter((item) => item.is_active === 1)
        .map(
          (item) => `<article class="order-card">
            <div class="order-head">
              <div>
                <strong>${escapeHtml(item.name)}</strong>
                <span class="tag tag-neutral">${escapeHtml(item.category)}</span>
                <span class="tag ${item.is_available ? 'tag-ok' : 'tag-err'}">${item.is_available ? 'Available' : 'Unavailable'}</span>
              </div>
              <strong>${formatMoney(item.price)}</strong>
            </div>
            <form class="inline-edit-row" data-stock-form="${item.id}">
              <label class="muted">Stock:</label>
              <input type="number" name="stock_qty" min="0" max="10000" value="${item.stock_qty}" required />
              <button type="submit" class="btn btn-primary btn-xs">Save Stock</button>
              <button type="button" class="btn btn-outline btn-xs" data-toggle-avail="${item.id}:${item.is_available ? 0 : 1}">
                ${item.is_available ? 'Mark Sold Out' : 'Mark Available'}
              </button>
            </form>
          </article>`
        )
        .join('')}
    `;
  }

  function renderAnalyticsView() {
    const s = state.adminSummary;
    if (!s) {
      viewRoot.innerHTML = `<div class="card"><p class="muted">Loading analytics...</p></div>`;
      return;
    }

    const statusRows = (s.statusCounts || [])
      .map((r) => `<div class="checkout-row"><span class="tag ${statusTagClass(r.status)}">${escapeHtml(r.status)}</span><strong>${r.count}</strong></div>`)
      .join('') || '<p class="muted">No orders yet.</p>';

    const topRows = (s.topItems || [])
      .map((i) => `<div class="checkout-row"><span>${escapeHtml(i.item_name)} (${i.units_sold} sold)</span><strong>${formatMoney(i.revenue)}</strong></div>`)
      .join('') || '<p class="muted">No sales data yet.</p>';

    const lowStockRows = (s.lowStockItems || [])
      .map((i) => `<div class="checkout-row"><span>${escapeHtml(i.name)} (${escapeHtml(i.category)})</span><span class="tag tag-warn">${i.stock_qty} left</span></div>`)
      .join('') || '<p class="muted">All active items are well-stocked.</p>';

    viewRoot.innerHTML = `
      <div class="stats-grid">
        <div class="stat-box"><span>Active Revenue</span><strong>${formatMoney(s.revenue.active_revenue)}</strong></div>
        <div class="stat-box"><span>Collected Paid</span><strong>${formatMoney(s.revenue.collected_revenue)}</strong></div>
        <div class="stat-box"><span>Open Queue</span><strong>${s.revenue.open_queue_count}</strong></div>
        <div class="stat-box"><span>Avg Rating</span><strong>★ ${s.feedback.avg_rating} (${s.feedback.total_reviews})</strong></div>
      </div>

      <div class="grid-2">
        <section class="card">
          <h2>Orders by Status (${s.revenue.total_orders} total)</h2>
          ${statusRows}
        </section>
        <section class="card">
          <h2>Top Selling Items</h2>
          ${topRows}
        </section>
      </div>

      <section class="card">
        <div class="card-header-row">
          <h2>Low Stock Alerts (&le; 5 units)</h2>
          <button type="button" id="export-csv-btn" class="btn btn-outline btn-xs">Download Orders CSV</button>
        </div>
        ${lowStockRows}
      </section>
    `;
  }

  function renderManageMenuView() {
    const editingItem = state.manageMenuItems.find((m) => m.id === state.editingMenuItemId) || null;

    viewRoot.innerHTML = `
      <section class="card">
        <h2>${editingItem ? `Edit: ${escapeHtml(editingItem.name)}` : 'Add New Menu Item'}</h2>
        <form id="admin-menu-form" class="stack-form">
          <div class="grid-2">
            <label>Name
              <input name="name" type="text" required minlength="2" maxlength="80" value="${escapeHtml(editingItem?.name || '')}" />
            </label>
            <label>Category
              <input name="category" type="text" required minlength="2" maxlength="40" placeholder="Breakfast / Meals / Snacks / Beverages" value="${escapeHtml(editingItem?.category || '')}" />
            </label>
          </div>
          <div class="grid-2">
            <label>Price (₹)
              <input name="price" type="number" step="0.5" min="0" max="10000" required value="${editingItem ? editingItem.price : ''}" />
            </label>
            <label>Stock Qty
              <input name="stock_qty" type="number" min="0" max="10000" required value="${editingItem ? editingItem.stock_qty : 20}" />
            </label>
          </div>
          <div class="grid-2">
            <label>Dietary Type
              <select name="is_veg">
                <option value="1" ${!editingItem || editingItem.is_veg !== 0 ? 'selected' : ''}>Veg</option>
                <option value="0" ${editingItem && editingItem.is_veg === 0 ? 'selected' : ''}>Non-Veg</option>
              </select>
            </label>
            <label>Image URL (optional)
              <input name="image_url" type="text" maxlength="255" placeholder="/images/dish-name.jpg" value="${escapeHtml(editingItem?.image_url || '')}" />
            </label>
          </div>
          <label>Description
            <input name="description" type="text" maxlength="300" value="${escapeHtml(editingItem?.description || '')}" />
          </label>
          <div class="action-row">
            <button type="submit" class="btn btn-primary btn-sm">${editingItem ? 'Update Item' : 'Create Item'}</button>
            ${editingItem ? '<button type="button" id="cancel-edit-menu-btn" class="btn btn-outline btn-sm">Cancel Edit</button>' : ''}
          </div>
        </form>
      </section>

      <section class="card">
        <h2>All Menu Items (${state.manageMenuItems.length})</h2>
        ${state.manageMenuItems
          .map(
            (item) => `<div class="order-card">
              <div class="order-head">
                <div>
                  <strong>${escapeHtml(item.name)}</strong>
                  <span class="tag tag-neutral">${escapeHtml(item.category)}</span>
                  <span class="tag ${item.is_active ? (item.is_available ? 'tag-ok' : 'tag-warn') : 'tag-err'}">
                    ${item.is_active ? (item.is_available ? 'Active' : 'Sold Out') : 'Archived'}
                  </span>
                </div>
                <strong>${formatMoney(item.price)} &middot; Stock: ${item.stock_qty}</strong>
              </div>
              <div class="action-row">
                <button type="button" class="btn btn-outline btn-xs" data-edit-menu="${item.id}">Edit</button>
                ${
                  item.is_active
                    ? `<button type="button" class="btn btn-danger btn-xs" data-archive-menu="${item.id}">Archive</button>`
                    : `<button type="button" class="btn btn-success btn-xs" data-restore-menu="${item.id}">Restore</button>`
                }
              </div>
            </div>`
          )
          .join('')}
      </section>
    `;
  }

  function renderUsersView() {
    viewRoot.innerHTML = `
      <section class="card">
        <h2>Manage Staff &amp; Accounts — Create New</h2>
        <form id="admin-user-form" class="stack-form">
          <div class="grid-2">
            <label>Name
              <input name="name" type="text" required minlength="2" maxlength="80" />
            </label>
            <label>Role
              <select name="role" required>
                <option value="STAFF">STAFF</option>
                <option value="ADMIN">ADMIN</option>
                <option value="STUDENT">STUDENT</option>
              </select>
            </label>
          </div>
          <div class="grid-2">
            <label>10-Digit Phone
              <input name="phone" type="tel" required pattern="\\d{10}" />
            </label>
            <label>Staff ID / USN
              <input name="usn" type="text" placeholder="e.g. STAFF01 or 1MS23CS055" maxlength="24" />
            </label>
          </div>
          <label>Initial Password (min 6 chars)
            <input name="password" type="password" required minlength="6" maxlength="72" />
          </label>
          <button type="submit" class="btn btn-primary btn-sm">Create Account</button>
        </form>
      </section>

      <section class="card">
        <h2>Staff &amp; Registered Users (${state.adminUsers.length})</h2>
        ${state.adminUsers
          .map((u) => {
            const isSelf = state.user && u.id === state.user.id;
            const activeBadge = u.is_active
              ? '<span class="tag tag-ok">Active</span>'
              : '<span class="tag tag-err">Deactivated</span>';
            const toggleBtn = isSelf
              ? ''
              : `<button type="button" class="btn ${u.is_active ? 'btn-danger' : 'btn-success'} btn-xs" data-toggle-user-status="${u.id}:${u.is_active ? 'false' : 'true'}">${u.is_active ? 'Deactivate' : 'Reactivate'}</button>`;

            return `<article class="order-card">
              <div class="order-head">
                <div>
                  <strong>${escapeHtml(u.name)}</strong>
                  <span class="tag tag-info">${escapeHtml(u.role)}</span>
                  ${activeBadge}
                </div>
                <span class="muted">${escapeHtml(u.phone)}${u.usn ? ' · ' + escapeHtml(u.usn) : ''}</span>
              </div>
              <form class="inline-edit-row" data-reset-pw-form="${u.id}">
                <input name="newPassword" type="password" placeholder="New password (min 6)" minlength="6" maxlength="72" required style="max-width:210px;" />
                <button type="submit" class="btn btn-outline btn-xs">Reset Password</button>
                ${toggleBtn}
              </form>
            </article>`;
          })
          .join('')}
      </section>
    `;
  }

  function renderFeedbackView() {
    if (state.feedbackList.length === 0) {
      viewRoot.innerHTML = `<div class="card"><h2>Customer Feedback</h2><p class="muted">No ratings submitted yet.</p></div>`;
      return;
    }

    viewRoot.innerHTML = `
      <div class="card"><h2>Customer Feedback (${state.feedbackList.length})</h2></div>
      ${state.feedbackList
        .map(
          (f) => `<article class="order-card">
            <div class="order-head">
              <div>
                <strong>${escapeHtml(f.item_name)}</strong>
                <span class="tag tag-ok">★ ${f.rating}/5</span>
              </div>
              <span class="muted">${escapeHtml(f.order_number)}</span>
            </div>
            <p>${f.comment ? escapeHtml(f.comment) : '<span class="muted">No comment provided</span>'}</p>
            <p class="helper-note">By ${escapeHtml(f.student_name)} (${escapeHtml(f.student_usn || '')}) &middot; ${escapeHtml(f.created_at)}</p>
          </article>`
        )
        .join('')}
    `;
  }

  function renderActiveTab() {
    switch (state.activeTab) {
      case 'home':
        renderHomeView();
        break;
      case 'menu':
        renderMenuView();
        break;
      case 'my-orders':
        renderMyOrdersView();
        break;
      case 'public-queue':
        renderPublicQueueView();
        break;
      case 'staff-queue':
        renderStaffQueueView();
        break;
      case 'stock':
        renderStockControlView();
        break;
      case 'analytics':
        renderAnalyticsView();
        break;
      case 'manage-menu':
        renderManageMenuView();
        break;
      case 'users':
        renderUsersView();
        break;
      case 'feedback':
        renderFeedbackView();
        break;
      default:
        renderMenuView();
    }
    updateMobileCartBar();
  }

  async function switchTab(tabId) {
    state.activeTab = tabId;
    updateHeaderAndNav();
    await loadTabData(tabId);
    renderActiveTab();
  }

  function setupPolling() {
    if (state.pollTimer) clearInterval(state.pollTimer);
    state.pollTimer = setInterval(async () => {
      if (['public-queue', 'my-orders', 'staff-queue'].includes(state.activeTab)) {
        await loadTabData(state.activeTab);
        renderActiveTab();
        return;
      }
      // Keep watching student's active orders across Home and Menu tabs too
      if (state.user && state.user.role === 'STUDENT') {
        try {
          const data = await api.getMyOrders();
          state.myOrders = data.orders || [];
          checkStudentReadyOrders(state.myOrders, true);
        } catch {
          // Ignore background poll errors
        }
      }
    }, 10000);
  }

  // Global Event Listeners
  authToggleBtn.addEventListener('click', () => {
    if (state.user) {
      api.setToken('');
      state.user = null;
      state.cart = {};
      state.myOrders = [];
      state.knownReadyOrderIds.clear();
      state.readyOrderBaselineLoaded = false;
      state.pushSubscribed = false;
      showToast('Signed out');
      updateHeaderAndNav();
      switchTab(getTabsForRole(null)[0].id);
    } else {
      authPanel.classList.toggle('hidden');
    }
  });

  authCloseBtn.addEventListener('click', () => authPanel.classList.add('hidden'));

  modeLoginBtn.addEventListener('click', () => {
    modeLoginBtn.classList.add('active');
    modeRegisterBtn.classList.remove('active');
    loginForm.classList.remove('hidden');
    registerForm.classList.add('hidden');
  });

  modeRegisterBtn.addEventListener('click', () => {
    modeRegisterBtn.classList.add('active');
    modeLoginBtn.classList.remove('active');
    registerForm.classList.remove('hidden');
    loginForm.classList.add('hidden');
  });

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const identifier = document.getElementById('login-identifier').value.trim();
      const password = document.getElementById('login-password').value;
      const data = await api.login(identifier, password);
      api.setToken(data.token);
      state.user = data.user;
      state.knownReadyOrderIds.clear();
      state.readyOrderBaselineLoaded = false;
      authPanel.classList.add('hidden');
      loginForm.reset();
      showToast(`Welcome, ${data.user.name}!`);
      if (data.user.role === 'STUDENT') {
        const myData = await api.getMyOrders().catch(() => ({ orders: [] }));
        state.myOrders = myData.orders || [];
        checkStudentReadyOrders(state.myOrders, false);
        await syncPushSubscriptionState();
      }
      updateHeaderAndNav();
      const targetTab = data.user.role === 'STUDENT' ? 'menu' : getTabsForRole(data.user.role)[0].id;
      await switchTab(targetTab);
    } catch (err) {
      showToast(err.message, true);
    }
  });

  registerForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const payload = {
        name: document.getElementById('reg-name').value.trim(),
        phone: document.getElementById('reg-phone').value.trim(),
        usn: document.getElementById('reg-usn').value.trim().toUpperCase(),
        password: document.getElementById('reg-password').value,
      };
      const data = await api.register(payload);
      api.setToken(data.token);
      state.user = data.user;
      state.knownReadyOrderIds.clear();
      state.readyOrderBaselineLoaded = true;
      authPanel.classList.add('hidden');
      registerForm.reset();
      showToast(`Account created! Welcome, ${data.user.name}`);
      await syncPushSubscriptionState();
      updateHeaderAndNav();
      await switchTab('menu');
    } catch (err) {
      showToast(err.message, true);
    }
  });

  navTabs.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tab]');
    if (btn) switchTab(btn.dataset.tab);
  });

  if (floatingCartBtn) {
    floatingCartBtn.addEventListener('click', openCheckoutModal);
  }
  if (mobileBottomNav) {
    mobileBottomNav.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-mob-tab]');
      if (btn) switchTab(btn.dataset.mobTab);
    });
  }
  if (checkoutItemsList) {
    checkoutItemsList.addEventListener('click', (e) => {
      const incBtn = e.target.closest('[data-drawer-inc]');
      if (incBtn) {
        adjustCart(Number(incBtn.dataset.drawerInc), 1);
        return;
      }
      const decBtn = e.target.closest('[data-drawer-dec]');
      if (decBtn) {
        adjustCart(Number(decBtn.dataset.drawerDec), -1);
      }
    });
  }
  if (topCartBtn) {
    topCartBtn.addEventListener('click', () => {
      if (getCartEntries().length === 0) {
        showToast('Your cart is empty — add items from the menu!');
        if (state.activeTab !== 'menu' && (!state.user || state.user.role === 'STUDENT')) {
          switchTab('menu');
        }
        return;
      }
      openCheckoutModal();
    });
  }
  checkoutCloseBtn.addEventListener('click', () => checkoutModal.classList.add('hidden'));

  checkoutOrderType.addEventListener('change', () => {
    pickupTimeWrap.classList.toggle('hidden', checkoutOrderType.value !== 'PRE_ORDER');
  });

  checkoutForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const entries = getCartEntries();
    if (entries.length === 0) return;

    const orderType = checkoutOrderType.value;
    const pickupTime = orderType === 'PRE_ORDER' ? checkoutPickupTime.value.trim() : null;
    if (orderType === 'PRE_ORDER' && !pickupTime) {
      showToast('Please enter a pickup time for pre-orders', true);
      return;
    }

    try {
      const data = await api.placeOrder({
        items: entries.map(({ item, quantity }) => ({
          menuItemId: item.id,
          quantity,
        })),
        orderType,
        pickupTime,
        paymentMode: checkoutPaymentMode.value,
      });

      state.cart = {};
      checkoutModal.classList.add('hidden');
      checkoutForm.reset();
      launchConfetti();
      showToast(`Order ${data.order.order_number} placed! Server total: ${formatMoney(data.order.subtotal)}`);
      await switchTab('my-orders');
    } catch (err) {
      showToast(err.message, true);
    }
  });

  reviewsCloseBtn.addEventListener('click', () => reviewsModal.classList.add('hidden'));
  receiptCloseBtn.addEventListener('click', () => receiptModal.classList.add('hidden'));
  passwordCloseBtn.addEventListener('click', () => passwordModal.classList.add('hidden'));
  if (readyAlertCloseBtn) {
    readyAlertCloseBtn.addEventListener('click', () => readyAlertModal.classList.add('hidden'));
  }
  if (readyAlertOkBtn) {
    readyAlertOkBtn.addEventListener('click', () => readyAlertModal.classList.add('hidden'));
  }
  if (readyAlertOrdersBtn) {
    readyAlertOrdersBtn.addEventListener('click', async () => {
      readyAlertModal.classList.add('hidden');
      await switchTab('my-orders');
    });
  }
  printReceiptBtn.addEventListener('click', () => window.print());

  function openPasswordModal() {
    if (!state.user) return;
    accountProfileLine.textContent = `${state.user.name} · ${state.user.role}${state.user.usn ? ' · ' + state.user.usn : ''}`;
    changePasswordForm.reset();
    passwordModal.classList.remove('hidden');
  }

  userChip.addEventListener('click', openPasswordModal);
  changePwBtn.addEventListener('click', openPasswordModal);

  changePasswordForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const currentPassword = document.getElementById('cur-password').value;
      const newPassword = document.getElementById('new-password').value;
      await api.changePassword(currentPassword, newPassword);
      passwordModal.classList.add('hidden');
      changePasswordForm.reset();
      showToast('Password updated successfully');
    } catch (err) {
      showToast(err.message, true);
    }
  });

  async function openReviewsModal(menuItemId, itemName) {
    reviewsHeading.textContent = `Reviews: ${itemName}`;
    reviewsBody.innerHTML = '<p class="muted">Loading reviews...</p>';
    reviewsModal.classList.remove('hidden');
    try {
      const data = await api.getMenuReviews(menuItemId);
      const { stats, reviews } = data;
      const headerLine =
        stats.rating_count > 0
          ? `<p style="margin-bottom:0.75rem;"><strong>★ ${stats.avg_rating} / 5</strong> across ${stats.rating_count} review${stats.rating_count === 1 ? '' : 's'}</p>`
          : '<p class="muted" style="margin-bottom:0.75rem;">No student reviews yet for this dish.</p>';
      const listHtml = reviews
        .map(
          (r) => `<div class="checkout-row" style="flex-direction:column;align-items:flex-start;gap:0.2rem;">
            <div><strong>${escapeHtml(r.student_name)}</strong> <span class="tag tag-ok">★ ${r.rating}/5</span></div>
            <div class="muted">${r.comment ? escapeHtml(r.comment) : 'No written comment'}</div>
            <div class="helper-note">${escapeHtml(r.created_at)}</div>
          </div>`
        )
        .join('');
      reviewsBody.innerHTML = headerLine + listHtml;
    } catch (err) {
      reviewsBody.innerHTML = `<p class="toast toast-err">${escapeHtml(err.message)}</p>`;
    }
  }

  function openReceiptModal(orderId) {
    const order =
      state.myOrders.find((o) => o.id === orderId) ||
      state.staffQueue.find((o) => o.id === orderId);
    if (!order) return;

    const lines = order.items
      .map(
        (i) => `<div class="checkout-row">
          <span>${escapeHtml(i.item_name)} &times; ${i.quantity}</span>
          <strong>${formatMoney(i.line_total)}</strong>
        </div>`
      )
      .join('');

    receiptBody.innerHTML = `
      <div class="receipt-token-box">
        <div class="muted">DSATM CANTEEN Token</div>
        <div class="receipt-token-number">${escapeHtml(order.order_number)}</div>
        <div><span class="tag ${statusTagClass(order.status)}">${escapeHtml(order.status)}</span></div>
      </div>
      <div class="checkout-items">${lines}</div>
      <div class="checkout-summary" style="margin-bottom:0.5rem;">
        <span>Total</span>
        <strong>${formatMoney(order.subtotal)}</strong>
      </div>
      <p class="muted">Type: ${escapeHtml(order.order_type)}${order.pickup_time ? ' · Pickup: ' + escapeHtml(order.pickup_time) : ''}</p>
      <p class="muted">Payment: ${escapeHtml(formatPaymentLabel(order.payment_mode))} (${escapeHtml(order.payment_status)})</p>
      <p class="helper-note">Placed: ${escapeHtml(order.created_at)}</p>
    `;
    receiptModal.classList.remove('hidden');
  }

  // Delegated events inside viewRoot
  viewRoot.addEventListener('click', async (e) => {
    const goTabBtn = e.target.closest('[data-go-tab]');
    if (goTabBtn) {
      await switchTab(goTabBtn.dataset.goTab);
      return;
    }

    if (e.target.closest('#hero-signin-btn')) {
      authPanel.classList.remove('hidden');
      document.getElementById('login-identifier')?.focus();
      return;
    }

    const catJumpBtn = e.target.closest('[data-cat-jump]');
    if (catJumpBtn) {
      state.selectedCategory = catJumpBtn.dataset.catJump;
      await switchTab('menu');
      return;
    }

    const comboBtn = e.target.closest('#grab-combo-btn');
    if (comboBtn) {
      const ids = String(comboBtn.dataset.comboIds || '')
        .split(',')
        .map((n) => Number(n))
        .filter((n) => Number.isInteger(n) && n > 0);
      for (const id of ids) {
        adjustCart(id, 1);
      }
      if (getCartEntries().length > 0) {
        openCheckoutModal();
      }
      return;
    }

    if (e.target.closest('#spin-dish-btn')) {
      const avail = state.allMenuItems.filter((i) => i.is_available && i.stock_qty > 0);
      const pool = avail.length > 0 ? avail : state.allMenuItems;
      if (pool.length === 0) {
        showToast('No dishes available to pick right now', true);
        return;
      }
      state.spunItem = pool[Math.floor(Math.random() * pool.length)];
      launchConfetti();
      showToast(`Picked for you: ${state.spunItem.name}!`);
      renderActiveTab();
      return;
    }

    if (e.target.closest('#toggle-veg-btn')) {
      state.vegOnly = !state.vegOnly;
      await loadTabData('menu');
      renderActiveTab();
      return;
    }

    if (e.target.closest('#toggle-available-btn')) {
      state.availableOnly = !state.availableOnly;
      await loadTabData('menu');
      renderActiveTab();
      return;
    }

    if (e.target.closest('#enable-push-btn')) {
      await enableMobilePushAlerts();
      return;
    }

    if (e.target.closest('#test-push-btn')) {
      try {
        const res = await api.sendTestPush();
        playReadyChime();
        const sent = res.result?.sent || 0;
        showToast(
          sent > 0
            ? 'Test alert sent! Check your phone notification tray.'
            : 'No active push subscription found on this device — re-enable alerts.',
          sent === 0
        );
      } catch (err) {
        showToast(err.message || 'Could not send test alert', true);
      }
      return;
    }

    if (e.target.closest('#reset-menu-filters-btn')) {
      state.selectedCategory = 'All';
      state.searchQuery = '';
      state.vegOnly = false;
      state.availableOnly = false;
      state.sortBy = '';
      if (topSearchInput) topSearchInput.value = '';
      await loadTabData('menu');
      renderActiveTab();
      return;
    }

    const reviewsBtn = e.target.closest('[data-open-reviews]');
    if (reviewsBtn) {
      await openReviewsModal(Number(reviewsBtn.dataset.openReviews), reviewsBtn.dataset.itemName);
      return;
    }

    const receiptBtn = e.target.closest('[data-open-receipt]');
    if (receiptBtn) {
      openReceiptModal(Number(receiptBtn.dataset.openReceipt));
      return;
    }

    if (e.target.closest('#export-csv-btn')) {
      try {
        const csv = await api.exportOrdersCsv();
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'canteen-orders.csv';
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
        showToast('Orders CSV downloaded');
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }

    const catBtn = e.target.closest('[data-cat]');
    if (catBtn) {
      state.selectedCategory = catBtn.dataset.cat;
      await loadTabData('menu');
      renderActiveTab();
      return;
    }

    const incBtn = e.target.closest('[data-cart-inc]');
    if (incBtn) {
      adjustCart(Number(incBtn.dataset.cartInc), 1);
      return;
    }

    const decBtn = e.target.closest('[data-cart-dec]');
    if (decBtn) {
      adjustCart(Number(decBtn.dataset.cartDec), -1);
      return;
    }

    if (e.target.closest('#refresh-queue-btn')) {
      await loadTabData('public-queue');
      renderActiveTab();
      return;
    }

    if (e.target.closest('#refresh-staff-queue-btn')) {
      await loadTabData('staff-queue');
      renderActiveTab();
      return;
    }

    const staffFilterBtn = e.target.closest('[data-staff-filter]');
    if (staffFilterBtn) {
      state.staffStatusFilter = staffFilterBtn.dataset.staffFilter;
      await loadTabData('staff-queue');
      renderActiveTab();
      return;
    }

    const cancelBtn = e.target.closest('[data-cancel-order]');
    if (cancelBtn) {
      try {
        const id = Number(cancelBtn.dataset.cancelOrder);
        await api.cancelOrder(id);
        showToast('Order cancelled and stock restored');
        await loadTabData(state.activeTab);
        renderActiveTab();
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }

    const statusBtn = e.target.closest('[data-next-status]');
    if (statusBtn) {
      try {
        const [id, status] = statusBtn.dataset.nextStatus.split(':');
        await api.updateOrderStatus(Number(id), status);
        showToast(`Order updated to ${status}`);
        await loadTabData('staff-queue');
        renderActiveTab();
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }

    const paidBtn = e.target.closest('[data-mark-paid]');
    if (paidBtn) {
      try {
        await api.updatePaymentStatus(Number(paidBtn.dataset.markPaid), 'PAID');
        showToast('Payment marked as PAID');
        await loadTabData('staff-queue');
        renderActiveTab();
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }

    const availBtn = e.target.closest('[data-toggle-avail]');
    if (availBtn) {
      try {
        const [id, nextAvail] = availBtn.dataset.toggleAvail.split(':');
        await api.updateStock(Number(id), { is_available: Number(nextAvail) === 1 });
        showToast('Availability updated');
        await loadTabData('stock');
        renderActiveTab();
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }

    const editMenuBtn = e.target.closest('[data-edit-menu]');
    if (editMenuBtn) {
      state.editingMenuItemId = Number(editMenuBtn.dataset.editMenu);
      renderActiveTab();
      return;
    }

    if (e.target.closest('#cancel-edit-menu-btn')) {
      state.editingMenuItemId = null;
      renderActiveTab();
      return;
    }

    const archiveBtn = e.target.closest('[data-archive-menu]');
    if (archiveBtn) {
      try {
        await api.archiveMenuItem(Number(archiveBtn.dataset.archiveMenu));
        showToast('Menu item archived');
        await loadTabData('manage-menu');
        renderActiveTab();
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }

    const restoreBtn = e.target.closest('[data-restore-menu]');
    if (restoreBtn) {
      try {
        await api.updateMenuItem(Number(restoreBtn.dataset.restoreMenu), { is_active: 1 });
        showToast('Menu item restored');
        await loadTabData('manage-menu');
        renderActiveTab();
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }

    const userStatusBtn = e.target.closest('[data-toggle-user-status]');
    if (userStatusBtn) {
      try {
        const [id, activeStr] = userStatusBtn.dataset.toggleUserStatus.split(':');
        const nextActive = activeStr === 'true';
        await api.toggleUserStatus(Number(id), nextActive);
        showToast(`Account ${nextActive ? 'reactivated' : 'deactivated'}`);
        await loadTabData('users');
        renderActiveTab();
      } catch (err) {
        showToast(err.message, true);
      }
    }
  });

  let searchTimer = null;
  if (topSearchInput) {
    topSearchInput.addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(async () => {
        if (state.activeTab !== 'menu') {
          state.activeTab = 'menu';
          updateHeaderAndNav();
        }
        await loadTabData('menu');
        renderActiveTab();
      }, 220);
    });
  }

  viewRoot.addEventListener('change', async (e) => {
    if (e.target.id === 'menu-sort-select') {
      state.sortBy = e.target.value;
      await loadTabData('menu');
      renderActiveTab();
    }
  });

  viewRoot.addEventListener('submit', async (e) => {
    const feedbackForm = e.target.closest('[data-feedback-form]');
    if (feedbackForm) {
      e.preventDefault();
      try {
        const orderItemId = Number(feedbackForm.dataset.feedbackForm);
        const rating = Number(feedbackForm.rating.value);
        const comment = feedbackForm.comment.value.trim();
        await api.submitFeedback({ orderItemId, rating, comment });
        showToast('Thank you for your feedback!');
        await loadTabData('my-orders');
        renderActiveTab();
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }

    const stockForm = e.target.closest('[data-stock-form]');
    if (stockForm) {
      e.preventDefault();
      try {
        const id = Number(stockForm.dataset.stockForm);
        const stockQty = Number(stockForm.stock_qty.value);
        await api.updateStock(id, { stock_qty: stockQty });
        showToast('Stock updated');
        await loadTabData('stock');
        renderActiveTab();
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }

    if (e.target.id === 'admin-menu-form') {
      e.preventDefault();
      const f = e.target;
      const payload = {
        name: f.name.value.trim(),
        category: f.category.value.trim(),
        price: Number(f.price.value),
        stock_qty: Number(f.stock_qty.value),
        is_veg: Number(f.is_veg.value) === 1,
        description: f.description.value.trim(),
        image_url: f.image_url.value.trim(),
      };
      try {
        if (state.editingMenuItemId) {
          await api.updateMenuItem(state.editingMenuItemId, payload);
          showToast('Menu item updated');
          state.editingMenuItemId = null;
        } else {
          await api.createMenuItem(payload);
          showToast('Menu item created');
        }
        await loadTabData('manage-menu');
        renderActiveTab();
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }

    if (e.target.id === 'admin-user-form') {
      e.preventDefault();
      const f = e.target;
      try {
        await api.createAdminUser({
          name: f.name.value.trim(),
          role: f.role.value,
          phone: f.phone.value.trim(),
          usn: f.usn.value.trim() || null,
          password: f.password.value,
        });
        showToast('User account created');
        await loadTabData('users');
        renderActiveTab();
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }

    const resetPwForm = e.target.closest('[data-reset-pw-form]');
    if (resetPwForm) {
      e.preventDefault();
      try {
        const userId = Number(resetPwForm.dataset.resetPwForm);
        const newPassword = resetPwForm.newPassword.value;
        await api.resetUserPassword(userId, newPassword);
        resetPwForm.reset();
        showToast('Password reset successfully');
      } catch (err) {
        showToast(err.message, true);
      }
    }
  });

  function syncBrandText() {
    document.title = CONFIG.brandName;
    if (splashBrand) splashBrand.textContent = CONFIG.brandName;
    if (headerBrandName) headerBrandName.textContent = CONFIG.brandName;
    if (headerBrandSub) headerBrandSub.textContent = CONFIG.tagline;
    if (locationChipText) locationChipText.textContent = `${CONFIG.location.split('·')[0].trim()} · 8 AM–6 PM`;
    const authTitleEl = document.getElementById('auth-title');
    if (authTitleEl) authTitleEl.textContent = `Sign In to ${CONFIG.brandName}`;
  }

  function startQuoteRotation() {
    const quotes = CONFIG.quotes && CONFIG.quotes.length ? CONFIG.quotes : ['Fresh campus food made daily.'];
    setInterval(() => {
      state.quoteIndex = (state.quoteIndex + 1) % quotes.length;
      const nextQuote = quotes[state.quoteIndex];
      if (splashQuote && !sessionSplash.classList.contains('hidden')) {
        splashQuote.classList.remove('quote-fade');
        void splashQuote.offsetWidth;
        splashQuote.textContent = `“${nextQuote}”`;
        splashQuote.classList.add('quote-fade');
      }
      const heroQuoteEl = document.getElementById('hero-quote');
      if (heroQuoteEl) {
        heroQuoteEl.classList.remove('quote-fade');
        void heroQuoteEl.offsetWidth;
        heroQuoteEl.textContent = `“${nextQuote}”`;
        heroQuoteEl.classList.add('quote-fade');
      }
    }, 3400);
  }

  function initSessionSplash() {
    if (!sessionSplash) return;
    const alreadySeen = sessionStorage.getItem(SPLASH_SESSION_KEY) === '1';
    if (alreadySeen || state.user) {
      sessionSplash.classList.add('hidden');
      return;
    }

    const quotes = CONFIG.quotes && CONFIG.quotes.length ? CONFIG.quotes : ['Fresh campus food made daily.'];
    if (splashQuote) {
      splashQuote.textContent = `“${quotes[0]}”`;
      splashQuote.classList.add('quote-fade');
    }
    sessionSplash.classList.remove('hidden');

    let autoTimer = null;
    const dismissSplash = () => {
      if (autoTimer) clearTimeout(autoTimer);
      sessionStorage.setItem(SPLASH_SESSION_KEY, '1');
      sessionSplash.classList.add('hidden');
    };

    if (splashStartBtn) {
      splashStartBtn.addEventListener('click', dismissSplash, { once: true });
    }
    autoTimer = setTimeout(dismissSplash, 3200);
  }

  if (brandHomeBtn) {
    brandHomeBtn.addEventListener('click', () => {
      if (state.user && (state.user.role === 'STAFF' || state.user.role === 'ADMIN')) {
        switchTab(getTabsForRole(state.user.role)[0].id);
      } else {
        switchTab('home');
      }
    });
  }

  // Boot sequence
  (async function boot() {
    initTheme();
    syncBrandText();
    updateOpenStatus();
    setInterval(updateOpenStatus, 60000);
    await initPushSupport();
    await checkHealth();
    await restoreSession();
    if (state.user && state.user.role === 'STUDENT') {
      const requestedTab = new URLSearchParams(window.location.search).get('tab');
      if (requestedTab === 'my-orders' || requestedTab === 'public-queue') {
        state.activeTab = requestedTab;
      }
      const myData = await api.getMyOrders().catch(() => ({ orders: [] }));
      state.myOrders = myData.orders || [];
      checkStudentReadyOrders(state.myOrders, false);
      await syncPushSubscriptionState();
    }
    updateHeaderAndNav();
    initSessionSplash();
    startQuoteRotation();
    await loadTabData(state.activeTab);
    renderActiveTab();
    setupPolling();
  })();
})();
