import api from './api'

export const contactService = {
  getBusinessInfo: () => api.get('/contact/').then((r) => r.data),
  submitContact: (payload) => api.post('/contact/', payload).then((r) => r.data),
  subscribeNewsletter: (email) => api.post('/newsletter/', { email }).then((r) => r.data),
}
