import api from './api'
import { emitSyncEvent } from '../utils/liveSync'

export const customerPortalService = {
  // Wishlist
  getWishlist: () => api.get('/customer/wishlist/').then((r) => r.data),
  toggleWishlist: (productId, action = 'toggle') =>
    api.post('/customer/wishlist/', { product_id: productId, action }).then((r) => r.data),
  syncWishlistIds: (productIds) =>
    api.post('/customer/wishlist/', { product_ids: productIds }).then((r) => r.data),
  removeFromWishlist: (productId) =>
    api.delete(`/customer/wishlist/${productId}/`).then((r) => r.data),

  // Cart Sync
  getCart: () => api.get('/customer/cart/').then((r) => r.data),
  syncCart: (items) => api.put('/customer/cart/', { items }).then((r) => r.data),
  clearServerCart: () => api.delete('/customer/cart/').then((r) => r.data),

  // Delivery Addresses
  getAddresses: () => api.get('/customer/addresses/').then((r) => r.data),
  createAddress: (payload) => api.post('/customer/addresses/', payload).then((r) => r.data),
  updateAddress: (id, payload) => api.put(`/customer/addresses/${id}/`, payload).then((r) => r.data),
  deleteAddress: (id) => api.delete(`/customer/addresses/${id}/`).then((r) => r.data),

  // Customer Notifications
  getNotifications: (params = {}) =>
    api.get('/customer/notifications/', { params }).then((r) => r.data),
  markNotificationRead: (id) =>
    api.patch(`/customer/notifications/${id}/read/`).then((r) => r.data),
  markAllNotificationsRead: () =>
    api.post('/customer/notifications/read-all/').then((r) => r.data),

  // Customer Support & FAQs
  getSupport: () => api.get('/customer/support/').then((r) => r.data),
  createSupportTicket: (payload) => api.post('/customer/support/', payload).then((r) => r.data),

  // Product Reviews
  getProductReviews: (productId) =>
    api.get(`/products/${productId}/reviews/`).then((r) => r.data),
  submitProductReview: (productId, payload) =>
    api.post(`/products/${productId}/reviews/`, payload).then((r) => {
      emitSyncEvent(['reviews', 'products'])
      return r.data
    }),

  // Public Offers
  getOffers: () => api.get('/offers/').then((r) => r.data),
}
