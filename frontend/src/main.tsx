import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import App from './App.tsx'
import './index.css'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Most of what this app reads changes only when somebody writes, and a
      // write invalidates its key explicitly, so refetching on every window
      // focus is noise. The plate query opts back in -- see usePlate -- because
      // its growth verdicts age out on the server's clock rather than on a
      // write, which is the one case this default gets wrong.
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
)
