// Thin API client with JWT token persistence and safe error handling
(function attachApi(global) {
  const TOKEN_KEY = 'smart_canteen_token';

  function getToken() {
    return localStorage.getItem(TOKEN_KEY) || '';
  }

  function setToken(token) {
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
  }

  async function request(url, options = {}) {
    const headers = Object.assign(
      { 'Content-Type': 'application/json' },
      options.headers || {}
    );

    const token = getToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const res = await fetch(url, {
      method: options.method || 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });

    if (options.rawText) {
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `Request failed (${res.status})`);
      }
      return res.text();
    }

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }

    return data;
  }

  global.CanteenApi = {
    getToken,
    setToken,
    health: () => request('/api/health'),
    login: (identifier, password) =>
      request('/api/auth/login', { method: 'POST', body: { identifier, password } }),
    staffLogin: (identifier, password) =>
      request('/api/auth/staff-login', { method: 'POST', body: { identifier, password } }),
    register: (payload) =>
      request('/api/auth/register', { method: 'POST', body: payload }),
    me: () => request('/api/auth/me'),
    changePassword: async (currentPassword, newPassword) => {
      const data = await request('/api/auth/change-password', {
        method: 'POST',
        body: { currentPassword, newPassword },
      });
      if (data.token) setToken(data.token);
      return data;
    },

    getMenu: (params = {}) => {
      const q = new URLSearchParams();
      if (params.category && params.category !== 'All') q.set('category', params.category);
      if (params.search) q.set('search', params.search);
      if (params.availableOnly) q.set('availableOnly', 'true');
      if (params.vegOnly) q.set('vegOnly', 'true');
      if (params.sort) q.set('sort', params.sort);
      const qs = q.toString();
      return request(`/api/menu${qs ? '?' + qs : ''}`);
    },
    getManageMenu: () => request('/api/menu/manage'),
    createMenuItem: (payload) =>
      request('/api/menu', { method: 'POST', body: payload }),
    updateMenuItem: (id, payload) =>
      request(`/api/menu/${id}`, { method: 'PATCH', body: payload }),
    updateStock: (id, payload) =>
      request(`/api/menu/${id}/stock`, { method: 'PATCH', body: payload }),
    archiveMenuItem: (id) =>
      request(`/api/menu/${id}`, { method: 'DELETE' }),

    getPublicQueue: () => request('/api/orders/public-queue'),
    placeOrder: (payload) =>
      request('/api/orders', { method: 'POST', body: payload }),
    getMyOrders: () => request('/api/orders/my'),
    getStaffQueue: (status = 'ACTIVE') =>
      request(`/api/orders/queue?status=${encodeURIComponent(status)}`),
    updateOrderStatus: (id, status, note) =>
      request(`/api/orders/${id}/status`, { method: 'PATCH', body: { status, note } }),
    cancelOrder: (id, note) =>
      request(`/api/orders/${id}/cancel`, { method: 'POST', body: { note } }),
    updatePaymentStatus: (id, paymentStatus) =>
      request(`/api/orders/${id}/payment`, { method: 'PATCH', body: { paymentStatus } }),

    submitFeedback: (payload) =>
      request('/api/feedback', { method: 'POST', body: payload }),
    getAllFeedback: () => request('/api/feedback'),
    getMenuReviews: (menuItemId) => request(`/api/feedback/menu/${menuItemId}`),

    getAdminSummary: () => request('/api/admin/summary'),
    getAdminUsers: () => request('/api/admin/users'),
    createAdminUser: (payload) =>
      request('/api/admin/users', { method: 'POST', body: payload }),
    toggleUserStatus: (id, isActive) =>
      request(`/api/admin/users/${id}/status`, {
        method: 'PATCH',
        body: { is_active: isActive },
      }),
    resetUserPassword: (id, newPassword) =>
      request(`/api/admin/users/${id}/reset-password`, {
        method: 'POST',
        body: { newPassword },
      }),
    exportOrdersCsv: () => request('/api/admin/export-orders', { rawText: true }),

    getVapidPublicKey: () => request('/api/notifications/vapid-public-key'),
    getPushStatus: () => request('/api/notifications/status'),
    subscribePush: (subscription) =>
      request('/api/notifications/subscribe', { method: 'POST', body: { subscription } }),
    unsubscribePush: (endpoint) =>
      request('/api/notifications/unsubscribe', { method: 'POST', body: { endpoint } }),
    sendTestPush: () =>
      request('/api/notifications/test', { method: 'POST' }),
  };
})(window);
