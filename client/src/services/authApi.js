const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, '');
const TOKEN_KEY = 'markethub-auth-token';

async function request(endpoint, options = {}) {
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers: {
      ...(options.body && !isFormData ? { 'Content-Type': 'application/json' } : {}),
      ...(localStorage.getItem(TOKEN_KEY) ? { Authorization: `Bearer ${localStorage.getItem(TOKEN_KEY)}` } : {}),
      ...options.headers,
    },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.success !== true) throw new Error(payload.message || 'Authentication request failed.');
  return payload.data;
}

const signup = (account) => request('/auth/signup', { method: 'POST', body: JSON.stringify(account) });
const login = (credentials) => request('/auth/login', { method: 'POST', body: JSON.stringify(credentials) });
const fetchMe = (options) => request('/auth/me', options);
const fetchUsers = (options) => request('/auth/users', options);
const updateUserStatus = (id, status) => request(`/auth/users/${encodeURIComponent(id)}/status`, {
  method: 'PATCH',
  body: JSON.stringify({ status }),
});
async function uploadProfileImage(file) {
  const formData = new FormData();
  formData.append('image', file);
  const data = await request('/uploads/profile-image', {
    method: 'POST',
    body: formData,
  });
  if (!data?.user || typeof data.user !== 'object') {
    throw new Error('The profile image service returned an invalid user.');
  }
  return data.user;
}

async function removeProfileImage() {
  const data = await request('/uploads/profile-image', { method: 'DELETE' });
  if (!data?.user || typeof data.user !== 'object') {
    throw new Error('The profile image service returned an invalid user.');
  }
  return data.user;
}

export {
  TOKEN_KEY,
  fetchMe,
  fetchUsers,
  login,
  removeProfileImage,
  signup,
  updateUserStatus,
  uploadProfileImage,
};
