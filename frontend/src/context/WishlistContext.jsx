import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { useAuth } from './AuthContext'
import { useToast } from './ToastContext'
import { useLiveSync } from '../hooks/useLiveSync'
import { customerPortalService } from '../services/customerPortalService'
import { getErrorMessage } from '../utils/formatters'

const WishlistContext = createContext(null)
const STORAGE_KEY = 'freshveg_wishlist'

function readLocalWishlist() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function WishlistProvider({ children }) {
  const { isAuthenticated, isAdmin } = useAuth()
  const { showToast } = useToast()
  const [items, setItems] = useState(readLocalWishlist)
  const [loading, setLoading] = useState(false)

  const refreshWishlist = useCallback(async () => {
    if (!isAuthenticated || isAdmin) {
      setItems(readLocalWishlist())
      return
    }
    setLoading(true)
    try {
      const localIds = readLocalWishlist().map((i) => i.id).filter(Boolean)
      let res
      if (localIds.length > 0) {
        res = await customerPortalService.syncWishlistIds(localIds)
        localStorage.removeItem(STORAGE_KEY)
        window.dispatchEvent(new Event('freshveg_wishlist_updated'))
      } else {
        res = await customerPortalService.getWishlist()
      }
      setItems(res.items || [])
    } catch {
      // keep fallback state quietly
    } finally {
      setLoading(false)
    }
  }, [isAuthenticated, isAdmin])

  useEffect(() => {
    refreshWishlist()
  }, [refreshWishlist])

  useLiveSync(refreshWishlist, ['products', 'inventory'], 30000)

  const isWishlisted = useCallback(
    (productId) => items.some((i) => i.id === productId),
    [items]
  )

  const toggleWishlist = useCallback(
    async (product) => {
      if (!product?.id) return
      if (isAuthenticated && !isAdmin) {
        try {
          const res = await customerPortalService.toggleWishlist(product.id, 'toggle')
          setItems(res.items || [])
          showToast(
            res.wishlisted
              ? `Saved ${product.name} to your wishlist.`
              : `Removed ${product.name} from wishlist.`,
            res.wishlisted ? 'success' : 'info'
          )
        } catch (err) {
          showToast(getErrorMessage(err, 'Could not update wishlist.'), 'error')
        }
        return
      }

      // Guest wishlist in localStorage
      const exists = items.some((i) => i.id === product.id)
      const next = exists
        ? items.filter((i) => i.id !== product.id)
        : [product, ...items]
      setItems(next)
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      window.dispatchEvent(new Event('freshveg_wishlist_updated'))
      showToast(
        exists
          ? `Removed ${product.name} from wishlist.`
          : `Saved ${product.name} to wishlist.`,
        exists ? 'info' : 'success'
      )
    },
    [isAuthenticated, isAdmin, items, showToast]
  )

  const removeFromWishlist = useCallback(
    async (productId) => {
      if (isAuthenticated && !isAdmin) {
        try {
          await customerPortalService.removeFromWishlist(productId)
          setItems((prev) => prev.filter((i) => i.id !== productId))
          showToast('Removed from wishlist.', 'info')
        } catch (err) {
          showToast(getErrorMessage(err), 'error')
        }
        return
      }
      const next = items.filter((i) => i.id !== productId)
      setItems(next)
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      window.dispatchEvent(new Event('freshveg_wishlist_updated'))
      showToast('Removed from wishlist.', 'info')
    },
    [isAuthenticated, isAdmin, items, showToast]
  )

  return (
    <WishlistContext.Provider
      value={{
        wishlistItems: items,
        wishlistCount: items.length,
        loadingWishlist: loading,
        isWishlisted,
        toggleWishlist,
        removeFromWishlist,
        refreshWishlist,
      }}
    >
      {children}
    </WishlistContext.Provider>
  )
}

export function useWishlist() {
  const ctx = useContext(WishlistContext)
  if (!ctx) throw new Error('useWishlist must be used within WishlistProvider')
  return ctx
}
