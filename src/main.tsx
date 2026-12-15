import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import './index.css';
import { PrefsProvider } from './prefs/PrefsProvider';
import { AppLayout } from './components/AppLayout';
import { Home } from './pages/Home';
import { SectionIntro } from './pages/SectionIntro';
import { ExamRoute } from './pages/ExamRoute';
import { ResultRoute } from './pages/ResultRoute';
import { History } from './pages/History';
import { NotFound } from './pages/NotFound';
import { ReviewList } from './pages/review/ReviewList';
import { ReviewSection } from './pages/review/ReviewSection';

const router = createBrowserRouter([
  {
    element: <AppLayout />,
    children: [
      { path: '/', element: <Home /> },
      { path: '/test/:testId/:section', element: <SectionIntro /> },
      { path: '/history', element: <History /> },
      { path: '/result/:attemptId', element: <ResultRoute /> },
      { path: '/review', element: <ReviewList /> },
      { path: '/review/:testId/:section', element: <ReviewSection /> },
      { path: '*', element: <NotFound /> },
    ],
  },
  // The exam screen runs outside the site frame: no menu, full screen.
  { path: '/exam/:testId/:section', element: <ExamRoute /> },
]);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PrefsProvider>
      <RouterProvider router={router} />
    </PrefsProvider>
  </StrictMode>,
);
