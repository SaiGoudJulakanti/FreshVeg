import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react'
import { useToast } from '../context/ToastContext'

const ICONS = {
  success: <CheckCircle2 size={18} color="#198754" />,
  error: <XCircle size={18} color="#dc3545" />,
  warning: <AlertTriangle size={18} color="#d97706" />,
  info: <Info size={18} color="#0d6efd" />,
}

export default function ToastContainer() {
  const { toasts, removeToast } = useToast()
  if (toasts.length === 0) return null

  return (
    <div className="toast-container" role="status" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast toast-${toast.type}`}>
          <div className="toast-body">
            {ICONS[toast.type] || ICONS.info}
            <span>{toast.message}</span>
          </div>
          <button
            className="toast-close"
            onClick={() => removeToast(toast.id)}
            aria-label="Close notification"
          >
            <X size={16} />
          </button>
        </div>
      ))}
    </div>
  )
}
