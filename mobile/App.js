import { useState } from 'react';
import { StyleSheet, View, TouchableOpacity, Text, Platform } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import LandingScreen from './screens/LandingScreen';
import AuthScreen from './screens/AuthScreen';
import DonorDashboard from './screens/DonorDashboard';
import RequesterDashboard from './screens/RequesterDashboard';
import RequestScreen from './screens/RequestScreen';

const API_URL =
  Platform.OS === 'web'
    ? 'http://localhost:5000/api/v1'
    : 'http://192.168.68.111:5000/api/v1';

export default function App() {
  const [currentUser, setCurrentUser] = useState(null);
  const [authToken, setAuthToken] = useState('');
  const [currentScreen, setCurrentScreen] = useState('Landing'); // 'Landing' | 'Auth' | 'Home' | 'My Requests' | 'Profile' | 'RequestScreen'
  const [authMode, setAuthMode] = useState('login'); // 'login' | 'register'
  const [adminUnlocked, setAdminUnlocked] = useState(false);
  const [editingRequest, setEditingRequest] = useState(null);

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
      <View style={styles.adminPlaceholder}>
        <StatusBar style="dark" />
        <Text style={styles.adminTitle}>Administrator Dashboard</Text>
        <Text style={styles.adminSubtitle}>Administrator view coming soon.</Text>
        <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
          <Text style={styles.logoutBtnText}>Logout</Text>
        </TouchableOpacity>
      </View>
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
}

const styles = StyleSheet.create({
  adminPlaceholder: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 28,
    gap: 14,
  },
  adminTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#222222',
  },
  adminSubtitle: {
    fontSize: 14,
    color: '#666666',
  },
  logoutBtn: {
    backgroundColor: '#C62828',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 10,
    marginTop: 8,
  },
  logoutBtnText: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 15,
  },
});