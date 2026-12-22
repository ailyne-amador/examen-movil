import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react';
import { AppState } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { useAuth } from '../auth/AuthProvider';
import { useNetworkStatus } from '../network/NetworkStatusProvider';
import { syncLocalEvents, type SyncResult } from './events';

interface EventSyncContextValue {
  isSyncing: boolean;
  syncError: string | null;
  syncVersion: number;
  syncNow: () => Promise<SyncResult | null>;
}

const EventSyncContext = createContext<EventSyncContextValue | null>(null);

export function EventSyncProvider({ children }: PropsWithChildren) {
  const database = useSQLiteContext();
  const { api, session } = useAuth();
  const { isOnline } = useNetworkStatus();
  const userId = session?.user.id;
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncVersion, setSyncVersion] = useState(0);
  const flight = useRef<Promise<SyncResult | null> | null>(null);
  const rerunRequested = useRef(false);
  const retryTimer = useRef<NodeJS.Timeout | null>(null);
  const retryDelay = useRef(1000);
  const appActive = useRef(
    AppState.currentState !== 'background' && AppState.currentState !== 'inactive',
  );
  const mounted = useRef(true);

  const clearRetry = useCallback(() => {
    clearTimeout(retryTimer.current ?? undefined);
    retryTimer.current = null;
  }, []);

  const syncNowRef = useRef<EventSyncContextValue['syncNow']>(async () => null);
  const syncNow = useCallback(
    async (): Promise<SyncResult | null> => {
      if (!mounted.current) return null;
      if (flight.current) {
        rerunRequested.current = true;
        return flight.current;
      }
      if (!userId || isOnline !== true || !appActive.current) return null;
      clearRetry();
      setSyncError(null);
      setIsSyncing(true);

      const currentFlight = (async () => {
        try {
          const result = await syncLocalEvents(database, api, userId);
          if (mounted.current) {
            setSyncVersion((version) => version + 1);
            setSyncError(result.message);
          }

          if (result.retryable && appActive.current && mounted.current) {
            const delay = retryDelay.current;
            retryDelay.current = Math.min(delay * 2, 30000);
            retryTimer.current = setTimeout(() => {
              retryTimer.current = null;
              void syncNowRef.current();
            }, delay);
          } else if (!result.retryable) {
            retryDelay.current = 1000;
          }
          return result;
        } catch {
          const message = 'No se pudo acceder al almacenamiento local para sincronizar.';
          if (mounted.current) {
            setSyncError(message);
          }
          return null;
        } finally {
          flight.current = null;
          if (mounted.current) setIsSyncing(false);
          if (rerunRequested.current && mounted.current) {
            rerunRequested.current = false;
            void Promise.resolve().then(() => syncNowRef.current());
          }
        }
      })();

      flight.current = currentFlight;
      return currentFlight;
    },
    [api, clearRetry, database, isOnline, userId],
  );

  useEffect(() => {
    syncNowRef.current = syncNow;
  }, [syncNow]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearRetry();
    };
  }, [clearRetry]);

  useEffect(() => {
    if (isOnline === true) void syncNow();
    else clearRetry();
  }, [clearRetry, isOnline, syncNow]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      appActive.current = state === 'active';
      if (appActive.current) void syncNow();
      else clearRetry();
    });
    return () => subscription.remove();
  }, [clearRetry, syncNow]);

  return (
    <EventSyncContext.Provider value={{ isSyncing, syncError, syncVersion, syncNow }}>
      {children}
    </EventSyncContext.Provider>
  );
}

export function useEventSync(): EventSyncContextValue {
  const value = useContext(EventSyncContext);
  if (!value) throw new Error('useEventSync debe usarse dentro de EventSyncProvider.');
  return value;
}
