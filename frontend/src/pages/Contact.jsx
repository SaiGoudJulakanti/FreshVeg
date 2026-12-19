import { useEffect, useState } from 'react'
import { Clock, Mail, MapPin, Phone, Send } from 'lucide-react'
import { useToast } from '../context/ToastContext'
import { contactService } from '../services/contactService'
import { getErrorMessage } from '../utils/formatters'

export default function Contact() {
  const { showToast } = useToast()
  const [info, setInfo] = useState({
    business_email: 'support@freshveg.local',
    business_phone: '+91 98765 43210',
    business_address: 'Green Market Hub, Sector 14, Bengaluru',
  })

  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    subject: '',
    message: '',
  })
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)

  useEffect(() => {
    contactService
      .getBusinessInfo()
      .then((res) => setInfo(res))
      .catch(() => {})
  }, [])

  function handleChange(e) {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }))
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setSubmitting(true)
    try {
      const res = await contactService.submitContact(form)
      showToast(res.message || 'Message sent successfully!', 'success')
      setSubmitted(true)
      setForm({ name: '', email: '', phone: '', subject: '', message: '' })
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not submit contact message.'), 'error')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="page-section">
      <div className="container">
        <div className="page-header">
          <span className="section-eyebrow">Contact Us</span>
          <h1>We&apos;d Love to Hear From You</h1>
          <p>Questions about an order, bulk farm supply, or feedback? Reach out anytime.</p>
        </div>

        <div className="two-col-layout">
          <form className="card" style={{ padding: 28 }} onSubmit={handleSubmit}>
            <h2 style={{ fontSize: 21, marginBottom: 18 }}>Send a Message</h2>

            {submitted && (
              <div
                style={{
                  background: 'var(--fv-light-green)',
                  color: 'var(--fv-primary)',
                  padding: '12px 16px',
                  borderRadius: 10,
                  marginBottom: 16,
                  fontSize: 14,
                  fontWeight: 500,
                }}
              >
                Your message has been received! Our support team will reply soon.
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
              <div className="form-field">
                <label htmlFor="name">Your Name *</label>
                <input
                  id="name"
                  name="name"
                  className="form-input"
                  value={form.name}
                  onChange={handleChange}
                  required
                />
              </div>

              <div className="form-field">
                <label htmlFor="email">Email Address *</label>
                <input
                  id="email"
                  name="email"
                  type="email"
                  className="form-input"
                  value={form.email}
                  onChange={handleChange}
                  required
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
              <div className="form-field">
                <label htmlFor="phone">Phone Number</label>
                <input
                  id="phone"
                  name="phone"
                  type="tel"
                  className="form-input"
                  placeholder="10-digit number"
                  value={form.phone}
                  onChange={handleChange}
                />
              </div>

              <div className="form-field">
                <label htmlFor="subject">Subject *</label>
                <input
                  id="subject"
                  name="subject"
                  className="form-input"
                  placeholder="Order inquiry, feedback..."
                  value={form.subject}
                  onChange={handleChange}
                  required
                />
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="message">Message *</label>
              <textarea
                id="message"
                name="message"
                rows="4"
                className="form-textarea"
                placeholder="Tell us how we can help..."
                value={form.message}
                onChange={handleChange}
                required
              />
            </div>

            <button type="submit" className="btn btn-primary btn-lg" disabled={submitting}>
              <Send size={16} />
              {submitting ? 'Sending...' : 'Send Message'}
            </button>
          </form>

          <aside className="card" style={{ padding: 28, background: 'var(--fv-bg-secondary)' }}>
            <h2 style={{ fontSize: 20, marginBottom: 18 }}>Customer Support</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                <div className="stat-icon">
                  <Mail size={20} />
                </div>
                <div>
                  <strong style={{ display: 'block' }}>Email Support</strong>
                  <span style={{ color: 'var(--fv-text-muted)', fontSize: 14 }}>
                    {info.business_email}
                  </span>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                <div className="stat-icon">
                  <Phone size={20} />
                </div>
                <div>
                  <strong style={{ display: 'block' }}>Helpline</strong>
                  <span style={{ color: 'var(--fv-text-muted)', fontSize: 14 }}>
                    {info.business_phone}
                  </span>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                <div className="stat-icon">
                  <MapPin size={20} />
                </div>
                <div>
                  <strong style={{ display: 'block' }}>Dispatch Hub Address</strong>
                  <span style={{ color: 'var(--fv-text-muted)', fontSize: 14 }}>
                    {info.business_address}
                  </span>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                <div className="stat-icon">
                  <Clock size={20} />
                </div>
                <div>
                  <strong style={{ display: 'block' }}>Support Hours</strong>
                  <span style={{ color: 'var(--fv-text-muted)', fontSize: 14 }}>
                    Monday – Sunday, 7:00 AM – 9:00 PM IST
                  </span>
                </div>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </section>
  )
}
