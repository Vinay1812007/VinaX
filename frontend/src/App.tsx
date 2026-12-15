import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router-dom';
import { router } from './router';
import { queryClient } from './services/queryClient';
import { TutorialHost } from './components/TutorialHost';
// Straight from its file, not the @/motion barrel: the barrel's primitives
// pull the m elements (and ~11 KB of motion-dom) into first load.
import { MotionProvider } from './motion/MotionProvider';

// Page changes are Motion's (AnimatePresence in layouts/AppLayout.tsx, motion/RouteTransition.tsx).

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <MotionProvider>
        <RouterProvider router={router} />
        <TutorialHost />
      </MotionProvider>
    </QueryClientProvider>
  );
}
