import { Mail, MapPin, Phone } from 'lucide-react'
import { Link } from 'react-router-dom'
import BrandLogo from './BrandLogo'

export default function Footer() {
  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))' }}>
          <div>
            <div style={{ marginBottom: 12 }}>
              <BrandLogo to="/" lightText />
            </div>
            <p>
              Fresh choices, healthy living. Direct farm-fresh vegetables and fruits delivered
              straight to your doorstep with verified quality.
            </p>
            <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
              <a
                href="https://instagram.com"
                target="_blank"
                rel="noreferrer"
                aria-label="FreshVeg Instagram"
                className="nav-icon-btn"
                style={{ width: 34, height: 34, background: 'rgba(255,255,255,0.1)', color: '#fff', borderColor: 'rgba(255,255,255,0.2)' }}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="20" height="20" x="2" y="2" rx="5" ry="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><line x1="17.5" x2="17.51" y1="6.5" y2="6.5"/></svg>
              </a>
              <a
                href="https://facebook.com"
                target="_blank"
                rel="noreferrer"
                aria-label="FreshVeg Facebook"
                className="nav-icon-btn"
                style={{ width: 34, height: 34, background: 'rgba(255,255,255,0.1)', color: '#fff', borderColor: 'rgba(255,255,255,0.2)' }}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/></svg>
              </a>
              <a
                href="https://x.com"
                target="_blank"
                rel="noreferrer"
                aria-label="FreshVeg X"
                className="nav-icon-btn"
                style={{ width: 34, height: 34, background: 'rgba(255,255,255,0.1)', color: '#fff', borderColor: 'rgba(255,255,255,0.2)' }}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 4l16 16"/><path d="M20 4L4 20"/></svg>
              </a>
            </div>
          </div>

          <div>
            <h4>About FreshVeg</h4>
            <ul>
              <li>
                <Link to="/about">Our Story &amp; Quality</Link>
              </li>
              <li>
                <Link to="/shop">Shop All Produce</Link>
              </li>
              <li>
                <Link to="/categories">Browse Categories</Link>
              </li>
              <li>
                <Link to="/offers">Offers &amp; Coupons</Link>
              </li>
            </ul>
          </div>

          <div>
            <h4>Customer Support</h4>
            <ul>
              <li>
                <Link to="/support">Help Center &amp; FAQs</Link>
              </li>
              <li>
                <Link to="/orders">Track My Orders</Link>
              </li>
              <li>
                <Link to="/wishlist">Saved Wishlist</Link>
              </li>
              <li>
                <Link to="/contact">Contact Us</Link>
              </li>
            </ul>
          </div>

          <div>
            <h4>Policies</h4>
            <ul>
              <li>
                <Link to="/policies/privacy">Privacy Policy</Link>
              </li>
              <li>
                <Link to="/policies/terms">Terms and Conditions</Link>
              </li>
              <li>
                <Link to="/policies/refunds">Return and Refund Policy</Link>
              </li>
            </ul>
          </div>

          <div>
            <h4>Contact Information</h4>
            <ul>
              <li style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Mail size={15} />
                <span>support@freshveg.local</span>
              </li>
              <li style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Phone size={15} />
                <span>+91 98765 43210</span>
              </li>
              <li style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                <MapPin size={15} style={{ marginTop: 4, flexShrink: 0 }} />
                <span>Green Market Hub, Sector 14, Bengaluru</span>
              </li>
            </ul>
          </div>
        </div>

        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} FreshVeg. All rights reserved.</span>
          <span>Farm-fresh produce • Free delivery on orders ₹499+</span>
        </div>
      </div>
    </footer>
  )
}
