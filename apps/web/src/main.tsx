import React from 'react';
import ReactDOM from 'react-dom/client';
import '@routine/ui';
import { App } from './App';
import { useRoutineStore } from './store/useRoutineStore';

// Spec 3.5: Precache app shell with skipWaiting + update notification toast
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  let hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) {
      useRoutineStore.getState().showToast('새 버전이 적용되었습니다.');
    }
    hadController = true;
  });
}

const rootEl = document.getElementById('root');
if (rootEl) {
  ReactDOM.createRoot(rootEl).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
}
