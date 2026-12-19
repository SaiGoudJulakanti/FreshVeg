export function formatINR(amount) {
  const num = Number(amount || 0)
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`
}

export function formatDate(isoString) {
  if (!isoString) return '—'
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

export function formatDateTime(isoString) {
  if (!isoString) return '—'
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export const FALLBACK_PRODUCE_IMAGE =
  'https://images.unsplash.com/photo-1540420773420-3366772f4999?w=700&auto=format&fit=crop&q=80'

export function resolveImageUrl(url) {
  if (!url) {
    return FALLBACK_PRODUCE_IMAGE
  }
  if (url.startsWith('http://') || url.startsWith('https://')) {
    return url
  }
  // Resolve relative /media/... URL against configured backend origin
  const apiUrl =
    import.meta.env.VITE_API_URL ||
    import.meta.env.VITE_API_BASE_URL ||
    'http://localhost:5002/api'
  const derivedOrigin = apiUrl.startsWith('http') ? apiUrl.replace(/\/api\/?$/, '') : ''
  const apiOrigin = import.meta.env.VITE_API_ORIGIN || derivedOrigin
  return `${apiOrigin}${url}`
}

export function handleImageError(event) {
  const img = event?.currentTarget
  if (!img || img.dataset.fallbackApplied === '1') return
  img.dataset.fallbackApplied = '1'
  img.src = FALLBACK_PRODUCE_IMAGE
}

export function getStatusBadgeClass(status) {
  switch (status) {
    case 'Delivered':
    case 'PAID':
      return 'badge-green'
    case 'Cancelled':
    case 'REFUNDED':
      return 'badge-danger'
    case 'Pending':
    case 'PENDING':
      return 'badge-warning'
    case 'Confirmed':
    case 'Processing':
    case 'Packed':
    case 'Shipped':
    case 'Out for Delivery':
      return 'badge-info'
    default:
      return 'badge-muted'
  }
}

export function getErrorMessage(error, fallback = 'Something went wrong. Please try again.') {
  if (error?.response?.data?.error) return error.response.data.error
  if (error?.response?.data?.detail) return error.response.data.detail
  if (error?.message) return error.message
  return fallback
}
