import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import ProtectedRoute from './components/ProtectedRoute'
import ToastContainer from './components/ToastContainer'
import { AuthProvider } from './context/AuthContext'
import { CartProvider } from './context/CartContext'
import { ToastProvider } from './context/ToastContext'
import { WishlistProvider } from './context/WishlistContext'
import AdminLayout from './layouts/AdminLayout'
import MainLayout from './layouts/MainLayout'

import About from './pages/About'
import AdminForgotPassword from './pages/AdminForgotPassword'
import Cart from './pages/Cart'
import Categories from './pages/Categories'
import Checkout from './pages/Checkout'
import Contact from './pages/Contact'
import CustomerDashboard from './pages/CustomerDashboard'
import CustomerNotifications from './pages/CustomerNotifications'
import CustomerSupport from './pages/CustomerSupport'
import ForgotPassword from './pages/ForgotPassword'
import Home from './pages/Home'
import Login from './pages/Login'
import MyOrders from './pages/MyOrders'
import Offers from './pages/Offers'
import PolicyPage from './pages/PolicyPage'
import ProductDetails from './pages/ProductDetails'
import Register from './pages/Register'
import ResetPassword from './pages/ResetPassword'
import Shop from './pages/Shop'
import Wishlist from './pages/Wishlist'

import AdminCategories from './pages/admin/AdminCategories'
import AdminCoupons from './pages/admin/AdminCoupons'
import AdminCustomers from './pages/admin/AdminCustomers'
import AdminDeliveries from './pages/admin/AdminDeliveries'
import AdminInventory from './pages/admin/AdminInventory'
import AdminNotifications from './pages/admin/AdminNotifications'
import AdminOrders from './pages/admin/AdminOrders'
import AdminOverview from './pages/admin/AdminOverview'
import AdminProducts from './pages/admin/AdminProducts'
import AdminReports from './pages/admin/AdminReports'
import AdminReviews from './pages/admin/AdminReviews'
import AdminSettings from './pages/admin/AdminSettings'

function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <WishlistProvider>
            <CartProvider>
              <ToastContainer />
              <Routes>
                {/* Public & Customer Storefront Routes */}
                <Route element={<MainLayout />}>
                  <Route path="/" element={<Home />} />
                  <Route path="/shop" element={<Shop />} />
                  <Route path="/categories" element={<Categories />} />
                  <Route path="/offers" element={<Offers />} />
                  <Route path="/wishlist" element={<Wishlist />} />
                  <Route path="/product/:id" element={<ProductDetails />} />
                  <Route path="/cart" element={<Cart />} />
                  <Route path="/about" element={<About />} />
                  <Route path="/contact" element={<Contact />} />
                  <Route path="/support" element={<CustomerSupport />} />
                  <Route path="/policies/:type" element={<PolicyPage />} />
                  <Route path="/login" element={<Login />} />
                  <Route path="/forgot-password" element={<ForgotPassword />} />
                  <Route path="/admin/login" element={<Login />} />
                  <Route path="/admin/forgot-password" element={<AdminForgotPassword />} />
                  <Route path="/register" element={<Register />} />

                  <Route
                    path="/checkout"
                    element={
                      <ProtectedRoute requireCustomer>
                        <Checkout />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/dashboard"
                    element={
                      <ProtectedRoute requireCustomer>
                        <CustomerDashboard />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/orders"
                    element={
                      <ProtectedRoute requireCustomer>
                        <MyOrders />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/notifications"
                    element={
                      <ProtectedRoute requireCustomer>
                        <CustomerNotifications />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/reset-password"
                    element={
                      <ProtectedRoute requireCustomer>
                        <ResetPassword />
                      </ProtectedRoute>
                    }
                  />
                </Route>

              {/* Admin Protected Routes */}
              <Route
                path="/admin"
                element={
                  <ProtectedRoute requireAdmin>
                    <AdminLayout />
                  </ProtectedRoute>
                }
              >
                <Route index element={<AdminOverview />} />
                <Route path="products" element={<AdminProducts />} />
                <Route path="categories" element={<AdminCategories />} />
                <Route path="orders" element={<AdminOrders />} />
                <Route path="customers" element={<AdminCustomers />} />
                <Route path="inventory" element={<AdminInventory />} />
                <Route path="reports" element={<AdminReports />} />
                <Route path="coupons" element={<AdminCoupons />} />
                <Route path="deliveries" element={<AdminDeliveries />} />
                <Route path="notifications" element={<AdminNotifications />} />
                <Route path="reviews" element={<AdminReviews />} />
                <Route path="settings" element={<AdminSettings />} />
                <Route path="reset-password" element={<ResetPassword />} />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
            </CartProvider>
          </WishlistProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  )
}

export default App
