import { useEffect, useState } from 'react'
import { ArrowLeft, CheckCircle2, Eye, EyeOff, KeyRound, Mail, RefreshCw, ShieldCheck } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import BrandLogo from '../components/BrandLogo'
import { useToast } from '../context/ToastContext'
import { authService } from '../services/authService'
import { getErrorMessage } from '../utils/formatters'

export default function ForgotPassword() {
  const { showToast } = useToast()
  const navigate = useNavigate()

  // Steps: 'email' -> 'otp' -> 'reset'
  const [step, setStep] = useState('email')
  const [email, setEmail] = useState('')
  const [otp, setOtp] = useState('')
  const [cooldown, setCooldown] = useState(0)
  const [resetToken, setResetToken] = useState('')

  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showNew, setShowNew] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)

  const [error, setError] = useState('')
  const [infoMsg, setInfoMsg] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (cooldown <= 0) return undefined
    const timer = setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000)
    return () => clearTimeout(timer)
  }, [cooldown])

  async function handleSendOtp(e) {
    if (e) e.preventDefault()
    setError('')
    setInfoMsg('')

    const normalized = email.trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      setError('Please enter a valid email address.')
      return
    }

    setSubmitting(true)
    try {
      const res = await authService.forgotPassword({ email: normalized })
      const msg =
        res.message ||
        'If an account is registered with this email, a 6-digit verification code has been sent.'
      setEmail(normalized)
      setInfoMsg(msg)
      setCooldown(Number(res.cooldown_seconds || 60))
      setStep('otp')
      showToast('Verification code sent to your email.', 'success')
    } catch (err) {
      const msg = getErrorMessage(err, 'Could not send verification code.')
      setError(msg)
      showToast(msg, 'error')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleVerifyOtp(e) {
    e.preventDefault()
    setError('')
    const code = otp.trim()
    if (!/^[0-9]{6}$/.test(code)) {
      setError('Enter the 6-digit numeric verification code.')
      return
    }

    setSubmitting(true)
    try {
      const res = await authService.verifyResetOtp({ email, otp: code })
      setResetToken(res.reset_token)
      setOtp('')
      setInfoMsg('')
      setStep('reset')
      showToast('Code verified. Set your new password.', 'success')
    } catch (err) {
      const msg = getErrorMessage(err, 'Invalid or expired verification code.')
      setError(msg)
    } finally {
      setSubmitting(false)
    }
  }

  function validatePasswordFields() {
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

  async function handleResetPassword(e) {
    e.preventDefault()
    setError('')

    const validationErr = validatePasswordFields()
    if (validationErr) {
      setError(validationErr)
      return
    }

    setSubmitting(true)
    try {
      const res = await authService.resetCustomerPassword({
        reset_token: resetToken,
        new_password: newPassword,
        confirm_password: confirmPassword,
      })
      const msg = res.message || 'Your password has been reset successfully.'
      setNewPassword('')
      setConfirmPassword('')
      setResetToken('')
      showToast(msg, 'success')
      navigate('/login', { replace: true })
    } catch (err) {
      const msg = getErrorMessage(err, 'Could not reset password. Please try again.')
      setError(msg)
      showToast(msg, 'error')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="auth-wrap">
      <div className="auth-card" style={{ maxWidth: 490 }}>
        <div style={{ textAlign: 'center', marginBottom: 22 }}>
          <div style={{ marginBottom: 12 }}>
            <BrandLogo to="/" centered />
          </div>
          <h1 style={{ fontSize: 25, marginBottom: 6 }}>Forgot Password</h1>
          <p style={{ fontSize: 14, color: 'var(--fv-text-muted)' }}>
            {step === 'email' &&
              'Enter your registered email to receive a 6-digit verification code'}
            {step === 'otp' && `Enter the 6-digit code sent to ${email}`}
            {step === 'reset' && 'Create a new password for your FreshVeg account'}
          </p>
        </div>

        {error && (
          <div className="alert-banner error" role="alert">
            {error}
          </div>
        )}

        {infoMsg && (
          <div className="alert-banner success" role="status">
            <CheckCircle2 size={17} style={{ flexShrink: 0 }} />
            <span>{infoMsg}</span>
          </div>
        )}

        {step === 'email' && (
          <form onSubmit={handleSendOtp}>
            <div className="form-field">
              <label htmlFor="reset_email">Registered Email Address *</label>
              <input
                id="reset_email"
                type="email"
                className="form-input"
                placeholder="Enter your email address"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value)
                  if (error) setError('')
                }}
                required
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-lg"
              style={{ width: '100%', marginTop: 6 }}
              disabled={submitting}
            >
              <Mail size={17} />
              {submitting ? 'Sending Code...' : 'Send Verification Code'}
            </button>
          </form>
        )}

        {step === 'otp' && (
          <form onSubmit={handleVerifyOtp}>
            <div className="form-field">
              <label htmlFor="reset_otp">6-Digit Verification Code *</label>
              <input
                id="reset_otp"
                type="text"
                inputMode="numeric"
                maxLength={6}
                className="form-input"
                placeholder="Enter 6-digit OTP"
                value={otp}
                onChange={(e) => {
                  setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))
                  if (error) setError('')
                }}
                style={{ letterSpacing: 4, fontWeight: 700, textAlign: 'center', fontSize: 18 }}
                required
              />
              <small style={{ color: 'var(--fv-text-muted)', fontSize: 12 }}>
                Code expires in 5 minutes.
              </small>
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-lg"
              style={{ width: '100%' }}
              disabled={submitting}
            >
              <ShieldCheck size={17} />
              {submitting ? 'Verifying Code...' : 'Verify OTP'}
            </button>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginTop: 14,
                gap: 10,
                flexWrap: 'wrap',
              }}
            >
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => {
                  setStep('email')
                  setOtp('')
                  setError('')
                  setInfoMsg('')
                }}
              >
                Change Email
              </button>

              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={cooldown > 0 || submitting}
                onClick={() => handleSendOtp()}
              >
                <RefreshCw size={14} />
                {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend OTP'}
              </button>
            </div>
          </form>
        )}

        {step === 'reset' && (
          <form onSubmit={handleResetPassword}>
            <div className="form-field">
              <label htmlFor="new_customer_password">New Password *</label>
              <div className="password-input-wrap">
                <input
                  id="new_customer_password"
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
              <label htmlFor="confirm_customer_password">Confirm New Password *</label>
              <div className="password-input-wrap">
                <input
                  id="confirm_customer_password"
                  type={showConfirm ? 'text' : 'password'}
                  className="form-input"
                  placeholder="Re-enter your new password"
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

            <div className="password-requirements">
              <ShieldCheck size={15} color="#198754" style={{ flexShrink: 0, marginTop: 2 }} />
              <span>
                Must be at least 8 characters, include at least one letter and one number, and
                differ from your previous password.
              </span>
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-lg"
              style={{ width: '100%' }}
              disabled={submitting}
            >
              <KeyRound size={17} />
              {submitting ? 'Resetting Password...' : 'Reset Password'}
            </button>
          </form>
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
            <ArrowLeft size={15} /> Back to Sign In
          </Link>
        </div>
      </div>
    </div>
  )
}
