import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Lock, LogOut, Mail, ShieldCheck } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'

export default function AdminProfileMenu() {
  const { user, logout } = useAuth()
  const { showToast } = useToast()
  const navigate = useNavigate()

  const [open, setOpen] = useState(false)
  const wrapRef = useRef(null)

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') setOpen(false)
    }
    function handleClickOutside(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    document.addEventListener('mousedown', handleClickOutside)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [])

  function handleLogout() {
    setOpen(false)
    logout()
    showToast('Signed out from Admin Portal.', 'info')
    navigate('/login')
  }

  const adminName = user?.full_name || user?.username || 'Admin'
  const adminRole = user?.role === 'ADMIN' ? 'Administrator' : 'Staff'
  const avatarInitial = (adminName[0] || 'A').toUpperCase()

  return (
    <div className="adm-profile-area">
      <div className="adm-popover-wrap" ref={wrapRef}>
        <button
          type="button"
          className={`adm-profile-trigger ${open ? 'active' : ''}`}
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label="Administrator account menu"
        >
          <span className="adm-avatar">{avatarInitial}</span>
          <span className="adm-profile-labels">
            <strong className="adm-profile-name">{adminName}</strong>
            <small className="adm-profile-role">{adminRole}</small>
          </span>
          <ChevronDown size={15} className="adm-profile-caret" />
        </button>

        {open && (
          <div className="adm-dropdown-panel adm-profile-panel" role="menu">
            <div className="adm-profile-summary">
              <div className="adm-profile-summary-top">
                <span className="adm-avatar">{avatarInitial}</span>
                <div>
                  <strong>{adminName}</strong>
                  <span className="badge badge-green" style={{ marginTop: 3 }}>
                    <ShieldCheck size={11} /> {adminRole}
                  </span>
                </div>
              </div>
              <div className="adm-profile-summary-meta">
                <span>
                  <Mail size={12} /> {user?.email || 'admin@freshveg.local'}
                </span>
                {user?.username && <span>@{user.username}</span>}
              </div>
            </div>

            <Link
              to="/admin/reset-password"
              className="adm-menu-link"
              onClick={() => setOpen(false)}
              role="menuitem"
            >
              <Lock size={15} />
              <span>Change Password</span>
            </Link>

            <button
              type="button"
              className="adm-menu-link danger"
              onClick={handleLogout}
              role="menuitem"
            >
              <LogOut size={15} />
              <span>Logout</span>
            </button>
          </div>
        )}
      </div>

      <button
        type="button"
        className="adm-logout-direct"
        onClick={handleLogout}
        title="Logout"
        aria-label="Logout from Admin Portal"
      >
        <LogOut size={15} />
        <span>Logout</span>
      </button>
    </div>
  )
}
