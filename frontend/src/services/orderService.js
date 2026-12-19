import api from './api'
import { emitSyncEvent } from '../utils/liveSync'

export const orderService = {
  create: (payload) =>
    api.post('/orders/', payload).then((r) => {
      emitSyncEvent(['orders', 'products', 'inventory', 'coupons', 'notifications', 'dashboard'])
      return r.data
    }),
  list: (params = {}) => api.get('/orders/', { params }).then((r) => r.data),
  getById: (id) => api.get(`/orders/${id}/`).then((r) => r.data),
  updateStatus: (id, orderStatus) =>
    api.patch(`/orders/${id}/status/`, { order_status: orderStatus }).then((r) => {
      emitSyncEvent(['orders', 'inventory', 'notifications', 'dashboard'])
      return r.data
    }),
  cancel: (id) =>
    api.post(`/orders/${id}/cancel/`).then((r) => {
      emitSyncEvent(['orders', 'products', 'inventory', 'coupons', 'notifications', 'dashboard'])
      return r.data
    }),
  validateCoupon: (code, subtotal, items = null) =>
    api
      .post('/coupons/validate/', items ? { code, subtotal, items } : { code, subtotal })
      .then((r) => r.data),
}
