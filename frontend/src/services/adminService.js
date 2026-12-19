import api from './api'
import { emitSyncEvent } from '../utils/liveSync'

export const adminService = {
  getDashboard: () => api.get('/admin/dashboard/').then((r) => r.data),
  getReports: (params = {}) => api.get('/admin/reports/', { params }).then((r) => r.data),
  getInventory: () => api.get('/admin/inventory/').then((r) => r.data),
  getCustomers: (params = {}) => api.get('/customers/', { params }).then((r) => r.data),
  getCustomerById: (id) => api.get(`/customers/${id}/`).then((r) => r.data),
  updateCustomer: (id, payload) =>
    api.put(`/customers/${id}/`, payload).then((r) => {
      emitSyncEvent(['customers', 'dashboard'])
      return r.data
    }),
  toggleCustomerStatus: (id, isActive) =>
    api.patch(`/customers/${id}/status/`, { is_active: isActive }).then((r) => {
      emitSyncEvent(['customers', 'dashboard'])
      return r.data
    }),

  listCoupons: () => api.get('/coupons/').then((r) => r.data),
  createCoupon: (payload) =>
    api.post('/coupons/', payload).then((r) => {
      emitSyncEvent(['coupons', 'offers'])
      return r.data
    }),
  updateCoupon: (id, payload) =>
    api.put(`/coupons/${id}/`, payload).then((r) => {
      emitSyncEvent(['coupons', 'offers'])
      return r.data
    }),
  deleteCoupon: (id) =>
    api.delete(`/coupons/${id}/`).then((r) => {
      emitSyncEvent(['coupons', 'offers'])
      return r.data
    }),

  getDeliveries: (params = {}) => api.get('/admin/deliveries/', { params }).then((r) => r.data),
  updateDelivery: (orderId, payload) =>
    api.patch(`/orders/${orderId}/delivery/`, payload).then((r) => {
      emitSyncEvent(['orders', 'deliveries', 'notifications', 'dashboard'])
      return r.data
    }),

  getNotifications: (params = {}) => api.get('/admin/notifications/', { params }).then((r) => r.data),
  markNotificationRead: (id) =>
    api.patch(`/admin/notifications/${id}/read/`).then((r) => r.data),
  markAllNotificationsRead: () =>
    api.post('/admin/notifications/read-all/').then((r) => r.data),

  getReviews: (params = {}) => api.get('/admin/reviews/', { params }).then((r) => r.data),
  updateReview: (id, payload) =>
    api.patch(`/admin/reviews/${id}/`, payload).then((r) => {
      emitSyncEvent(['reviews', 'products'])
      return r.data
    }),
  deleteReview: (id) =>
    api.delete(`/admin/reviews/${id}/`).then((r) => {
      emitSyncEvent(['reviews', 'products'])
      return r.data
    }),

  getSettings: () => api.get('/admin/settings/').then((r) => r.data),
  updateSettings: (payload) =>
    api.put('/admin/settings/', payload).then((r) => {
      emitSyncEvent(['settings', 'dashboard', 'inventory'])
      return r.data
    }),
}
