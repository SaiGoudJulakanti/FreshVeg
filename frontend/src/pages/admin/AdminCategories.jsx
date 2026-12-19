import { useCallback, useEffect, useMemo, useState } from 'react'
import { Edit3, FolderTree, Plus, Search, Trash2 } from 'lucide-react'
import ConfirmDialog from '../../components/ConfirmDialog'
import Modal from '../../components/Modal'
import { TableSkeleton } from '../../components/Skeleton'
import { useToast } from '../../context/ToastContext'
import { categoryService } from '../../services/categoryService'
import { getErrorMessage, resolveImageUrl } from '../../utils/formatters'

const INITIAL_FORM = {
  name: '',
  description: '',
  image: '',
  is_active: true,
}

export default function AdminCategories() {
  const { showToast } = useToast()
  const [categories, setCategories] = useState([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)

  const [modalOpen, setModalOpen] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(INITIAL_FORM)
  const [imageFile, setImageFile] = useState(null)
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

  // Delete confirmation (simple vs reassign)
  const [confirmDeleteCat, setConfirmDeleteCat] = useState(null)
  const [reassignTarget, setReassignTarget] = useState(null)
  const [reassignTo, setReassignTo] = useState('')
  const [deleting, setDeleting] = useState(false)

  const loadCategories = useCallback(async () => {
    setLoading(true)
    try {
      const res = await categoryService.list({ include_inactive: 'true' })
      setCategories(res.categories || [])
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to load categories.'), 'error')
    } finally {
      setLoading(false)
    }
  }, [showToast])

  useEffect(() => {
    loadCategories()
  }, [loadCategories])

  const filteredCategories = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return categories
    return categories.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.description || '').toLowerCase().includes(q)
    )
  }, [categories, search])

  function openCreate() {
    setEditingId(null)
    setForm(INITIAL_FORM)
    setImageFile(null)
    setFormError('')
    setModalOpen(true)
  }

  function openEdit(cat) {
    setEditingId(cat.id)
    setForm({
      name: cat.name || '',
      description: cat.description || '',
      image: cat.image || '',
      is_active: Boolean(cat.is_active),
    })
    setImageFile(null)
    setFormError('')
    setModalOpen(true)
  }

  async function handleSave(e) {
    e.preventDefault()
    if (form.name.trim().length < 2) {
      setFormError('Category name must be at least 2 characters.')
      return
    }
    setSaving(true)
    try {
      let payload = form
      if (imageFile) {
        const fd = new FormData()
        fd.append('name', form.name.trim())
        fd.append('description', form.description || '')
        fd.append('image', form.image || '')
        fd.append('is_active', String(Boolean(form.is_active)))
        fd.append('image_file', imageFile)
        payload = fd
      }
      if (editingId) {
        await categoryService.update(editingId, payload)
        showToast('Category updated successfully.', 'success')
      } else {
        await categoryService.create(payload)
        showToast('Category created successfully.', 'success')
      }
      setModalOpen(false)
      await loadCategories()
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not save category.'), 'error')
    } finally {
      setSaving(false)
    }
  }

  async function handleToggleActive(cat) {
    try {
      await categoryService.update(cat.id, { is_active: !cat.is_active })
      showToast(
        `${cat.name} ${!cat.is_active ? 'activated' : 'deactivated'}.`,
        'success'
      )
      await loadCategories()
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not update category status.'), 'error')
    }
  }

  function handleDeleteClick(cat) {
    if (cat.product_count > 0) {
      const others = categories.filter((c) => c.id !== cat.id)
      setReassignTarget(cat)
      setReassignTo(others[0]?.id || '')
    } else {
      setConfirmDeleteCat(cat)
    }
  }

  async function handleConfirmEmptyDelete() {
    if (!confirmDeleteCat) return
    setDeleting(true)
    try {
      await categoryService.remove(confirmDeleteCat.id)
      showToast(`Category "${confirmDeleteCat.name}" deleted.`, 'info')
      setConfirmDeleteCat(null)
      await loadCategories()
    } catch (err) {
      showToast(getErrorMessage(err), 'error')
    } finally {
      setDeleting(false)
    }
  }

  async function handleConfirmReassignDelete(e) {
    e.preventDefault()
    if (!reassignTarget || !reassignTo) return
    setDeleting(true)
    try {
      await categoryService.remove(reassignTarget.id, reassignTo)
      showToast(`Products reassigned and "${reassignTarget.name}" deleted.`, 'success')
      setReassignTarget(null)
      await loadCategories()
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
          <span className="section-eyebrow">Catalog</span>
          <h1>Category Management</h1>
          <p>Organize produce aisles and safely manage product assignments.</p>
        </div>

        <button type="button" className="btn btn-primary" onClick={openCreate}>
          <Plus size={17} /> Add Category
        </button>
      </div>

      <div className="admin-toolbar">
        <div className="admin-toolbar-filters">
          <div className="admin-search-wrap">
            <Search size={16} />
            <input
              type="search"
              className="form-input"
              placeholder="Search categories..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
        <span style={{ fontSize: 13, color: 'var(--fv-text-muted)', fontWeight: 600 }}>
          {filteredCategories.length} categor{filteredCategories.length === 1 ? 'y' : 'ies'}
        </span>
      </div>

      {loading ? (
        <TableSkeleton rows={5} cols={5} />
      ) : filteredCategories.length === 0 ? (
        <div className="state-box">
          <FolderTree size={40} color="#198754" style={{ margin: '0 auto' }} />
          <h3>No categories found</h3>
          <p>Create a category to organize vegetables in the FreshVeg store.</p>
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            <Plus size={16} /> Add Category
          </button>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Category</th>
                <th>Description</th>
                <th>Products</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredCategories.map((cat) => (
                <tr key={cat.id}>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <img
                        src={resolveImageUrl(cat.image)}
                        alt={cat.name}
                        style={{
                          width: 48,
                          height: 42,
                          objectFit: 'cover',
                          borderRadius: 10,
                          border: '1px solid #e4ece5',
                        }}
                      />
                      <strong>{cat.name}</strong>
                    </div>
                  </td>
                  <td style={{ maxWidth: 340, color: 'var(--fv-text-muted)' }}>
                    {cat.description || '—'}
                  </td>
                  <td>
                    <span className="badge badge-green">{cat.product_count ?? 0} products</span>
                  </td>
                  <td>
                    <button
                      type="button"
                      className={`badge ${cat.is_active ? 'badge-green' : 'badge-muted'}`}
                      style={{ cursor: 'pointer', border: 'none' }}
                      onClick={() => handleToggleActive(cat)}
                      title="Click to toggle category status"
                    >
                      {cat.is_active ? 'Active' : 'Inactive'}
                    </button>
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <div style={{ display: 'inline-flex', gap: 8 }}>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => openEdit(cat)}
                      >
                        <Edit3 size={14} /> Edit
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => handleDeleteClick(cat)}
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

      {/* Create / Edit Modal */}
      <Modal
        isOpen={modalOpen}
        title={editingId ? 'Edit Category' : 'Add New Category'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSave} noValidate>
          <div className="form-field">
            <label htmlFor="cat_name">Category Name *</label>
            <input
              id="cat_name"
              className="form-input"
              value={form.name}
              onChange={(e) => {
                setForm((f) => ({ ...f, name: e.target.value }))
                setFormError('')
              }}
            />
            {formError && <span className="form-error">{formError}</span>}
          </div>
          <div className="form-field">
            <label htmlFor="cat_desc">Description</label>
            <textarea
              id="cat_desc"
              rows="3"
              className="form-textarea"
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            />
          </div>
          <div className="form-field">
            <label htmlFor="cat_img">Image URL (or Upload File)</label>
            <input
              id="cat_img"
              type="url"
              className="form-input"
              placeholder="https://..."
              value={form.image}
              onChange={(e) => setForm((f) => ({ ...f, image: e.target.value }))}
            />
          </div>
          <div className="form-field">
            <label htmlFor="cat_file">Upload Category Image</label>
            <input
              id="cat_file"
              type="file"
              accept="image/*"
              className="form-input"
              onChange={(e) => setImageFile(e.target.files?.[0] || null)}
            />
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
            />
            Active on storefront
          </label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button type="button" className="btn btn-outline" onClick={() => setModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save Category'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Confirm Empty Category Delete */}
      <ConfirmDialog
        isOpen={Boolean(confirmDeleteCat)}
        title="Delete Category"
        message={`Are you sure you want to delete the "${confirmDeleteCat?.name || ''}" category?`}
        confirmLabel="Delete Category"
        loading={deleting}
        onConfirm={handleConfirmEmptyDelete}
        onCancel={() => setConfirmDeleteCat(null)}
      />

      {/* Reassign Products before Delete Modal */}
      <Modal
        isOpen={Boolean(reassignTarget)}
        title={`Reassign Products from "${reassignTarget?.name || ''}"`}
        onClose={() => setReassignTarget(null)}
      >
        {reassignTarget && (
          <form onSubmit={handleConfirmReassignDelete}>
            <p style={{ fontSize: 14, color: 'var(--fv-text-muted)', marginBottom: 16 }}>
              This category currently has <strong>{reassignTarget.product_count}</strong>{' '}
              product(s). Choose another category to move them into before deleting:
            </p>
            <div className="form-field">
              <label>Reassign Products To</label>
              <select
                className="form-select"
                value={reassignTo}
                onChange={(e) => setReassignTo(e.target.value)}
                required
              >
                {categories
                  .filter((c) => c.id !== reassignTarget.id)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setReassignTarget(null)}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-danger" disabled={deleting}>
                {deleting ? 'Processing...' : 'Reassign & Delete'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  )
}
