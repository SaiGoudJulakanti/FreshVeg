export default function LoadingSpinner({ message = 'Loading fresh produce...' }) {
  return (
    <div className="spinner-wrap" role="status" aria-live="polite">
      <div className="spinner" />
      <span>{message}</span>
    </div>
  )
}
