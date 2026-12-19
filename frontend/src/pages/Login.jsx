import { useState } from 'react'
import { Eye, EyeOff, LogIn } from 'lucide-react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import BrandLogo from '../components/BrandLogo'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { getErrorMessage } from '../utils/formatters'

export default function Login() {
  const { login } = useAuth()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const isAdminLoginRoute = location.pathname === '/admin/login'

  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const redirectTo = searchParams.get('redirect') || ''

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      const data = await login({ identifier: identifier.trim(), password })
      showToast(`Welcome back, ${data.user.full_name}!`, 'success')
      if (data.user.role === 'ADMIN') {
        const adminTarget = redirectTo.startsWith('/admin') && redirectTo !== '/admin/login' ? redirectTo : '/admin'
        navigate(adminTarget, { replace: true })
      } else {
        const customerTarget =
          redirectTo && !redirectTo.startsWith('/admin') ? redirectTo : '/dashboard'
        navigate(customerTarget, { replace: true })
      }
    } catch (err) {
      setError(getErrorMessage(err, 'Invalid login credentials.'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <div style={{ marginBottom: 12 }}>
            <BrandLogo to="/" centered />
          </div>
          <h1 style={{ fontSize: 26, marginBottom: 6 }}>Welcome Back</h1>
          <p style={{ fontSize: 14, color: 'var(--fv-text-muted)' }}>
            Sign in with your email or username
          </p>
        </div>

        {error && (
          <div
            style={{
              background: 'var(--fv-danger-light)',
              color: 'var(--fv-danger)',
              padding: '10px 14px',
              borderRadius: 10,
              fontSize: 13,
              marginBottom: 16,
            }}
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="form-field">
            <label htmlFor="identifier">Email or Username</label>
            <input
              id="identifier"
              type="text"
              className="form-input"
              placeholder="Enter your email or username"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              required
            />
          </div>

          <div className="form-field">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <label htmlFor="password">Password</label>
              <Link
                to={isAdminLoginRoute ? '/admin/forgot-password' : '/forgot-password'}
                style={{ fontSize: 12, fontWeight: 600, color: 'var(--fv-primary)' }}
              >
                Forgot Password?
              </Link>
            </div>
            <div className="password-input-wrap">
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                className="form-input"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button
                type="button"
                className="password-toggle-btn"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                title={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            className="btn btn-primary btn-lg"
            style={{ width: '100%', marginTop: 6 }}
            disabled={submitting}
          >
            <LogIn size={17} />
            {submitting ? 'Signing In...' : 'Sign In'}
          </button>
        </form>

        <p style={{ textAlign: 'center', fontSize: 14, color: 'var(--fv-text-muted)', marginTop: 20 }}>
          Don&apos;t have an account?{' '}
          <Link to="/register" style={{ color: 'var(--fv-primary)', fontWeight: 600 }}>
            Create one
          </Link>
        </p>
      </div>
    </div>
  )
}
