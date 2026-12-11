import { useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  View,
  TouchableOpacity,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Modal,
  Pressable,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import DonorDashboard from './screens/DonorDashboard';
import RequesterDashboard from './screens/RequesterDashboard';

const API_URL =
  Platform.OS === 'web'
    ? 'http://localhost:5000/api/v1'
    : 'http://192.168.68.111:5000/api/v1';

const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const ACCOUNT_ROLES = [
  { value: 'donor', label: 'Blood Donor' },
  { value: 'requester', label: 'Blood Requester' },
];

export default function App() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showRegistration, setShowRegistration] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  const [fullName, setFullName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [bloodType, setBloodType] = useState('');
  const [role, setRole] = useState('donor');
  const [showBloodTypePicker, setShowBloodTypePicker] = useState(false);
  const [showRolePicker, setShowRolePicker] = useState(false);
  const [registrationError, setRegistrationError] = useState('');
  const [currentUser, setCurrentUser] = useState(null);
  const [authToken, setAuthToken] = useState('');

  const handleLogout = () => {
    setCurrentUser(null);
    setAuthToken('');
    setEmail('');
    setPassword('');
    setLoginError('');
    setShowPassword(false);
  };

  const handleLogin = async () => {
    if (!email.trim() || !password) {
      setLoginError('Please enter your email and password.');
      return;
    }

    setLoginError('');
    setAuthLoading(true);

    try {
      const response = await fetch(`${API_URL}/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          password,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        setLoginError(data.message || 'Invalid email or password.');
        return;
      }

      setCurrentUser(data.user);
      setAuthToken(data.token || '');
      setLoginError('');
    } catch (error) {
      setLoginError(
        'Cannot connect to server. Make sure node server.js is running on port 5000.'
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleRegistration = async () => {
    if (
      !fullName.trim() ||
      !email.trim() ||
      !phoneNumber.trim() ||
      !bloodType ||
      !password
    ) {
      setRegistrationError('Please complete all registration fields.');
      return;
    }

    if (password.length < 8) {
      setRegistrationError('Password must be at least 8 characters.');
      return;
    }

    setRegistrationError('');
    setAuthLoading(true);

    try {
      const response = await fetch(`${API_URL}/auth/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim().toLowerCase(),
          phoneNumber: phoneNumber.trim(),
          password,
          bloodType,
          role,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setRegistrationError(data.message || 'Registration failed.');
        return;
      }

      setFullName('');
      setPhoneNumber('');
      setBloodType('');
      setPassword('');
      setRole('donor');
      setShowPassword(false);
      setRegistrationError('');
      setLoginError('');
      setShowRegistration(false);

      Alert.alert(
        'Account Created Successfully!',
        'Your DonorMe account has been created. You can now log in.'
      );
    } catch (error) {
      setRegistrationError(
        'Cannot connect to server. Make sure node server.js is running on port 5000.'
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const normalizedRole = (currentUser?.role || '').toLowerCase();

  if (currentUser) {
    if (normalizedRole === 'donor') {
      return (
        <DonorDashboard
          currentUser={currentUser}
          authToken={authToken}
          apiUrl={API_URL}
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
          onLogout={handleLogout}
        />
      );
    }

    return (
      <View style={styles.adminPlaceholder}>
        <StatusBar style="dark" />
        <Text style={styles.heading}>Administrator Dashboard</Text>
        <Text style={styles.subtitle}>Administrator view coming soon.</Text>
        <TouchableOpacity style={styles.loginButton} onPress={handleLogout}>
          <Text style={styles.loginButtonText}>Logout</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <StatusBar style="dark" />

      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="always"
        keyboardDismissMode="on-drag"
      >
        <View style={styles.logoContainer}>
          <View style={styles.logoRow}>
            <Text style={styles.logoIcon}>🩸</Text>
            <Text style={styles.logo}>DonorMe</Text>
          </View>
          <Text style={styles.tagline}>
            Connecting lives through blood donation
          </Text>
        </View>

        {showRegistration ? (
          <View style={styles.form}>
            <Text style={styles.heading}>Create Account</Text>
            <Text style={styles.subtitle}>
              Join DonorMe and help save lives
            </Text>

            <Text style={styles.label}>Full Name</Text>
            <TextInput
              style={styles.input}
              placeholder="Enter your full name"
              placeholderTextColor="#999"
              value={fullName}
              onChangeText={setFullName}
            />

            <Text style={styles.label}>Email Address</Text>
            <TextInput
              style={styles.input}
              placeholder="Enter your email"
              placeholderTextColor="#999"
              keyboardType="email-address"
              autoCapitalize="none"
              value={email}
              onChangeText={setEmail}
            />

            <Text style={styles.label}>Phone Number</Text>
            <TextInput
              style={styles.input}
              placeholder="Enter your phone number"
              placeholderTextColor="#999"
              keyboardType="phone-pad"
              value={phoneNumber}
              onChangeText={setPhoneNumber}
            />

            <View style={styles.selectionRow}>
              <View style={styles.selectionColumn}>
                <Text style={styles.label}>Blood Type</Text>

                <Pressable
                  style={styles.dropdownButton}
                  onPress={() => setShowBloodTypePicker(true)}
                >
                  <Text style={styles.dropdownValue}>
                    {bloodType || 'Select type'}
                  </Text>
                  <Text style={styles.dropdownArrowText}>▾</Text>
                </Pressable>

                <Modal
                  visible={showBloodTypePicker}
                  transparent
                  animationType="fade"
                  onRequestClose={() => setShowBloodTypePicker(false)}
                >
                  <Pressable
                    style={styles.modalOverlay}
                    onPress={() => setShowBloodTypePicker(false)}
                  >
                    <View style={styles.modalBackdrop} />
                    <Pressable
                      style={styles.dropdownMenu}
                      onPress={(event) => event.stopPropagation()}
                    >
                      <Text style={styles.dropdownTitle}>
                        Select Blood Type
                      </Text>

                      <ScrollView
                        style={styles.dropdownOptionsList}
                        showsVerticalScrollIndicator={true}
                      >
                        {BLOOD_TYPES.map((type) => (
                          <Pressable
                            key={type}
                            style={[
                              styles.dropdownOption,
                              bloodType === type &&
                                styles.selectedDropdownOption,
                            ]}
                            onPress={() => {
                              setBloodType(type);
                              setShowBloodTypePicker(false);
                            }}
                          >
                            <Text
                              style={[
                                styles.dropdownOptionText,
                                bloodType === type &&
                                  styles.selectedDropdownOptionText,
                              ]}
                            >
                              {type}
                            </Text>
                          </Pressable>
                        ))}
                      </ScrollView>
                    </Pressable>
                  </Pressable>
                </Modal>
              </View>

              <View style={styles.selectionColumn}>
                <Text style={styles.label}>Account Type</Text>

                <Pressable
                  style={styles.dropdownButton}
                  onPress={() => setShowRolePicker(true)}
                >
                  <Text style={styles.dropdownValue}>
                    {role === 'donor' ? 'Blood Donor' : 'Blood Requester'}
                  </Text>
                  <Text style={styles.dropdownArrowText}>▾</Text>
                </Pressable>

                <Modal
                  visible={showRolePicker}
                  transparent
                  animationType="fade"
                  onRequestClose={() => setShowRolePicker(false)}
                >
                  <Pressable
                    style={styles.modalOverlay}
                    onPress={() => setShowRolePicker(false)}
                  >
                    <View style={styles.modalBackdrop} />
                    <Pressable
                      style={styles.dropdownMenu}
                      onPress={(event) => event.stopPropagation()}
                    >
                      <Text style={styles.dropdownTitle}>
                        Select Account Type
                      </Text>

                      {ACCOUNT_ROLES.map((item) => (
                        <Pressable
                          key={item.value}
                          style={[
                            styles.dropdownOption,
                            role === item.value &&
                              styles.selectedDropdownOption,
                          ]}
                          onPress={() => {
                            setRole(item.value);
                            setShowRolePicker(false);
                          }}
                        >
                          <Text
                            style={[
                              styles.dropdownOptionText,
                              role === item.value &&
                                styles.selectedDropdownOptionText,
                            ]}
                          >
                            {item.label}
                          </Text>
                        </Pressable>
                      ))}
                    </Pressable>
                  </Pressable>
                </Modal>
              </View>
            </View>

            <Text style={styles.label}>Password</Text>
            <View style={styles.passwordContainer}>
              <TextInput
                style={styles.passwordInput}
                placeholder="Create your password"
                placeholderTextColor="#999"
                secureTextEntry={!showPassword}
                value={password}
                onChangeText={setPassword}
              />
              <TouchableOpacity
                onPress={() => setShowPassword(!showPassword)}
              >
                <Text style={styles.showPassword}>
                  {showPassword ? 'Hide' : 'Show'}
                </Text>
              </TouchableOpacity>
            </View>

            {registrationError !== '' && (
              <Text style={styles.errorText}>{registrationError}</Text>
            )}

            <TouchableOpacity
              style={[styles.loginButton, authLoading && { opacity: 0.7 }]}
              disabled={authLoading}
              onPress={handleRegistration}
            >
              <Text style={styles.loginButtonText}>
                {authLoading ? 'Creating Account...' : 'Create Account'}
              </Text>
            </TouchableOpacity>

            <View style={styles.registerContainer}>
              <Text style={styles.registerText}>
                Already have an account?{' '}
              </Text>
              <TouchableOpacity
                onPress={() => {
                  setShowRegistration(false);
                  setRegistrationError('');
                  setLoginError('');
                }}
              >
                <Text style={styles.registerLink}>Login</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <View style={styles.form}>
            <Text style={styles.heading}>Welcome Back!</Text>
            <Text style={styles.subtitle}>Log in to your account</Text>

            <Text style={styles.label}>Email Address</Text>
            <TextInput
              style={styles.input}
              placeholder="Enter your email"
              placeholderTextColor="#999"
              keyboardType="email-address"
              autoCapitalize="none"
              value={email}
              onChangeText={setEmail}
            />

            <Text style={styles.label}>Password</Text>
            <View style={styles.passwordContainer}>
              <TextInput
                style={styles.passwordInput}
                placeholder="Enter your password"
                placeholderTextColor="#999"
                secureTextEntry={!showPassword}
                value={password}
                onChangeText={setPassword}
              />
              <TouchableOpacity
                onPress={() => setShowPassword(!showPassword)}
              >
                <Text style={styles.showPassword}>
                  {showPassword ? 'Hide' : 'Show'}
                </Text>
              </TouchableOpacity>
            </View>

            {loginError !== '' && (
              <Text style={styles.errorText}>{loginError}</Text>
            )}

            <TouchableOpacity
              style={[styles.loginButton, authLoading && { opacity: 0.7 }]}
              disabled={authLoading}
              onPress={handleLogin}
            >
              <Text style={styles.loginButtonText}>
                {authLoading ? 'Logging in...' : 'Login'}
              </Text>
            </TouchableOpacity>

            <View style={styles.registerContainer}>
              <Text style={styles.registerText}>
                Don't have an account?{' '}
              </Text>
              <TouchableOpacity
                onPress={() => {
                  setShowRegistration(true);
                  setLoginError('');
                  setRegistrationError('');
                }}
              >
                <Text style={styles.registerLink}>Register</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 28,
    paddingVertical: 40,
  },
  logoContainer: {
    alignItems: 'center',
    marginBottom: 40,
  },
  logoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  logoIcon: {
    fontSize: 30,
  },
  logo: {
    fontSize: 36,
    fontWeight: 'bold',
    color: '#C62828',
  },
  tagline: {
    fontSize: 13,
    color: '#777777',
    marginTop: 8,
    textAlign: 'center',
  },
  adminPlaceholder: {
    flex: 1,
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 28,
    width: '100%',
    gap: 16,
  },
  form: {
    width: '100%',
  },
  heading: {
    fontSize: 27,
    fontWeight: 'bold',
    color: '#222222',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 15,
    color: '#777777',
    marginTop: 8,
    marginBottom: 30,
    textAlign: 'center',
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333333',
    marginBottom: 9,
  },
  input: {
    height: 52,
    borderWidth: 1,
    borderColor: '#DDDDDD',
    borderRadius: 10,
    paddingHorizontal: 15,
    fontSize: 15,
    marginBottom: 22,
    color: '#222222',
  },
  passwordContainer: {
    height: 52,
    borderWidth: 1,
    borderColor: '#DDDDDD',
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 15,
    marginBottom: 18,
  },
  passwordInput: {
    flex: 1,
    fontSize: 15,
    color: '#222222',
  },
  showPassword: {
    color: '#C62828',
    fontWeight: '600',
  },
  errorText: {
    color: '#C62828',
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 15,
  },
  loginButton: {
    height: 52,
    backgroundColor: '#C62828',
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loginButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: 'bold',
  },
  registerContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 25,
  },
  registerText: {
    color: '#777777',
    fontSize: 14,
  },
  registerLink: {
    color: '#C62828',
    fontWeight: 'bold',
    fontSize: 14,
  },
  selectionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
    width: '100%',
    marginBottom: 22,
  },
  selectionColumn: {
    flex: 1,
  },
  dropdownButton: {
    height: 52,
    borderWidth: 1,
    borderColor: '#DDDDDD',
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dropdownValue: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333333',
  },
  dropdownArrowText: {
    fontSize: 14,
    color: '#666666',
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 30,
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    zIndex: 0,
  },
  dropdownMenu: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
    elevation: 8,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    zIndex: 1,
  },
  dropdownTitle: {
    fontSize: 17,
    fontWeight: 'bold',
    color: '#222222',
    marginBottom: 12,
  },
  dropdownOptionsList: {
    height: 190,
    flexGrow: 0,
    flexShrink: 1,
  },
  dropdownOption: {
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderRadius: 9,
    backgroundColor: '#FFFFFF',
    marginBottom: 5,
  },
  selectedDropdownOption: {
    backgroundColor: '#FCE4E4',
  },
  dropdownOptionText: {
    fontSize: 15,
    color: '#333333',
  },
  selectedDropdownOptionText: {
    color: '#C62828',
    fontWeight: 'bold',
  },
});