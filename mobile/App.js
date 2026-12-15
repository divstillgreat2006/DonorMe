import { useEffect, useState, useCallback } from 'react';
import {
  AppState,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import LandingScreen from './screens/LandingScreen';
import AuthScreen from './screens/AuthScreen';
import DonorDashboard from './screens/DonorDashboard';
import RequesterDashboard from './screens/RequesterDashboard';
import AdminDashboard from './screens/AdminDashboard';
import RequestScreen from './screens/RequestScreen';

const API_URL =
  Platform.OS === 'web'
    ? 'https://donorme-api.onrender.com/api/v1'
    : 'https://donorme-api.onrender.com/api/v1';

export default function App() {
  const [currentUser, setCurrentUser] = useState(null);
  const [authToken, setAuthToken] = useState('');
  const [currentScreen, setCurrentScreen] = useState('Landing'); // 'Landing' | 'Auth' | 'Home' | 'My Requests' | 'Profile' | 'RequestScreen'
  const [authMode, setAuthMode] = useState('login'); // 'login' | 'register'
  const [adminUnlocked, setAdminUnlocked] = useState(false);
  const [editingRequest, setEditingRequest] = useState(null);
  const [isOffline, setIsOffline] = useState(false);
  const [checkingConnection, setCheckingConnection] = useState(false);

  const checkInternetConnection = useCallback(async (manual = false) => {
    if (manual) setCheckingConnection(true);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);

    try {
      await fetch(`${API_URL}/users`, {
        method: 'GET',
        signal: controller.signal,
      });
      setIsOffline(false);
    } catch {
      setIsOffline(true);
    } finally {
      clearTimeout(timeoutId);
      if (manual) setCheckingConnection(false);
    }
  }, []);

  useEffect(() => {
    checkInternetConnection(false);

    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        checkInternetConnection(false);
      }
    });

    const intervalId = setInterval(() => {
      checkInternetConnection(false);
    }, 15000);

    return () => {
      subscription.remove();
      clearInterval(intervalId);
    };
  }, [checkInternetConnection]);

  const handleNavigate = (targetScreen, payload = null) => {
    if (targetScreen === 'Landing') {
      setEditingRequest(null);
      setCurrentScreen('Landing');
      return;
    }
    if (targetScreen === 'Login') {
      setAuthMode('login');
      setCurrentScreen('Auth');
      return;
    }
    if (targetScreen === 'Register') {
      setAuthMode('register');
      setCurrentScreen('Auth');
      return;
    }
    if (targetScreen === 'EditRequest') {
      setEditingRequest(payload);
      setCurrentScreen('RequestScreen');
      return;
    }
    if (targetScreen === 'RequestScreen' || targetScreen === 'CreateRequest') {
      setEditingRequest(null);
      setCurrentScreen('RequestScreen');
      return;
    }
    setEditingRequest(null);
    setCurrentScreen(targetScreen);
  };

  const handleAuthSuccess = (user, token = '') => {
    setIsOffline(false);
    setCurrentUser(user);
    setAuthToken(token);
    setEditingRequest(null);
    setCurrentScreen('Home');
  };

  const handleLogout = () => {
    setCurrentUser(null);
    setAuthToken('');
    setEditingRequest(null);
    setAuthMode('login');
    setCurrentScreen('Landing');
  };

  const renderActiveScreen = () => {
    if (currentUser) {
      if (currentScreen === 'RequestScreen') {
        return (
          <RequestScreen
            currentUser={currentUser}
            authToken={authToken}
            apiUrl={API_URL}
            activeTab={editingRequest ? 'My Requests' : 'Home'}
            editingRequest={editingRequest}
            onNavigate={handleNavigate}
            onLogout={handleLogout}
          />
        );
      }

      const normalizedRole = (currentUser?.role || '').toLowerCase();

      if (normalizedRole === 'donor') {
        return (
          <DonorDashboard
            currentUser={currentUser}
            authToken={authToken}
            apiUrl={API_URL}
            activeScreen={currentScreen}
            onNavigate={handleNavigate}
            onLogout={handleLogout}
          />
        );
      }

      if (normalizedRole === 'requester') {
        return (
          <RequesterDashboard
            currentUser={currentUser}
            authToken={authToken}
            apiUrl={API_URL}
            activeScreen={currentScreen}
            onNavigate={handleNavigate}
            onLogout={handleLogout}
          />
        );
      }

      return (
        <AdminDashboard
          currentUser={currentUser}
          authToken={authToken}
          apiUrl={API_URL}
          onLogout={handleLogout}
        />
      );
    }

    if (currentScreen === 'Landing') {
      return (
        <LandingScreen
          adminUnlocked={adminUnlocked}
          onUnlockAdmin={() => setAdminUnlocked(true)}
          onGetStarted={() => handleNavigate('Register')}
          onLogin={() => handleNavigate('Login')}
        />
      );
    }

    return (
      <AuthScreen
        apiUrl={API_URL}
        initialMode={authMode}
        adminUnlocked={adminUnlocked}
        onBackToLanding={() => handleNavigate('Landing')}
        onAuthSuccess={handleAuthSuccess}
      />
    );
  };

  return (
    <View style={styles.rootContainer}>
      {isOffline && (
        <View style={styles.offlineBanner}>
          <View style={styles.offlineTextRow}>
            <Ionicons name="cloud-offline-outline" size={18} color="#FFFFFF" />
            <Text style={styles.offlineText}>
              No internet connection. Please connect to Wi-Fi or mobile data.
            </Text>
          </View>
          <TouchableOpacity
            style={styles.retryBtn}
            onPress={() => checkInternetConnection(true)}
            disabled={checkingConnection}
          >
            <Text style={styles.retryBtnText}>
              {checkingConnection ? 'Checking...' : 'Retry'}
            </Text>
          </TouchableOpacity>
        </View>
      )}
      <View style={styles.screenContainer}>{renderActiveScreen()}</View>
    </View>
  );
}

const topInset =
  Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 6 : 48;

const styles = StyleSheet.create({
  rootContainer: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  screenContainer: {
    flex: 1,
  },
  offlineBanner: {
    backgroundColor: '#B71C1C',
    paddingTop: topInset,
    paddingBottom: 10,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  offlineTextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  offlineText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  retryBtn: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  retryBtnText: {
    color: '#B71C1C',
    fontSize: 12,
    fontWeight: '700',
  },
});