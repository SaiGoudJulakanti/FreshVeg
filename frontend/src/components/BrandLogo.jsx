import { Link } from 'react-router-dom'

export function FreshVegEmblem({ size = 38 }) {
  return (
    <span
      className="brand-icon"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg
        width={Math.round(size * 0.6)}
        height={Math.round(size * 0.6)}
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M19.5 4.5C12.8 4.5 7.2 8.5 6 14.5C5.5 17 6 18.8 6 18.8C6 18.8 7.8 19.3 10.3 18.8C16.3 17.6 20 12 20 5.3C20 4.8 19.8 4.5 19.5 4.5Z"
          fill="#FFFFFF"
        />
        <path
          d="M4.8 19.8C7.4 17.2 11.4 13.3 16.5 8.8"
          stroke="#198754"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    </span>
  )
}

export default function BrandLogo({
  to = '/',
  onClick,
  badge = '',
  lightText = false,
  centered = false,
  size = 38,
}) {
  const content = (
    <>
      <FreshVegEmblem size={size} />
      <span
        className="brand-wordmark"
        style={lightText ? { color: '#4ade80' } : undefined}
      >
        Fresh<span style={lightText ? { color: '#ffffff' } : undefined}>Veg</span>
      </span>
      {badge && <span className="admin-brand-pill">{badge}</span>}
    </>
  )

  const style = centered ? { justifyContent: 'center' } : undefined

  if (!to) {
    return (
      <span className="brand-logo" style={style}>
        {content}
      </span>
    )
  }

  return (
    <Link to={to} className="brand-logo" style={style} onClick={onClick}>
      {content}
    </Link>
  )
}
