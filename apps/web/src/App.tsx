import React, { useEffect } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Skeleton } from '@routine/ui';
import { AppShell } from './components/AppShell';
import { HomePage } from './pages/HomePage';
import { StudyPage } from './pages/StudyPage';
import { FlashcardPage } from './pages/FlashcardPage';
import { WeekendReviewPage } from './pages/WeekendReviewPage';
import { VaultPage } from './pages/VaultPage';
import { RecordsPage } from './pages/RecordsPage';
import { SettingsPage } from './pages/SettingsPage';
import { QaWorkbenchPage } from './pages/QaWorkbenchPage';
import { useRoutineStore } from './store/useRoutineStore';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 60 * 12, // 12h cache to protect Spark read quota
      retry: 1,
    },
  },
});

export const App: React.FC = () => {
  const initialized = useRoutineStore((s) => s.initialized);
  const init = useRoutineStore((s) => s.init);

  useEffect(() => {
    void init();
  }, [init]);

  if (!initialized) {
    return (
      <div style={{ maxWidth: 680, margin: '48px auto', padding: 20, display: 'grid', gap: 16 }}>
        <Skeleton height={32} width="45%" />
        <Skeleton height={160} />
        <Skeleton height={100} />
      </div>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <HashRouter>
        <Routes>
          <Route element={<AppShell />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/study" element={<StudyPage initialStep="script" />} />
            <Route path="/script" element={<StudyPage initialStep="script" />} />
            <Route path="/note" element={<StudyPage initialStep="note" />} />
            <Route path="/quiz" element={<StudyPage initialStep="quiz" />} />
            <Route path="/flashcards" element={<FlashcardPage />} />
            <Route path="/weekend" element={<WeekendReviewPage />} />
            <Route path="/vault" element={<VaultPage />} />
            <Route path="/records" element={<RecordsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/qa" element={<QaWorkbenchPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </HashRouter>
    </QueryClientProvider>
  );
};

export default App;
