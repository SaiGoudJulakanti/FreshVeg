import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import {
  BULK_DISCOUNT_AMOUNT,
  BULK_DISCOUNT_THRESHOLD,
  FREE_DELIVERY_THRESHOLD,
  STANDARD_DELIVERY_CHARGE,
} from '../utils/constants'
import { useLiveSync } from '../hooks/useLiveSync'
import api from '../services/api'
import { customerPortalService } from '../services/customerPortalService'
import { productService } from '../services/productService'
import { useAuth } from './AuthContext'
import { useToast } from './ToastContext'

const CartContext = createContext(null)
const STORAGE_KEY = 'freshveg_cart_v1'

function loadStoredCart() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function CartProvider({ children }) {
  const { isAuthenticated, isAdmin } = useAuth()
  const [cart, setCart] = useState(loadStoredCart)
  const [promoCode, setPromoCode] = useState('')
  const [appliedCoupon, setAppliedCoupon] = useState(null)
  const [deliveryConfig, setDeliveryConfig] = useState({
    freeThreshold: FREE_DELIVERY_THRESHOLD,
    standardCharge: STANDARD_DELIVERY_CHARGE,
  })
  const { showToast } = useToast()

  const loadDeliveryConfig = useCallback(async () => {
    try {
      const { data } = await api.get('/settings/public/')
      if (data?.settings) {
        setDeliveryConfig({
          freeThreshold: Number(data.settings.free_delivery_threshold ?? FREE_DELIVERY_THRESHOLD),
          standardCharge: Number(data.settings.standard_delivery_charge ?? STANDARD_DELIVERY_CHARGE),
        })
      }
    } catch {
      // Keep constant fallback quietly
    }
  }, [])

  useEffect(() => {
    loadDeliveryConfig()
  }, [loadDeliveryConfig])

  useLiveSync(loadDeliveryConfig, ['settings'], 60000)
  const hydratedAuthRef = useRef(false)
  const lastSyncedSignatureRef = useRef('')

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cart))
    if (!isAuthenticated || isAdmin || !hydratedAuthRef.current) return
    const sig = JSON.stringify(cart.map((i) => ({ id: i.id, q: i.quantity })))
    if (sig === lastSyncedSignatureRef.current) return
    const timer = setTimeout(async () => {
      try {
        lastSyncedSignatureRef.current = sig
        const res = await customerPortalService.syncCart(
          cart.map((i) => ({ product_id: i.id, quantity: i.quantity }))
        )
        if (Array.isArray(res.notices) && res.notices.length > 0) {
          res.notices.forEach((msg) => showToast(msg, 'warning'))
          const updatedItems = res.items || []
          lastSyncedSignatureRef.current = JSON.stringify(
            updatedItems.map((i) => ({ id: i.id, q: i.quantity }))
          )
          setCart(updatedItems)
        }
      } catch {
        // Ignore network errors while preserving localStorage cart
      }
    }, 250)
    return () => clearTimeout(timer)
  }, [cart, isAuthenticated, isAdmin, showToast])

  useEffect(() => {
    if (!isAuthenticated || isAdmin) {
      hydratedAuthRef.current = false
      lastSyncedSignatureRef.current = ''
      return
    }
    if (hydratedAuthRef.current) return

    async function syncOnLogin() {
      const localItems = loadStoredCart()
      try {
        const res =
          localItems.length > 0
            ? await customerPortalService.syncCart(
                localItems.map((i) => ({ product_id: i.id, quantity: i.quantity }))
              )
            : await customerPortalService.getCart()
        if (Array.isArray(res.items)) {
          lastSyncedSignatureRef.current = JSON.stringify(
            res.items.map((i) => ({ id: i.id, q: i.quantity }))
          )
          setCart(res.items)
        }
        if (Array.isArray(res.notices) && res.notices.length > 0) {
          res.notices.forEach((msg) => showToast(msg, 'warning'))
        }
      } catch {
        // ignore quietly
      } finally {
        hydratedAuthRef.current = true
      }
    }
    syncOnLogin()
  }, [isAuthenticated, isAdmin, showToast])

  const revalidateCartWithBackend = useCallback(async () => {
    const current = loadStoredCart()
    if (current.length === 0) return
    try {
      const payloadItems = current.map((i) => ({ product_id: i.id, quantity: i.quantity }))
      const res =
        isAuthenticated && !isAdmin
          ? await customerPortalService.syncCart(payloadItems)
          : await productService.validateCart(payloadItems)

      const freshItems = res.items || []
      const oldPriceStockSig = JSON.stringify(
        current.map((i) => ({
          id: i.id,
          q: i.quantity,
          p: Number(i.price),
          s: Number(i.stock_quantity),
        }))
      )
      const newPriceStockSig = JSON.stringify(
        freshItems.map((i) => ({
          id: i.id,
          q: i.quantity,
          p: Number(i.price),
          s: Number(i.stock_quantity),
        }))
      )
      if (oldPriceStockSig !== newPriceStockSig) {
        lastSyncedSignatureRef.current = JSON.stringify(
          freshItems.map((i) => ({ id: i.id, q: i.quantity }))
        )
        setCart(freshItems)
      }
      if (Array.isArray(res.notices) && res.notices.length > 0) {
        res.notices.forEach((msg) => showToast(msg, 'warning'))
      }
    } catch {
      // Keep cached cart cleanly if backend unreachable
    }
  }, [isAuthenticated, isAdmin, showToast])

  useLiveSync(revalidateCartWithBackend, ['products', 'inventory', 'categories'], 25000)

  const addToCart = useCallback(
    (product, qtyToAdd = 1) => {
      const maxStock = Number(product.stock_quantity ?? 0)
      if (!product.is_available || maxStock <= 0) {
        showToast(`${product.name} is currently out of stock.`, 'warning')
        return false
      }

      let addedOk = true
      setCart((prev) => {
        const existing = prev.find((item) => item.id === product.id)
        if (existing) {
          const nextQty = existing.quantity + qtyToAdd
          if (nextQty > maxStock) {
            addedOk = false
            return prev
          }
          return prev.map((item) =>
            item.id === product.id
              ? {
                  ...item,
                  price: Number(product.price),
                  stock_quantity: maxStock,
                  quantity: nextQty,
                }
              : item
          )
        }
        if (qtyToAdd > maxStock) {
          addedOk = false
          return prev
        }
        return [
          ...prev,
          {
            id: product.id,
            name: product.name,
            price: Number(product.price),
            unit: product.unit,
            image: product.image,
            category_name: product.category_name,
            stock_quantity: maxStock,
            quantity: qtyToAdd,
          },
        ]
      })

      if (!addedOk) {
        showToast(`Only ${maxStock} ${product.unit} of ${product.name} available in stock.`, 'warning')
        return false
      }
      showToast(`Added ${product.name} to your cart.`, 'success')
      return true
    },
    [showToast]
  )

  const updateQuantity = useCallback(
    (productId, nextQty) => {
      setCart((prev) => {
        const target = prev.find((item) => item.id === productId)
        if (!target) return prev
        if (nextQty <= 0) {
          return prev.filter((item) => item.id !== productId)
        }
        const maxStock = Number(target.stock_quantity ?? 99)
        if (nextQty > maxStock) {
          showToast(`Maximum available stock (${maxStock}) reached for ${target.name}.`, 'warning')
          return prev
        }
        return prev.map((item) =>
          item.id === productId ? { ...item, quantity: nextQty } : item
        )
      })
    },
    [showToast]
  )

  const removeFromCart = useCallback(
    (productId) => {
      setCart((prev) => prev.filter((item) => item.id !== productId))
      showToast('Item removed from cart.', 'info')
    },
    [showToast]
  )

  const clearCart = useCallback(() => {
    setCart([])
    setPromoCode('')
    setAppliedCoupon(null)
    if (isAuthenticated && !isAdmin) {
      customerPortalService.clearServerCart().catch(() => {})
    }
  }, [isAuthenticated, isAdmin])

  const applyCouponData = useCallback((couponInfo) => {
    if (!couponInfo) {
      setAppliedCoupon(null)
      return
    }
    setPromoCode(couponInfo.code || '')
    setAppliedCoupon(couponInfo)
  }, [])

  const cartCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart]
  )

  const subtotal = useMemo(
    () =>
      Number(
        cart.reduce((sum, item) => sum + Number(item.price) * item.quantity, 0).toFixed(2)
      ),
    [cart]
  )

  const deliveryCharge = useMemo(() => {
    if (subtotal === 0) return 0
    return subtotal >= deliveryConfig.freeThreshold ? 0 : deliveryConfig.standardCharge
  }, [subtotal, deliveryConfig])

  const discount = useMemo(() => {
    if (subtotal === 0) return 0
    const normalized = promoCode.trim().toUpperCase()
    if (appliedCoupon && appliedCoupon.code === normalized) {
      if (appliedCoupon.discount_type === 'percentage' && appliedCoupon.discount_value) {
        let calc = Number(((subtotal * Number(appliedCoupon.discount_value)) / 100).toFixed(2))
        if (appliedCoupon.max_discount && Number(appliedCoupon.max_discount) > 0) {
          calc = Math.min(calc, Number(appliedCoupon.max_discount))
        }
        return Math.min(calc, subtotal)
      }
      if (appliedCoupon.discount_type === 'fixed' && appliedCoupon.discount_value) {
        return Math.min(Number(appliedCoupon.discount_value), subtotal)
      }
      return Math.min(Number(appliedCoupon.discount || 0), subtotal)
    }
    if (normalized === 'FRESH10') {
      return Math.min(Number((subtotal * 0.1).toFixed(2)), 100)
    }
    if (!normalized && subtotal >= BULK_DISCOUNT_THRESHOLD) {
      return BULK_DISCOUNT_AMOUNT
    }
    return 0
  }, [subtotal, promoCode, appliedCoupon])

  const finalTotal = useMemo(
    () => Math.max(0, Number((subtotal + deliveryCharge - discount).toFixed(2))),
    [subtotal, deliveryCharge, discount]
  )

  return (
    <CartContext.Provider
      value={{
        cart,
        cartCount,
        subtotal,
        deliveryCharge,
        freeDeliveryThreshold: deliveryConfig.freeThreshold,
        discount,
        finalTotal,
        promoCode,
        setPromoCode,
        appliedCoupon,
        applyCouponData,
        addToCart,
        updateQuantity,
        removeFromCart,
        clearCart,
      }}
    >
      {children}
    </CartContext.Provider>
  )
}

export function useCart() {
  const ctx = useContext(CartContext)
  if (!ctx) throw new Error('useCart must be used within CartProvider')
  return ctx
}
