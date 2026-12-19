import { useCallback, useEffect, useState } from 'react'
import { Edit3, Plus, Search, Tag, Trash2 } from 'lucide-react'
import ConfirmDialog from '../../components/ConfirmDialog'
import Modal from '../../components/Modal'
import { TableSkeleton } from '../../components/Skeleton'
import { useToast } from '../../context/ToastContext'
import { adminService } from '../../services/adminService'
import { categoryService } from '../../services/categoryService'
import { formatDate, formatINR, getErrorMessage } from '../../utils/formatters'

const INITIAL_FORM = {
  code: '',
  description: '',
  discount_type: 'percentage',
  discount_value: '',
  max_discount: '',
  min_order_amount: '0',
  usage_limit: '',
  expires_at: '',
  category_id: '',
  first_order_only: false,
  is_active: true,
}

export default function AdminCoupons() {
  const { showToast } = useToast()
  const [coupons, setCoupons] = useState([])
  const [categories, setCategories] = useState([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)

  const [modalOpen, setModalOpen] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(INITIAL_FORM)
  const [saving, setSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const loadCoupons = useCallback(async () => {
    setLoading(true)
    try {
      const res = await adminService.listCoupons()
      setCoupons(res.coupons || [])
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to load coupons.'), 'error')
    } finally {
      setLoading(false)
    }
  }, [showToast])

  useEffect(() => {
    loadCoupons()
    categoryService
      .list()
      .then((res) => setCategories(res.categories || []))
      .catch(() => {})
  }, [loadCoupons])

  const filteredCoupons = coupons.filter((c) => {
    const q = search.trim().toLowerCase()
    if (!q) return true
    return (
      c.code.toLowerCase().includes(q) ||
      (c.description || '').toLowerCase().includes(q)
    )
  })

  function openCreate() {
    setEditingId(null)
    setForm(INITIAL_FORM)
    setModalOpen(true)
  }

  function openEdit(c) {
    setEditingId(c.id)
    setForm({
      code: c.code || '',
      description: c.description || '',
      discount_type: c.discount_type || 'percentage',
      discount_value: c.discount_value ?? '',
      max_discount: c.max_discount ?? '',
      min_order_amount: c.min_order_amount ?? '0',
      usage_limit: c.usage_limit ?? '',
      expires_at: c.expires_at ? String(c.expires_at).slice(0, 10) : '',
      category_id: c.category_id || '',
      first_order_only: Boolean(c.first_order_only),
      is_active: Boolean(c.is_active),
    })
    setModalOpen(true)
  }

  async function handleSave(e) {
    e.preventDefault()
    setSaving(true)
    try {
      const payload = {
        ...form,
        code: form.code.trim().toUpperCase(),
        max_discount: form.max_discount === '' ? null : Number(form.max_discount),
        min_order_amount: Number(form.min_order_amount || 0),
        discount_value: Number(form.discount_value),
        usage_limit: form.usage_limit === '' ? null : Number(form.usage_limit),
        expires_at: form.expires_at || null,
        category_id: form.category_id || null,
        first_order_only: Boolean(form.first_order_only),
      }
      if (editingId) {
        await adminService.updateCoupon(editingId, payload)
        showToast('Coupon updated successfully.', 'success')
      } else {
        await adminService.createCoupon(payload)
        showToast('Coupon created successfully.', 'success')
      }
      setModalOpen(false)
      await loadCoupons()
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to save coupon.'), 'error')
    } finally {
      setSaving(false)
    }
  }

  async function handleToggleActive(c) {
    try {
      await adminService.updateCoupon(c.id, { is_active: !c.is_active })
      showToast(`Coupon ${c.code} ${!c.is_active ? 'activated' : 'deactivated'}.`, 'success')
      await loadCoupons()
    } catch (err) {
      showToast(getErrorMessage(err), 'error')
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await adminService.deleteCoupon(deleteTarget.id)
      showToast(`Coupon ${deleteTarget.code} deleted.`, 'info')
      setDeleteTarget(null)
      await loadCoupons()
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
          <span className="section-eyebrow">Promotions</span>
          <h1>Coupons &amp; Discounts</h1>
          <p>Create discount codes, set expiry rules, minimum order values, and track usage.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={openCreate}>
          <Plus size={17} /> Create Coupon
        </button>
      </div>

      <div className="admin-toolbar">
        <div className="admin-toolbar-filters">
          <div className="admin-search-wrap">
            <Search size={16} />
            <input
              type="search"
              className="form-input"
              placeholder="Search coupon code or description..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
        <span style={{ fontSize: 13, color: 'var(--fv-text-muted)', fontWeight: 600 }}>
          {filteredCoupons.length} coupon{filteredCoupons.length === 1 ? '' : 's'}
        </span>
      </div>

      {loading ? (
        <TableSkeleton rows={4} cols={7} />
      ) : filteredCoupons.length === 0 ? (
        <div className="state-box">
          <Tag size={40} color="#198754" style={{ margin: '0 auto' }} />
          <h3>No coupons found</h3>
          <p>Create a promo code to reward FreshVeg customers.</p>
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            <Plus size={16} /> Create Coupon
          </button>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Discount</th>
                <th>Min Order</th>
                <th>Usage</th>
                <th>Expiry Date</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredCoupons.map((c) => (
                <tr key={c.id}>
                  <td>
                    <strong style={{ letterSpacing: 0.6, color: 'var(--fv-primary)' }}>
                      {c.code}
                    </strong>
                    {c.description && (
                      <div style={{ fontSize: 12, color: 'var(--fv-text-muted)' }}>
                        {c.description}
                      </div>
                    )}
                  </td>
                  <td>
                    {c.discount_type === 'percentage'
                      ? `${c.discount_value}%${
                          c.max_discount ? ` (up to ${formatINR(c.max_discount)})` : ''
                        }`
                      : formatINR(c.discount_value)}
                  </td>
                  <td>{c.min_order_amount > 0 ? formatINR(c.min_order_amount) : 'None'}</td>
                  <td>
                    <strong>{c.used_count ?? 0}</strong> / {c.usage_limit ?? '∞'}
                  </td>
                  <td style={{ fontSize: 13 }}>
                    {c.expires_at ? formatDate(c.expires_at) : 'No expiry'}
                  </td>
                  <td>
                    <button
                      type="button"
                      className={`badge ${c.is_active ? 'badge-green' : 'badge-muted'}`}
                      style={{ border: 'none', cursor: 'pointer' }}
                      onClick={() => handleToggleActive(c)}
                    >
                      {c.is_active ? 'Active' : 'Inactive'}
                    </button>
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <div style={{ display: 'inline-flex', gap: 8 }}>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => openEdit(c)}
                      >
                        <Edit3 size={14} /> Edit
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => setDeleteTarget(c)}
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

      <Modal
        isOpen={modalOpen}
        title={editingId ? `Edit Coupon: ${form.code}` : 'Create New Coupon'}
        onClose={() => setModalOpen(false)}
        maxWidth={560}
      >
        <form onSubmit={handleSave}>
          <div className="grid-2">
            <div className="form-field">
              <label htmlFor="cp_code">Coupon Code *</label>
              <input
                id="cp_code"
                className="form-input"
                placeholder="e.g. GREEN20"
                value={form.code}
                disabled={Boolean(editingId)}
                onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
                required
              />
            </div>
            <div className="form-field">
              <label htmlFor="cp_type">Discount Type</label>
              <select
                id="cp_type"
                className="form-select"
                value={form.discount_type}
                onChange={(e) => setForm((f) => ({ ...f, discount_type: e.target.value }))}
              >
                <option value="percentage">Percentage (%)</option>
                <option value="fixed">Fixed Amount (₹)</option>
              </select>
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="cp_desc">Description</label>
            <input
              id="cp_desc"
              className="form-input"
              placeholder="Seasonal farm fresh offer"
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            />
          </div>

          <div className="grid-3">
            <div className="form-field">
              <label htmlFor="cp_val">
                {form.discount_type === 'percentage' ? 'Discount % *' : 'Discount ₹ *'}
              </label>
              <input
                id="cp_val"
                type="number"
                min="1"
                step="0.01"
                className="form-input"
                value={form.discount_value}
                onChange={(e) => setForm((f) => ({ ...f, discount_value: e.target.value }))}
                required
              />
            </div>
            <div className="form-field">
              <label htmlFor="cp_max">Max Cap (₹)</label>
              <input
                id="cp_max"
                type="number"
                min="0"
                step="0.01"
                className="form-input"
                placeholder="Optional"
                value={form.max_discount}
                onChange={(e) => setForm((f) => ({ ...f, max_discount: e.target.value }))}
              />
            </div>
            <div className="form-field">
              <label htmlFor="cp_min">Min Order (₹)</label>
              <input
                id="cp_min"
                type="number"
                min="0"
                step="0.01"
                className="form-input"
                value={form.min_order_amount}
                onChange={(e) => setForm((f) => ({ ...f, min_order_amount: e.target.value }))}
              />
            </div>
          </div>

          <div className="grid-2">
            <div className="form-field">
              <label htmlFor="cp_limit">Usage Limit</label>
              <input
                id="cp_limit"
                type="number"
                min="1"
                className="form-input"
                placeholder="Unlimited if blank"
                value={form.usage_limit}
                onChange={(e) => setForm((f) => ({ ...f, usage_limit: e.target.value }))}
              />
            </div>
            <div className="form-field">
              <label htmlFor="cp_exp">Expiry Date</label>
              <input
                id="cp_exp"
                type="date"
                className="form-input"
                value={form.expires_at}
                onChange={(e) => setForm((f) => ({ ...f, expires_at: e.target.value }))}
              />
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="cp_cat">Category Restriction (Optional)</label>
            <select
              id="cp_cat"
              className="form-select"
              value={form.category_id}
              onChange={(e) => setForm((f) => ({ ...f, category_id: e.target.value }))}
            >
              <option value="">All Categories</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, marginBottom: 18 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
              />
              <span style={{ fontSize: 14, fontWeight: 600 }}>Active for checkout</span>
            </label>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input
                type="checkbox"
                checked={form.first_order_only}
                onChange={(e) => setForm((f) => ({ ...f, first_order_only: e.target.checked }))}
              />
              <span style={{ fontSize: 14, fontWeight: 600 }}>First-order customers only</span>
            </label>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button type="button" className="btn btn-outline" onClick={() => setModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : editingId ? 'Update Coupon' : 'Create Coupon'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title="Delete Coupon"
        message={`Delete promo code "${deleteTarget?.code || ''}"? Customers will no longer be able to apply it.`}
        confirmLabel="Delete Coupon"
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  )
}
