import api from './api'
import { emitSyncEvent } from '../utils/liveSync'

export const categoryService = {
  list: (params = {}) => api.get('/categories/', { params }).then((r) => r.data),
  create: (payload) => {
    const isForm = payload instanceof FormData
    return api
      .post('/categories/', payload, {
        headers: isForm ? { 'Content-Type': 'multipart/form-data' } : undefined,
      })
      .then((r) => {
        emitSyncEvent(['categories', 'products', 'dashboard'])
        return r.data
      })
  },
  update: (id, payload) => {
    const isForm = payload instanceof FormData
    return api
      .put(`/categories/${id}/`, payload, {
        headers: isForm ? { 'Content-Type': 'multipart/form-data' } : undefined,
      })
      .then((r) => {
        emitSyncEvent(['categories', 'products', 'dashboard'])
        return r.data
      })
  },
  remove: (id, reassignTo) =>
    api
      .delete(`/categories/${id}/`, {
        params: reassignTo ? { reassign_to: reassignTo } : {},
      })
      .then((r) => {
        emitSyncEvent(['categories', 'products', 'dashboard'])
        return r.data
      }),
}
