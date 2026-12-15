import { useState } from 'react';
import { Platform } from 'react-native';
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
}