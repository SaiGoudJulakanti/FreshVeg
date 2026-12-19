import { useCallback, useEffect, useState } from 'react'
import { KeyRound, Save, Shield, Sliders } from 'lucide-react'
import { Link } from 'react-router-dom'
import LoadingSpinner from '../../components/LoadingSpinner'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { adminService } from '../../services/adminService'
import { authService } from '../../services/authService'
import { getErrorMessage } from '../../utils/formatters'

export default function AdminSettings() {
  const { user, updateUserLocal } = useAuth()
  const { showToast } = useToast()

  const [fullName, setFullName] = useState(user?.full_name || '')
  const [phone, setPhone] = useState(user?.phone || '')
  const [savingAdmin, setSavingAdmin] = useState(false)

  const [storeForm, setStoreForm] = useState({
    free_delivery_threshold: 499,
    standard_delivery_charge: 40,
    low_stock_threshold: 10,
    support_email: '',
    support_phone: '',
    business_address: '',
    email_alerts_enabled: true,
    low_stock_alerts_enabled: true,
  })
  const [loadingSettings, setLoadingSettings] = useState(true)
  const [savingStore, setSavingStore] = useState(false)

  const loadSettings = useCallback(async () => {
    try {
      const res = await adminService.getSettings()
      if (res.settings) {
        setStoreForm(res.settings)
      }
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not load store settings.'), 'error')
    } finally {
      setLoadingSettings(false)
    }
  }, [showToast])

  useEffect(() => {
    loadSettings()
  }, [loadSettings])

  async function handleSaveAdminProfile(e) {
    e.preventDefault()
    if (fullName.trim().length < 2) {
      showToast('Full name must be at least 2 characters.', 'warning')
      return
    }
    setSavingAdmin(true)
    try {
      const res = await authService.updateProfile({
        full_name: fullName.trim(),
        phone: phone.trim(),
      })
      updateUserLocal(res.user)
      showToast('Admin profile updated.', 'success')
    } catch (err) {
      showToast(getErrorMessage(err), 'error')
    } finally {
      setSavingAdmin(false)
    }
  }

  async function handleSaveStoreSettings(e) {
    e.preventDefault()
    setSavingStore(true)
    try {
      const res = await adminService.updateSettings({
        ...storeForm,
        free_delivery_threshold: Number(storeForm.free_delivery_threshold),
        standard_delivery_charge: Number(storeForm.standard_delivery_charge),
        low_stock_threshold: Number(storeForm.low_stock_threshold),
      })
      setStoreForm(res.settings)
      showToast('Store configuration and admin preferences saved.', 'success')
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to save store settings.'), 'error')
    } finally {
      setSavingStore(false)
    }
  }

  return (
    <div>
      <div className="admin-page-head">
        <div>
          <span className="section-eyebrow">Configuration</span>
          <h1>Store &amp; Admin Settings</h1>
          <p>
            Configure delivery thresholds, inventory alert rules, support contact info, and
            administrator preferences.
          </p>
        </div>

        <Link to="/admin/reset-password" className="btn btn-outline btn-sm">
          <KeyRound size={15} /> Change Password
        </Link>
      </div>

      <div className="two-col-layout">
        {/* Administrator Account Preferences */}
        <form className="chart-card" onSubmit={handleSaveAdminProfile}>
          <h2
            style={{
              fontSize: 19,
              marginBottom: 16,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <Shield size={18} color="#16834a" /> Administrator Account
          </h2>
          <div className="form-field">
            <label htmlFor="adm_name">Full Name</label>
            <input
              id="adm_name"
              className="form-input"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
          </div>
          <div className="form-field">
            <label htmlFor="adm_email">Email (Login Identifier)</label>
            <input id="adm_email" className="form-input" value={user?.email || ''} disabled />
          </div>
          <div className="form-field">
            <label htmlFor="adm_phone">Phone Number</label>
            <input
              id="adm_phone"
              className="form-input"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              required
            />
          </div>
          <button type="submit" className="btn btn-primary" disabled={savingAdmin}>
            <Save size={15} /> {savingAdmin ? 'Saving...' : 'Save Admin Profile'}
          </button>
        </form>

        {/* Editable Store Policies & Operational Preferences */}
        <form className="chart-card" onSubmit={handleSaveStoreSettings}>
          <h2
            style={{
              fontSize: 19,
              marginBottom: 16,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <Sliders size={18} color="#16834a" /> Store &amp; Delivery Settings
          </h2>

          {loadingSettings ? (
            <LoadingSpinner message="Loading settings..." />
          ) : (
            <>
              <div className="grid-3">
                <div className="form-field">
                  <label htmlFor="st_free">Free Delivery Above (₹)</label>
                  <input
                    id="st_free"
                    type="number"
                    min="0"
                    className="form-input"
                    value={storeForm.free_delivery_threshold}
                    onChange={(e) =>
                      setStoreForm((f) => ({ ...f, free_delivery_threshold: e.target.value }))
                    }
                    required
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="st_std">Standard Delivery Fee (₹)</label>
                  <input
                    id="st_std"
                    type="number"
                    min="0"
                    className="form-input"
                    value={storeForm.standard_delivery_charge}
                    onChange={(e) =>
                      setStoreForm((f) => ({ ...f, standard_delivery_charge: e.target.value }))
                    }
                    required
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="st_low">Low Stock Alert (&le;)</label>
                  <input
                    id="st_low"
                    type="number"
                    min="1"
                    max="500"
                    className="form-input"
                    value={storeForm.low_stock_threshold}
                    onChange={(e) =>
                      setStoreForm((f) => ({ ...f, low_stock_threshold: e.target.value }))
                    }
                    required
                  />
                </div>
              </div>

              <div className="grid-2">
                <div className="form-field">
                  <label htmlFor="st_email">Support Email</label>
                  <input
                    id="st_email"
                    type="email"
                    className="form-input"
                    value={storeForm.support_email}
                    onChange={(e) =>
                      setStoreForm((f) => ({ ...f, support_email: e.target.value }))
                    }
                    required
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="st_phone">Support Phone</label>
                  <input
                    id="st_phone"
                    className="form-input"
                    value={storeForm.support_phone}
                    onChange={(e) =>
                      setStoreForm((f) => ({ ...f, support_phone: e.target.value }))
                    }
                    required
                  />
                </div>
              </div>

              <div className="form-field">
                <label htmlFor="st_addr">Dispatch Hub Address</label>
                <input
                  id="st_addr"
                  className="form-input"
                  value={storeForm.business_address}
                  onChange={(e) =>
                    setStoreForm((f) => ({ ...f, business_address: e.target.value }))
                  }
                  required
                />
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, marginBottom: 18 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5 }}>
                  <input
                    type="checkbox"
                    checked={Boolean(storeForm.low_stock_alerts_enabled)}
                    onChange={(e) =>
                      setStoreForm((f) => ({ ...f, low_stock_alerts_enabled: e.target.checked }))
                    }
                  />
                  <span>Generate low-stock admin alerts</span>
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5 }}>
                  <input
                    type="checkbox"
                    checked={Boolean(storeForm.email_alerts_enabled)}
                    onChange={(e) =>
                      setStoreForm((f) => ({ ...f, email_alerts_enabled: e.target.checked }))
                    }
                  />
                  <span>Enable customer email notifications</span>
                </label>
              </div>

              <button type="submit" className="btn btn-primary" disabled={savingStore}>
                <Save size={15} /> {savingStore ? 'Saving...' : 'Save Store Preferences'}
              </button>
            </>
          )}
        </form>
      </div>
    </div>
  )
}
