import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react';
import { AccessibilityInfo } from 'react-native';
import * as Network from 'expo-network';

interface NetworkStatusValue {
  isOnline: boolean | null;
}

const NetworkStatusContext = createContext<NetworkStatusValue | null>(null);

function isInternetAvailable(state: {
  isConnected?: boolean;
  isInternetReachable?: boolean;
}): boolean | null {
  if (typeof state.isConnected !== 'boolean') return null;
  return state.isConnected && state.isInternetReachable !== false;
}

export function NetworkStatusProvider({ children }: PropsWithChildren) {
  const [isOnline, setIsOnline] = useState<boolean | null>(null);
  const previousStatus = useRef<boolean | null>(null);

  useEffect(() => {
    let mounted = true;
    let receivedUpdate = false;
    const subscription = Network.addNetworkStateListener((state) => {
      receivedUpdate = true;
      if (mounted) setIsOnline(isInternetAvailable(state));
    });

    void Network.getNetworkStateAsync()
      .then((state) => {
        if (mounted && !receivedUpdate) setIsOnline(isInternetAvailable(state));
      })
      .catch(() => {
        if (mounted && !receivedUpdate) setIsOnline(false);
      });

    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (isOnline === null) return;
    if (previousStatus.current !== null && previousStatus.current !== isOnline) {
      AccessibilityInfo.announceForAccessibility(
        isOnline ? 'Conexión a internet recuperada.' : 'Sin conexión a internet.',
      );
    }
    previousStatus.current = isOnline;
  }, [isOnline]);

  return (
    <NetworkStatusContext.Provider value={{ isOnline }}>
      {children}
    </NetworkStatusContext.Provider>
  );
}

export function useNetworkStatus(): NetworkStatusValue {
  const value = useContext(NetworkStatusContext);
  if (!value) throw new Error('useNetworkStatus debe usarse dentro de NetworkStatusProvider.');
  return value;
}
