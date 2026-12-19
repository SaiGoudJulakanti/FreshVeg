import api from './api'
import { emitSyncEvent } from '../utils/liveSync'

export const productService = {
  list: (params = {}) => api.get('/products/', { params }).then((r) => r.data),
  getById: (id) => api.get(`/products/${id}/`).then((r) => r.data),
  validateCart: (items) => api.post('/products/validate-cart/', { items }).then((r) => r.data),
  create: (payload) =>
    api.post('/products/', payload).then((r) => {
      emitSyncEvent(['products', 'inventory', 'offers', 'dashboard'])
      return r.data
    }),
  update: (id, payload) =>
    api.put(`/products/${id}/`, payload).then((r) => {
      emitSyncEvent(['products', 'inventory', 'offers', 'dashboard'])
      return r.data
    }),
  remove: (id) =>
    api.delete(`/products/${id}/`).then((r) => {
      emitSyncEvent(['products', 'inventory', 'offers', 'dashboard'])
      return r.data
    }),
}
