import { useCallback, useEffect, useState } from 'react'
import { Edit3, Eye, Plus, Search, ShoppingBasket, Trash2, Upload } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import ConfirmDialog from '../../components/ConfirmDialog'
import Modal from '../../components/Modal'
import Pagination from '../../components/Pagination'
import { TableSkeleton } from '../../components/Skeleton'
import { useToast } from '../../context/ToastContext'
import { useDebounce } from '../../hooks/useDebounce'
import { categoryService } from '../../services/categoryService'
import { productService } from '../../services/productService'
import { PRODUCT_UNITS } from '../../utils/constants'
import { formatINR, getErrorMessage, resolveImageUrl } from '../../utils/formatters'

const INITIAL_FORM = {
  name: '',
  description: '',
  category_id: '',
  price: '',
  original_price: '',
  unit: '500g',
  stock_quantity: 50,
  image: '',
  offer_badge: '',
  is_available: true,
  is_featured: false,
}

export default function AdminProducts() {
  const { showToast } = useToast()
  const [searchParams] = useSearchParams()

  const [products, setProducts] = useState([])
  const [categories, setCategories] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)

  const [search, setSearch] = useState(searchParams.get('search') || '')

  useEffect(() => {
    const q = searchParams.get('search') || ''
    setSearch(q)
    setPage(1)
  }, [searchParams])
  const [categoryFilter, setCategoryFilter] = useState('All')
  const [availabilityFilter, setAvailabilityFilter] = useState('all')
  const debouncedSearch = useDebounce(search, 300)

  const [loading, setLoading] = useState(true)
  const [modalOpen, setModalOpen] = useState(false)
  const [viewProduct, setViewProduct] = useState(null)
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(INITIAL_FORM)
  const [formErrors, setFormErrors] = useState({})
  const [imageFile, setImageFile] = useState(null)
  const [imagePreviewUrl, setImagePreviewUrl] = useState('')
  const [saving, setSaving] = useState(false)

  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    categoryService
      .list({ include_inactive: 'true' })
      .then((res) => setCategories(res.categories || []))
      .catch(() => {})
  }, [])

  const loadProducts = useCallback(async () => {
    setLoading(true)
    try {
      const params = {
        page,
        page_size: 10,
        sort: 'newest',
        include_unavailable: 'true',
      }
      if (debouncedSearch.trim()) params.search = debouncedSearch.trim()
      if (categoryFilter !== 'All') params.category = categoryFilter
      if (availabilityFilter === 'available') params.available = 'true'
      if (availabilityFilter === 'unavailable') params.available = 'false'

      const prodRes = await productService.list(params)
      setProducts(prodRes.products || [])
      setTotal(prodRes.total || 0)
      setTotalPages(prodRes.total_pages || 1)
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to load products.'), 'error')
    } finally {
      setLoading(false)
    }
  }, [page, debouncedSearch, categoryFilter, availabilityFilter, showToast])

  useEffect(() => {
    loadProducts()
  }, [loadProducts])

  useEffect(() => {
    return () => {
      if (imagePreviewUrl && imagePreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(imagePreviewUrl)
      }
    }
  }, [imagePreviewUrl])

  function openCreateModal() {
    setEditingId(null)
    setForm({
      ...INITIAL_FORM,
      category_id: categories[0]?.id || '',
    })
    setFormErrors({})
    setImageFile(null)
    setImagePreviewUrl('')
    setModalOpen(true)
  }

  function openEditModal(product) {
    setEditingId(product.id)
    setForm({
      name: product.name || '',
      description: product.description || '',
      category_id: product.category_id || '',
      price: product.price ?? '',
      original_price: product.original_price ?? '',
      unit: product.unit || '500g',
      stock_quantity: product.stock_quantity ?? 0,
      image: product.image || '',
      offer_badge: product.offer_badge || '',
      is_available: Boolean(product.is_available),
      is_featured: Boolean(product.is_featured),
    })
    setFormErrors({})
    setImageFile(null)
    setImagePreviewUrl(resolveImageUrl(product.image))
    setModalOpen(true)
  }

  function handleFileChange(e) {
    const file = e.target.files?.[0] || null
    setImageFile(file)
    if (file) {
      setImagePreviewUrl(URL.createObjectURL(file))
      setFormErrors((prev) => ({ ...prev, image: '' }))
    }
  }

  function validateForm() {
    const errs = {}
    if (form.name.trim().length < 2) errs.name = 'Product name must be at least 2 characters.'
    if (!form.category_id) errs.category_id = 'Please select a category.'
    if (form.description.trim().length < 5)
      errs.description = 'Description must be at least 5 characters.'
    if (!form.price || Number(form.price) <= 0) errs.price = 'Price must be greater than ₹0.'
    if (form.original_price !== '' && Number(form.original_price) < 0)
      errs.original_price = 'MRP cannot be negative.'
    if (form.stock_quantity === '' || Number(form.stock_quantity) < 0)
      errs.stock_quantity = 'Stock quantity cannot be negative.'
    if (!imageFile && !form.image.trim())
      errs.image = 'Provide an image URL or upload an image file.'
    return errs
  }

  async function handleSubmit(e) {
    e.preventDefault()
    const errs = validateForm()
    if (Object.keys(errs).length > 0) {
      setFormErrors(errs)
      return
    }

    setSaving(true)
    try {
      const payload = new FormData()
      payload.append('name', form.name.trim())
      payload.append('description', form.description.trim())
      payload.append('category_id', form.category_id)
      payload.append('price', form.price)
      payload.append('original_price', form.original_price || '')
      payload.append('unit', form.unit)
      payload.append('stock_quantity', String(form.stock_quantity))
      payload.append('offer_badge', form.offer_badge.trim())
      payload.append('is_available', String(form.is_available))
      payload.append('is_featured', String(form.is_featured))
      if (form.image.trim()) {
        payload.append('image', form.image.trim())
      }
      if (imageFile) {
        payload.append('image_file', imageFile)
      }

      if (editingId) {
        await productService.update(editingId, payload)
        showToast('Product updated successfully!', 'success')
      } else {
        await productService.create(payload)
        showToast('Product created successfully!', 'success')
      }

      setModalOpen(false)
      await loadProducts()
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to save product.'), 'error')
    } finally {
      setSaving(false)
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await productService.remove(deleteTarget.id)
      showToast(`Deleted "${deleteTarget.name}" from catalog.`, 'info')
      setDeleteTarget(null)
      await loadProducts()
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not delete product.'), 'error')
    } finally {
      setDeleting(false)
    }
  }

  async function handleToggleAvailability(product) {
    try {
      const res = await productService.update(product.id, {
        is_available: !product.is_available,
      })
      setProducts((prev) => prev.map((p) => (p.id === product.id ? res.product : p)))
      showToast(
        `${product.name} marked ${res.product.is_available ? 'available' : 'unavailable'}.`,
        'success'
      )
    } catch (err) {
      showToast(getErrorMessage(err), 'error')
    }
  }

  return (
    <div>
      <div className="admin-page-head">
        <div>
          <span className="section-eyebrow">Catalog</span>
          <h1>Product Management</h1>
          <p>Add, edit, upload images, and manage live vegetable availability.</p>
        </div>

        <button type="button" className="btn btn-primary" onClick={openCreateModal}>
          <Plus size={17} /> Add Product
        </button>
      </div>

      {/* Filters Toolbar */}
      <div className="admin-toolbar">
        <div className="admin-toolbar-filters">
          <div className="admin-search-wrap">
            <Search size={16} />
            <input
              type="search"
              className="form-input"
              placeholder="Search products by name..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(1)
              }}
            />
          </div>

          <select
            className="form-select"
            style={{ width: 'auto', minWidth: 180 }}
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value)
              setPage(1)
            }}
            aria-label="Filter by category"
          >
            <option value="All">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            className="form-select"
            style={{ width: 'auto', minWidth: 160 }}
            value={availabilityFilter}
            onChange={(e) => {
              setAvailabilityFilter(e.target.value)
              setPage(1)
            }}
            aria-label="Filter by availability"
          >
            <option value="all">All Availability</option>
            <option value="available">In Stock &amp; Available</option>
            <option value="unavailable">Out of Stock / Hidden</option>
          </select>
        </div>

        <span style={{ fontSize: 13, color: 'var(--fv-text-muted)', fontWeight: 600 }}>
          {total} product{total === 1 ? '' : 's'}
        </span>
      </div>

      {loading ? (
        <TableSkeleton rows={6} cols={6} />
      ) : products.length === 0 ? (
        <div className="state-box">
          <ShoppingBasket size={40} color="#198754" style={{ margin: '0 auto' }} />
          <h3>No products match your filters</h3>
          <p>Try adjusting your search or category filter, or add a new vegetable.</p>
          <button type="button" className="btn btn-primary" onClick={openCreateModal}>
            <Plus size={16} /> Add Product
          </button>
        </div>
      ) : (
        <>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Category</th>
                  <th>Price / Unit</th>
                  <th>Stock</th>
                  <th>Availability</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {products.map((product) => (
                  <tr key={product.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <img
                          src={resolveImageUrl(product.image)}
                          alt={product.name}
                          style={{
                            width: 50,
                            height: 44,
                            objectFit: 'cover',
                            borderRadius: 10,
                            border: '1px solid #e4ece5',
                          }}
                        />
                        <div>
                          <strong>{product.name}</strong>
                          <div style={{ display: 'flex', gap: 6, marginTop: 3, flexWrap: 'wrap' }}>
                            {product.is_featured && (
                              <span className="badge badge-green" style={{ fontSize: 10 }}>
                                Featured
                              </span>
                            )}
                            {product.offer_badge && (
                              <span className="badge badge-warning" style={{ fontSize: 10 }}>
                                {product.offer_badge}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>{product.category_name}</td>
                    <td>
                      <strong>{formatINR(product.price)}</strong>{' '}
                      <small style={{ color: 'var(--fv-text-muted)' }}>/ {product.unit}</small>
                    </td>
                    <td>
                      <span
                        className={`badge ${
                          product.stock_quantity === 0
                            ? 'badge-danger'
                            : product.stock_quantity <= 10
                            ? 'badge-warning'
                            : 'badge-green'
                        }`}
                      >
                        {product.stock_quantity} units
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className={`badge ${product.is_available ? 'badge-green' : 'badge-muted'}`}
                        style={{ border: 'none', cursor: 'pointer' }}
                        onClick={() => handleToggleAvailability(product)}
                        title="Click to toggle storefront visibility"
                      >
                        {product.is_available ? 'Available' : 'Hidden'}
                      </button>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: 8 }}>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => setViewProduct(product)}
                        >
                          <Eye size={14} /> View
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => openEditModal(product)}
                        >
                          <Edit3 size={14} /> Edit
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => setDeleteTarget(product)}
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

          <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
        </>
      )}

      {/* Product Details Modal */}
      <Modal
        isOpen={Boolean(viewProduct)}
        title={viewProduct?.name || 'Product Details'}
        onClose={() => setViewProduct(null)}
        maxWidth={560}
      >
        {viewProduct && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <img
              src={resolveImageUrl(viewProduct.image)}
              alt={viewProduct.name}
              style={{
                width: '100%',
                height: 220,
                objectFit: 'cover',
                borderRadius: 12,
                border: '1px solid #e4ece5',
              }}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="badge badge-green">{viewProduct.category_name}</span>
              <span className={`badge ${viewProduct.is_available ? 'badge-green' : 'badge-muted'}`}>
                {viewProduct.is_available ? 'Available in Store' : 'Hidden from Storefront'}
              </span>
            </div>
            <p style={{ fontSize: 14, color: 'var(--fv-text-muted)', margin: 0 }}>
              {viewProduct.description}
            </p>
            <div className="summary-line">
              <span>Selling Price</span>
              <strong>
                {formatINR(viewProduct.price)} / {viewProduct.unit}
              </strong>
            </div>
            {viewProduct.original_price && (
              <div className="summary-line">
                <span>Original / MRP Price</span>
                <span>{formatINR(viewProduct.original_price)}</span>
              </div>
            )}
            <div className="summary-line">
              <span>Stock Quantity</span>
              <strong>{viewProduct.stock_quantity} units</strong>
            </div>
          </div>
        )}
      </Modal>

      {/* Add / Edit Modal */}
      <Modal
        isOpen={modalOpen}
        title={editingId ? 'Edit Product' : 'Add New Vegetable'}
        onClose={() => setModalOpen(false)}
        maxWidth={660}
      >
        <form onSubmit={handleSubmit} noValidate>
          {(imagePreviewUrl || form.image) && (
            <div className="product-image-preview">
              <img
                src={imagePreviewUrl || resolveImageUrl(form.image)}
                alt="Product preview"
              />
              <div>
                <strong style={{ fontSize: 13 }}>Image Preview</strong>
                <div style={{ fontSize: 12, color: 'var(--fv-text-muted)' }}>
                  {imageFile ? `Selected file: ${imageFile.name}` : 'Loaded from image URL'}
                </div>
              </div>
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <div className="form-field">
              <label htmlFor="prod_name">Product Name *</label>
              <input
                id="prod_name"
                className="form-input"
                value={form.name}
                onChange={(e) => {
                  setForm((f) => ({ ...f, name: e.target.value }))
                  setFormErrors((err) => ({ ...err, name: '' }))
                }}
              />
              {formErrors.name && <span className="form-error">{formErrors.name}</span>}
            </div>

            <div className="form-field">
              <label htmlFor="prod_cat">Category *</label>
              <select
                id="prod_cat"
                className="form-select"
                value={form.category_id}
                onChange={(e) => {
                  setForm((f) => ({ ...f, category_id: e.target.value }))
                  setFormErrors((err) => ({ ...err, category_id: '' }))
                }}
              >
                <option value="">Select Category</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
              {formErrors.category_id && (
                <span className="form-error">{formErrors.category_id}</span>
              )}
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="prod_desc">Description *</label>
            <textarea
              id="prod_desc"
              rows="2"
              className="form-textarea"
              value={form.description}
              onChange={(e) => {
                setForm((f) => ({ ...f, description: e.target.value }))
                setFormErrors((err) => ({ ...err, description: '' }))
              }}
            />
            {formErrors.description && <span className="form-error">{formErrors.description}</span>}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 12 }}>
            <div className="form-field">
              <label htmlFor="prod_price">Price (₹) *</label>
              <input
                id="prod_price"
                type="number"
                step="0.01"
                min="1"
                className="form-input"
                value={form.price}
                onChange={(e) => {
                  setForm((f) => ({ ...f, price: e.target.value }))
                  setFormErrors((err) => ({ ...err, price: '' }))
                }}
              />
              {formErrors.price && <span className="form-error">{formErrors.price}</span>}
            </div>

            <div className="form-field">
              <label htmlFor="prod_mrp">MRP (Optional)</label>
              <input
                id="prod_mrp"
                type="number"
                step="0.01"
                min="0"
                className="form-input"
                value={form.original_price}
                onChange={(e) => setForm((f) => ({ ...f, original_price: e.target.value }))}
              />
            </div>

            <div className="form-field">
              <label htmlFor="prod_unit">Unit *</label>
              <select
                id="prod_unit"
                className="form-select"
                value={form.unit}
                onChange={(e) => setForm((f) => ({ ...f, unit: e.target.value }))}
              >
                {PRODUCT_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="prod_stock">Stock Qty *</label>
              <input
                id="prod_stock"
                type="number"
                min="0"
                className="form-input"
                value={form.stock_quantity}
                onChange={(e) => {
                  setForm((f) => ({ ...f, stock_quantity: e.target.value }))
                  setFormErrors((err) => ({ ...err, stock_quantity: '' }))
                }}
              />
              {formErrors.stock_quantity && (
                <span className="form-error">{formErrors.stock_quantity}</span>
              )}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 14 }}>
            <div className="form-field">
              <label htmlFor="prod_image_url">Image URL</label>
              <input
                id="prod_image_url"
                type="url"
                className="form-input"
                placeholder="https://..."
                value={form.image}
                onChange={(e) => {
                  setForm((f) => ({ ...f, image: e.target.value }))
                  if (!imageFile) setImagePreviewUrl(e.target.value)
                  setFormErrors((err) => ({ ...err, image: '' }))
                }}
              />
            </div>

            <div className="form-field">
              <label>Or Upload Image File</label>
              <label
                className="btn btn-outline btn-sm"
                style={{ justifyContent: 'flex-start', cursor: 'pointer', height: 42 }}
              >
                <Upload size={15} />
                {imageFile ? imageFile.name : 'Choose JPG/PNG/WEBP'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  hidden
                  onChange={handleFileChange}
                />
              </label>
            </div>
          </div>
          {formErrors.image && (
            <div className="form-error" style={{ marginTop: -10, marginBottom: 12 }}>
              {formErrors.image}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, alignItems: 'center' }}>
            <div className="form-field">
              <label htmlFor="prod_badge">Offer Badge (Optional)</label>
              <input
                id="prod_badge"
                className="form-input"
                placeholder="e.g. 20% OFF"
                value={form.offer_badge}
                onChange={(e) => setForm((f) => ({ ...f, offer_badge: e.target.value }))}
              />
            </div>

            <div style={{ display: 'flex', gap: 18, paddingTop: 10 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14 }}>
                <input
                  type="checkbox"
                  checked={form.is_available}
                  onChange={(e) => setForm((f) => ({ ...f, is_available: e.target.checked }))}
                />
                Available
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14 }}>
                <input
                  type="checkbox"
                  checked={form.is_featured}
                  onChange={(e) => setForm((f) => ({ ...f, is_featured: e.target.checked }))}
                />
                Featured
              </label>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 12 }}>
            <button type="button" className="btn btn-outline" onClick={() => setModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Create Product'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title="Delete Product"
        message={`Are you sure you want to permanently delete "${deleteTarget?.name || ''}" from the FreshVeg catalog?`}
        confirmLabel="Delete Product"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  )
}
