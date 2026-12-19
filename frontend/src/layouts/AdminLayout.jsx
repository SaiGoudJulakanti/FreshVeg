import { Outlet } from 'react-router-dom'
import AdminHeader from '../components/admin/AdminHeader'

export default function AdminLayout() {
  return (
    <div className="admin-portal-shell">
      <AdminHeader />
      <main className="admin-portal-main">
        <div className="container admin-content">
          <Outlet />
        </div>
      </main>
    </div>
  )
}
