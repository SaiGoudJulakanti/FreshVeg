import { useState } from 'react'
import { ArrowLeft, CheckCircle2, Eye, EyeOff, KeyRound, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import BrandLogo from '../components/BrandLogo'
import { useToast } from '../context/ToastContext'
import { authService } from '../services/authService'
import { getErrorMessage } from '../utils/formatters'

export default function AdminForgotPassword() {
  const { showToast } = useToast()

  // Step: 'verify' -> 'reset' -> 'done'
  const [step, setStep] = useState('verify')

  const [identifier, setIdentifier] = useState('')
  const [recoverySecret, setRecoverySecret] = useState('')
  const [showSecret, setShowSecret] = useState(false)

  const [recoveryToken, setRecoveryToken] = useState('')
  const [verifiedAdmin, setVerifiedAdmin] = useState(null)

  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showNew, setShowNew] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)

  const [error, setError] = useState('')
  const [successMsg, setSuccessMsg] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function handleVerify(e) {
    e.preventDefault()
    setError('')
    if (!identifier.trim() || !recoverySecret.trim()) {
      setError('Administrator email/username and recovery secret are required.')
      return
    }

    setSubmitting(true)
    try {
      const res = await authService.verifyAdminRecovery({
        identifier: identifier.trim(),
        recovery_secret: recoverySecret.trim(),
      })
      setRecoveryToken(res.recovery_token)
      setVerifiedAdmin(res.admin)
      setRecoverySecret('')
      setStep('reset')
      showToast('Administrator identity verified.', 'success')
    } catch (err) {
      setError(getErrorMessage(err, 'Verification failed. Check your credentials and secret.'))
    } finally {
      setSubmitting(false)
    }
  }

  function validateNewPassword() {
    if (!newPassword || !confirmPassword) {
      return 'Both password fields are required.'
    }
    if (newPassword.length < 8) {
      return 'New password must be at least 8 characters long.'
    }
    if (!/[A-Za-z]/.test(newPassword)) {
      return 'New password must include at least one letter.'
    }
    if (!/[0-9]/.test(newPassword)) {
      return 'New password must include at least one number.'
    }
    if (newPassword !== confirmPassword) {
      return 'New password and confirmation do not match.'
    }
    return ''
  }

  async function handleReset(e) {
    e.preventDefault()
    setError('')
    const validationErr = validateNewPassword()
    if (validationErr) {
      setError(validationErr)
      return
    }

    setSubmitting(true)
    try {
      const res = await authService.resetAdminPassword({
        recovery_token: recoveryToken,
        new_password: newPassword,
        confirm_password: confirmPassword,
      })
      const msg = res.message || 'Administrator password reset successfully.'
      setSuccessMsg(msg)
      setNewPassword('')
      setConfirmPassword('')
      setRecoveryToken('')
      setStep('done')
      showToast(msg, 'success')
    } catch (err) {
      setError(getErrorMessage(err, 'Could not reset administrator password.'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="auth-wrap">
      <div className="auth-card" style={{ maxWidth: 500 }}>
        <div style={{ textAlign: 'center', marginBottom: 22 }}>
          <div style={{ marginBottom: 12 }}>
            <BrandLogo to="/" badge="Admin" centered />
          </div>
          <h1 style={{ fontSize: 25, marginBottom: 6 }}>Admin Password Recovery</h1>
          <p style={{ fontSize: 14, color: 'var(--fv-text-muted)' }}>
            {step === 'verify' &&
              'Verify your administrator account using the server recovery secret'}
            {step === 'reset' && 'Set a new password for your administrator account'}
            {step === 'done' && 'Your administrator password has been updated'}
          </p>
        </div>

        {error && (
          <div className="alert-banner error" role="alert">
            {error}
          </div>
        )}

        {step === 'verify' && (
          <form onSubmit={handleVerify}>
            <div className="form-field">
              <label htmlFor="admin_identifier">Administrator Email or Username *</label>
              <input
                id="admin_identifier"
                type="text"
                className="form-input"
                placeholder="Enter admin email or username"
                value={identifier}
                onChange={(e) => {
                  setIdentifier(e.target.value)
                  if (error) setError('')
                }}
                required
              />
            </div>

            <div className="form-field">
              <label htmlFor="recovery_secret">One-Time Recovery Secret *</label>
              <div className="password-input-wrap">
                <input
                  id="recovery_secret"
                  type={showSecret ? 'text' : 'password'}
                  className="form-input"
                  placeholder="Enter ADMIN_RECOVERY_SECRET from backend .env"
                  value={recoverySecret}
                  onChange={(e) => {
                    setRecoverySecret(e.target.value)
                    if (error) setError('')
                  }}
                  autoComplete="off"
                  required
                />
                <button
                  type="button"
                  className="password-toggle-btn"
                  onClick={() => setShowSecret((v) => !v)}
                  aria-label={showSecret ? 'Hide recovery secret' : 'Show recovery secret'}
                >
                  {showSecret ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>

            <div className="password-requirements">
              <ShieldCheck size={15} color="#198754" style={{ flexShrink: 0, marginTop: 2 }} />
              <span>
                Only the existing active administrator account can use this one-time recovery
                secret. It is automatically invalidated after one successful reset.
              </span>
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-lg"
              style={{ width: '100%' }}
              disabled={submitting}
            >
              <ShieldCheck size={17} />
              {submitting ? 'Verifying...' : 'Verify Administrator'}
            </button>
          </form>
        )}

        {step === 'reset' && (
          <form onSubmit={handleReset}>
            {verifiedAdmin && (
              <div className="alert-banner success" style={{ marginBottom: 18 }}>
                <CheckCircle2 size={17} style={{ flexShrink: 0 }} />
                <span>
                  Verified administrator: <strong>@{verifiedAdmin.username}</strong> (
                  {verifiedAdmin.email})
                </span>
              </div>
            )}

            <div className="form-field">
              <label htmlFor="new_admin_password">New Password *</label>
              <div className="password-input-wrap">
                <input
                  id="new_admin_password"
                  type={showNew ? 'text' : 'password'}
                  className="form-input"
                  placeholder="Min 8 characters with letters and numbers"
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value)
                    if (error) setError('')
                  }}
                  autoComplete="new-password"
                  required
                />
                <button
                  type="button"
                  className="password-toggle-btn"
                  onClick={() => setShowNew((v) => !v)}
                  aria-label={showNew ? 'Hide new password' : 'Show new password'}
                >
                  {showNew ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="confirm_admin_password">Confirm New Password *</label>
              <div className="password-input-wrap">
                <input
                  id="confirm_admin_password"
                  type={showConfirm ? 'text' : 'password'}
                  className="form-input"
                  placeholder="Re-enter new password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value)
                    if (error) setError('')
                  }}
                  autoComplete="new-password"
                  required
                />
                <button
                  type="button"
                  className="password-toggle-btn"
                  onClick={() => setShowConfirm((v) => !v)}
                  aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                >
                  {showConfirm ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-lg"
              style={{ width: '100%' }}
              disabled={submitting}
            >
              <KeyRound size={17} />
              {submitting ? 'Updating Password...' : 'Reset Admin Password'}
            </button>
          </form>
        )}

        {step === 'done' && (
          <div style={{ textAlign: 'center' }}>
            <div className="alert-banner success" style={{ justifyContent: 'center', marginBottom: 20 }}>
              <CheckCircle2 size={18} style={{ flexShrink: 0 }} />
              <span>{successMsg}</span>
            </div>
            <Link to="/login" className="btn btn-primary btn-lg" style={{ width: '100%' }}>
              Sign In to Admin Portal
            </Link>
          </div>
        )}

        <div style={{ textAlign: 'center', marginTop: 20 }}>
          <Link
            to="/login"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 14,
              fontWeight: 600,
              color: 'var(--fv-primary)',
            }}
          >
            <ArrowLeft size={15} /> Back to Login
          </Link>
        </div>
      </div>
    </div>
  )
}
