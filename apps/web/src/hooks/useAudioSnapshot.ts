import { useEffect, useState } from 'react';
import { audioEngine, type AudioEngineSnapshot } from '../services/audioEngine';

export function useAudioSnapshot(): AudioEngineSnapshot {
  const [snap, setSnap] = useState<AudioEngineSnapshot>(() => audioEngine.getSnapshot());

  useEffect(() => {
    return audioEngine.subscribe(setSnap);
  }, []);

  return snap;
}
