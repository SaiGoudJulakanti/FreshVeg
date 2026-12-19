import { useState } from 'react'
import { CheckCircle2, Eye, EyeOff, KeyRound, ShieldCheck } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { authService } from '../services/authService'
import { getErrorMessage } from '../utils/formatters'

function PasswordField({ id, label, value, onChange, show, onToggleShow, placeholder }) {
  return (
    <div className="form-field">
      <label htmlFor={id}>{label} *</label>
      <div className="password-input-wrap">
        <input
          id={id}
          name={id}
          type={show ? 'text' : 'password'}
          className="form-input"
          placeholder={placeholder}
          value={value}
          onChange={onChange}
          autoComplete="off"
          required
        />
        <button
          type="button"
          className="password-toggle-btn"
          onClick={onToggleShow}
          aria-label={show ? `Hide ${label}` : `Show ${label}`}
          title={show ? 'Hide password' : 'Show password'}
        >
          {show ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      </div>
    </div>
  )
}

export default function ResetPassword() {
  const { user } = useAuth()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const location = useLocation()

  const isAdminRoute = location.pathname.startsWith('/admin')
  const cancelDestination = isAdminRoute ? '/admin' : '/dashboard'

  const [form, setForm] = useState({
    current_password: '',
    new_password: '',
    confirm_password: '',
  })

  const [visibility, setVisibility] = useState({
    current: false,
    next: false,
    confirm: false,
  })

  const [error, setError] = useState('')
  const [successMsg, setSuccessMsg] = useState('')
  const [submitting, setSubmitting] = useState(false)

  function handleChange(e) {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }))
    if (error) setError('')
    if (successMsg) setSuccessMsg('')
  }

  function validateForm() {
    const { current_password, new_password, confirm_password } = form
    if (!current_password || !new_password || !confirm_password) {
      return 'All password fields are required.'
    }
    if (new_password.length < 8) {
      return 'New password must be at least 8 characters long.'
    }
    if (!/[A-Za-z]/.test(new_password)) {
      return 'New password must include at least one letter.'
    }
    if (!/[0-9]/.test(new_password)) {
      return 'New password must include at least one number.'
    }
    if (new_password === current_password) {
      return 'New password must be different from your current password.'
    }
    if (new_password !== confirm_password) {
      return 'New password and confirmation do not match.'
    }
    return ''
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setSuccessMsg('')

    const validationError = validateForm()
    if (validationError) {
      setError(validationError)
      return
    }

    setSubmitting(true)
    try {
      const res = await authService.changePassword(form)
      const msg = res.message || 'Password reset successfully.'
      setSuccessMsg(msg)
      showToast(msg, 'success')
      setForm({
        current_password: '',
        new_password: '',
        confirm_password: '',
      })
    } catch (err) {
      const errMsg = getErrorMessage(err, 'Unable to update password. Please try again.')
      setError(errMsg)
      showToast(errMsg, 'error')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className={isAdminRoute ? '' : 'page-section'}>
      <div className="container" style={{ maxWidth: 560 }}>
        <div className="card reset-password-card">
          <div className="reset-password-head">
            <span className="stat-icon">
              <KeyRound size={22} />
            </span>
            <div>
              <span className="section-eyebrow" style={{ marginBottom: 2 }}>
                Account Security
              </span>
              <h1 style={{ fontSize: 24 }}>Reset Password</h1>
              <p style={{ fontSize: 13, color: 'var(--fv-text-muted)', marginTop: 2 }}>
                Updating password for <strong>{user?.email || user?.username}</strong>
              </p>
            </div>
          </div>

          {error && (
            <div className="alert-banner error" role="alert">
              {error}
            </div>
          )}

          {successMsg && (
            <div className="alert-banner success" role="status">
              <CheckCircle2 size={17} style={{ flexShrink: 0 }} />
              <span>{successMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit}>
            <PasswordField
              id="current_password"
              label="Current Password"
              placeholder="Enter your current password"
              value={form.current_password}
              onChange={handleChange}
              show={visibility.current}
              onToggleShow={() => setVisibility((v) => ({ ...v, current: !v.current }))}
            />

            <PasswordField
              id="new_password"
              label="New Password"
              placeholder="Min 8 characters with letters and numbers"
              value={form.new_password}
              onChange={handleChange}
              show={visibility.next}
              onToggleShow={() => setVisibility((v) => ({ ...v, next: !v.next }))}
            />

            <PasswordField
              id="confirm_password"
              label="Confirm New Password"
              placeholder="Re-enter your new password"
              value={form.confirm_password}
              onChange={handleChange}
              show={visibility.confirm}
              onToggleShow={() => setVisibility((v) => ({ ...v, confirm: !v.confirm }))}
            />

            <div className="password-requirements">
              <ShieldCheck size={15} color="#198754" style={{ flexShrink: 0, marginTop: 2 }} />
              <span>
                Must be at least 8 characters, include at least one letter and one number, and
                differ from your current password.
              </span>
            </div>

            <div className="reset-password-actions">
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => navigate(cancelDestination)}
                disabled={submitting}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                <KeyRound size={16} />
                {submitting ? 'Updating Password...' : 'Reset Password'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </section>
  )
}
