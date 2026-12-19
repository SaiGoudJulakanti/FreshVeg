import { useCallback, useEffect, useState } from 'react'
import { Eye, EyeOff, MessageSquare, Search, Star, Trash2 } from 'lucide-react'
import ConfirmDialog from '../../components/ConfirmDialog'
import { TableSkeleton } from '../../components/Skeleton'
import { useToast } from '../../context/ToastContext'
import { useDebounce } from '../../hooks/useDebounce'
import { useLiveSync } from '../../hooks/useLiveSync'
import { adminService } from '../../services/adminService'
import { formatDate, getErrorMessage, resolveImageUrl } from '../../utils/formatters'

export default function AdminReviews() {
  const { showToast } = useToast()
  const [reviews, setReviews] = useState([])
  const [search, setSearch] = useState('')
  const [ratingFilter, setRatingFilter] = useState('All')
  const debouncedSearch = useDebounce(search, 250)
  const [loading, setLoading] = useState(true)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const loadReviews = useCallback(async () => {
    setLoading(true)
    try {
      const params = {}
      if (debouncedSearch.trim()) params.search = debouncedSearch.trim()
      if (ratingFilter !== 'All') params.rating = ratingFilter
      const res = await adminService.getReviews(params)
      setReviews(res.reviews || [])
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to load customer reviews.'), 'error')
    } finally {
      setLoading(false)
    }
  }, [debouncedSearch, ratingFilter, showToast])

  useEffect(() => {
    loadReviews()
  }, [loadReviews])

  useLiveSync(loadReviews, ['reviews'], 30000)

  async function handleToggleVisibility(review) {
    try {
      const res = await adminService.updateReview(review.id, {
        is_visible: !review.is_visible,
      })
      setReviews((prev) =>
        prev.map((r) => (r.id === review.id ? { ...r, is_visible: res.review.is_visible } : r))
      )
      showToast(
        res.review.is_visible ? 'Review published to storefront.' : 'Review hidden from storefront.',
        'success'
      )
    } catch (err) {
      showToast(getErrorMessage(err), 'error')
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await adminService.deleteReview(deleteTarget.id)
      setReviews((prev) => prev.filter((r) => r.id !== deleteTarget.id))
      showToast('Review deleted permanently.', 'info')
      setDeleteTarget(null)
    } catch (err) {
      showToast(getErrorMessage(err), 'error')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div>
      <div className="admin-page-head">
        <div>
          <span className="section-eyebrow">Feedback</span>
          <h1>Reviews &amp; Ratings Moderation</h1>
          <p>Review customer feedback, hide/publish ratings, and remove inappropriate reviews.</p>
        </div>
      </div>

      <div className="admin-toolbar">
        <div className="admin-toolbar-filters">
          <div className="admin-search-wrap">
            <Search size={16} />
            <input
              type="search"
              className="form-input"
              placeholder="Search product, customer, or comment..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <select
            className="form-select"
            style={{ width: 'auto', minWidth: 160 }}
            value={ratingFilter}
            onChange={(e) => setRatingFilter(e.target.value)}
            aria-label="Filter by star rating"
          >
            <option value="All">All Ratings</option>
            <option value="5">5 Stars</option>
            <option value="4">4 Stars</option>
            <option value="3">3 Stars</option>
            <option value="2">2 Stars</option>
            <option value="1">1 Star</option>
          </select>
        </div>

        <span style={{ fontSize: 13, color: 'var(--fv-text-muted)', fontWeight: 600 }}>
          {reviews.length} review{reviews.length === 1 ? '' : 's'}
        </span>
      </div>

      {loading ? (
        <TableSkeleton rows={5} cols={6} />
      ) : reviews.length === 0 ? (
        <div className="state-box">
          <MessageSquare size={40} color="#16834a" style={{ margin: '0 auto' }} />
          <h3>No customer reviews found</h3>
          <p>Verified buyers can rate and review vegetables after placing an order.</p>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Customer</th>
                <th>Rating</th>
                <th>Comment</th>
                <th>Status</th>
                <th>Date</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {reviews.map((rev) => (
                <tr key={rev.id}>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <img
                        src={resolveImageUrl(rev.product_image)}
                        alt={rev.product_name}
                        style={{ width: 42, height: 36, objectFit: 'cover', borderRadius: 8 }}
                      />
                      <strong>{rev.product_name}</strong>
                    </div>
                  </td>
                  <td>
                    <strong>{rev.customer_name}</strong>
                    <div style={{ fontSize: 11.5, color: 'var(--fv-text-muted)' }}>
                      Verified Buyer
                    </div>
                  </td>
                  <td>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#d97706', fontWeight: 700 }}>
                      <Star size={14} fill="#f59e0b" /> {rev.rating} / 5
                    </span>
                  </td>
                  <td style={{ maxWidth: 320, fontSize: 13 }}>{rev.comment}</td>
                  <td>
                    <span className={`badge ${rev.is_visible ? 'badge-green' : 'badge-muted'}`}>
                      {rev.is_visible ? 'Published' : 'Hidden'}
                    </span>
                  </td>
                  <td style={{ fontSize: 12.5, whiteSpace: 'nowrap' }}>
                    {formatDate(rev.created_at)}
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <div style={{ display: 'inline-flex', gap: 8 }}>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => handleToggleVisibility(rev)}
                      >
                        {rev.is_visible ? <EyeOff size={14} /> : <Eye size={14} />}
                        {rev.is_visible ? 'Hide' : 'Publish'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => setDeleteTarget(rev)}
                      >
                        <Trash2 size={14} /> Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title="Delete Review"
        message={`Permanently delete ${deleteTarget?.customer_name || 'this'} customer's review for ${deleteTarget?.product_name || 'product'}?`}
        confirmLabel="Delete Review"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  )
}
