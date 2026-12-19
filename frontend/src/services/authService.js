import api from './api'

export const authService = {
  register: (payload) => api.post('/auth/register/', payload).then((r) => r.data),
  login: (payload) => api.post('/auth/login/', payload).then((r) => r.data),
  getProfile: () => api.get('/auth/profile/').then((r) => r.data),
  updateProfile: (payload) => api.put('/auth/profile/', payload).then((r) => r.data),
  changePassword: (payload) => api.post('/auth/change-password/', payload).then((r) => r.data),
  forgotPassword: (payload) => api.post('/auth/forgot-password/', payload).then((r) => r.data),
  verifyResetOtp: (payload) => api.post('/auth/verify-reset-otp/', payload).then((r) => r.data),
  resetCustomerPassword: (payload) =>
    api.post('/auth/reset-password/', payload).then((r) => r.data),
  verifyAdminRecovery: (payload) =>
    api.post('/auth/admin-recovery/verify/', payload).then((r) => r.data),
  resetAdminPassword: (payload) =>
    api.post('/auth/admin-recovery/reset/', payload).then((r) => r.data),
}
