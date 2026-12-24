import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import '@fontsource/gilda-display/400.css'
import '@fontsource-variable/figtree/index.css'
import '@fontsource-variable/el-messiri/index.css'
import '@fontsource/ibm-plex-sans-arabic/arabic-400.css'
import '@fontsource/ibm-plex-sans-arabic/arabic-500.css'
import '@fontsource/ibm-plex-sans-arabic/arabic-600.css'
import './index.css'
import { basename } from './lib/i18n'
import { useStore } from './lib/api'
import { isConfigured } from './lib/supabase'
import { setCurrency } from './lib/util'
import { Layout } from './components/Layout'
import { Notice, Spinner, Toaster } from './components/ui'
import Home from './pages/Home'
import Shop from './pages/Shop'
import Product from './pages/Product'
import Bundles, { BundlePage } from './pages/Bundles'
import About from './pages/About'
import Cart from './pages/Cart'
import Checkout from './pages/Checkout'
import OrderPlaced from './pages/OrderPlaced'
import NotFound from './pages/NotFound'

const Admin = lazy(() => import('./admin/AdminApp'))
const client = new QueryClient({ defaultOptions: { queries: { retry: 1 } } })

function App() {
  const { data } = useStore()
  if (data) setCurrency(data.settings.currency)
  return (
    <Suspense fallback={<div className="grid min-h-dvh place-items-center text-wine"><Spinner /></div>}>
      <Routes>
        <Route path="/admin/*" element={<Admin />} />
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="shop/:size?" element={<Shop />} />
          <Route path="perfume/:slug" element={<Product />} />
          <Route path="bundles" element={<Bundles />} />
          <Route path="bundles/:slug" element={<BundlePage />} />
          <Route path="about" element={<About />} />
          <Route path="cart" element={<Cart />} />
          <Route path="checkout" element={<Checkout />} />
          <Route path="order/:id" element={<OrderPlaced />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Suspense>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <BrowserRouter basename={basename}>
        {isConfigured ? <App /> : <Notice title="Connect the database"><p>Copy .env.example to .env.local, add your Supabase address and publishable key, then restart. The steps are in docs/SETUP.md.</p></Notice>}
        <Toaster />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)
