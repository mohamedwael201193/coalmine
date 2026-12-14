import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { NetProvider } from './ui/NetContext';
import './index.css';

const qc = new QueryClient({ defaultOptions: { queries: { staleTime: 10_000, refetchOnWindowFocus: false } } });

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={qc}>
      <NetProvider>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </NetProvider>
    </QueryClientProvider>
  </React.StrictMode>,
);
