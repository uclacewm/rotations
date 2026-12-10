import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, Route, Routes } from 'react-router-dom';
import './styles/base.css';
import PreceptorPage from './pages/PreceptorPage';

const PlannerPage = lazy(() => import('./pages/PlannerPage'));
const ScholarsPage = lazy(() => import('./pages/ScholarsPage'));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Hash routes (#/planner) work on GitHub Pages without server rewrites */}
    <HashRouter>
      <Suspense fallback={null}>
        <Routes>
          <Route path="/" element={<PreceptorPage />} />
          <Route path="/planner" element={<PlannerPage />} />
          <Route path="/scholars" element={<ScholarsPage />} />
          <Route path="*" element={<PreceptorPage />} />
        </Routes>
      </Suspense>
    </HashRouter>
  </StrictMode>,
);
