import { useState, useEffect } from 'react';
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

const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

export default function AuthScreen({
  apiUrl,
  initialMode = 'login',
  adminUnlocked = false,
  onBackToLanding,
  onAuthSuccess,
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showRegistration, setShowRegistration] = useState(
    initialMode === 'register'
  );
  const [loginError, setLoginError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  // Forgot Password states
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [resetError, setResetError] = useState('');
  const [resetSuccess, setResetSuccess] = useState('');
  const [resetLoading, setResetLoading] = useState(false);

  // Registration states
  const [fullName, setFullName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [bloodType, setBloodType] = useState('');
  const [role, setRole] = useState('donor');
  const [showBloodTypePicker, setShowBloodTypePicker] = useState(false);
  const [showRolePicker, setShowRolePicker] = useState(false);
  const [registrationError, setRegistrationError] = useState('');

  const isAdminRole = role === 'admin';

  const accountRoles = adminUnlocked
    ? [
        { value: 'donor', label: 'Blood Donor' },
        { value: 'requester', label: 'Blood Requester' },
        { value: 'admin', label: 'Administrator' },
      ]
    : [
        { value: 'donor', label: 'Blood Donor' },
        { value: 'requester', label: 'Blood Requester' },
      ];

  const selectedRoleLabel =
    accountRoles.find((item) => item.value === role)?.label || 'Blood Donor';

  useEffect(() => {
    setShowRegistration(initialMode === 'register');
    setLoginError('');
    setRegistrationError('');
  }, [initialMode]);

  useEffect(() => {
    if (!adminUnlocked && role === 'admin') {
      setRole('donor');
    }
  }, [adminUnlocked, role]);

  useEffect(() => {
    if (isAdminRole) {
      setFullName('');
      setPhoneNumber('');
      setBloodType('');
      setShowBloodTypePicker(false);
    }
    setRegistrationError('');
  }, [isAdminRole]);

  const openForgotPasswordModal = () => {
    setResetEmail(email.trim());
    setNewPassword('');
    setConfirmNewPassword('');
    setShowNewPassword(false);
    setResetError('');
    setResetSuccess('');
    setShowForgotModal(true);
  };

  const handleForgotPassword = async () => {
    if (!resetEmail.trim() || !newPassword || !confirmNewPassword) {
      setResetError('Please complete all fields.');
      return;
    }

    if (newPassword.length < 8) {
      setResetError('New password must be at least 8 characters.');
      return;
    }

    if (newPassword !== confirmNewPassword) {
      setResetError('New passwords do not match.');
      return;
    }

    setResetError('');
    setResetSuccess('');
    setResetLoading(true);

    try {
      const response = await fetch(`${apiUrl}/auth/forgot-password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: resetEmail.trim().toLowerCase(),
          newPassword,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        setResetError(data.message || 'Could not reset password.');
        return;
      }

      setEmail(resetEmail.trim().toLowerCase());
      setPassword('');
      setLoginError('');
      setResetSuccess('Password updated! You can now log in.');

      setTimeout(() => {
        setShowForgotModal(false);
        setResetSuccess('');
      }, 1200);
    } catch (error) {
      setResetError(
        'No internet connection. Please connect to Wi-Fi or mobile data and try again.'
      );
    } finally {
      setResetLoading(false);
    }
  };

  const handleLogin = async () => {
    if (!email.trim() || !password) {
      setLoginError('Please enter your email and password.');
      return;
    }

    setLoginError('');
    setAuthLoading(true);

    try {
      const response = await fetch(`${apiUrl}/auth/login`, {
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

      setLoginError('');
      onAuthSuccess(data.user, data.token || '');
    } catch (error) {
      setLoginError(
        'No internet connection. Please connect to Wi-Fi or mobile data and try again.'
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleRegistration = async () => {
    if (isAdminRole) {
      if (!email.trim() || !password) {
        setRegistrationError('Please enter your email and password.');
        return;
      }
    } else if (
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
      const payload = isAdminRole
        ? {
            email: email.trim().toLowerCase(),
            password,
            role: 'admin',
          }
        : {
            fullName: fullName.trim(),
            email: email.trim().toLowerCase(),
            phoneNumber: phoneNumber.trim(),
            password,
            bloodType,
            role,
          };

      const response = await fetch(`${apiUrl}/auth/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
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
        'No internet connection. Please connect to Wi-Fi or mobile data and try again.'
      );
    } finally {
      setAuthLoading(false);
    }
  };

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
        {onBackToLanding && (
          <TouchableOpacity style={styles.backBtn} onPress={onBackToLanding}>
            <Text style={styles.backBtnText}>← Back to Landing</Text>
          </TouchableOpacity>
        )}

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
            <Text style={styles.subtitle}>Join DonorMe and help save lives</Text>

            {!isAdminRole && (
              <>
                <Text style={styles.label}>Full Name</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Enter your full name"
                  placeholderTextColor="#999"
                  value={fullName}
                  onChangeText={setFullName}
                />
              </>
            )}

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

            {!isAdminRole && (
              <>
                <Text style={styles.label}>Phone Number</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Enter your phone number"
                  placeholderTextColor="#999"
                  keyboardType="phone-pad"
                  value={phoneNumber}
                  onChangeText={setPhoneNumber}
                />
              </>
            )}

            <View style={styles.selectionRow}>
              {!isAdminRole && (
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
              )}

              <View style={styles.selectionColumn}>
                <Text style={styles.label}>Account Type</Text>

                <Pressable
                  style={styles.dropdownButton}
                  onPress={() => setShowRolePicker(true)}
                >
                  <Text style={styles.dropdownValue}>{selectedRoleLabel}</Text>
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

                      {accountRoles.map((item) => (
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
                Don&apos;t have an account?{' '}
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

            <TouchableOpacity
              style={styles.forgotPasswordButton}
              onPress={openForgotPasswordModal}
            >
              <Text style={styles.forgotPasswordText}>Forgot Password?</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>

      {/* Forgot Password Modal */}
      <Modal
        visible={showForgotModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowForgotModal(false)}
      >
        <Pressable
          style={styles.modalOverlay}
          onPress={() => setShowForgotModal(false)}
        >
          <View style={styles.modalBackdrop} />
          <Pressable
            style={styles.forgotModalCard}
            onPress={(event) => event.stopPropagation()}
          >
            <View style={styles.forgotModalHeader}>
              <Text style={styles.forgotModalTitle}>Reset Password</Text>
              <TouchableOpacity onPress={() => setShowForgotModal(false)}>
                <Text style={styles.closeModalText}>✕</Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.forgotModalSubtitle}>
              Enter your registered email address and set your new password.
            </Text>

            <Text style={styles.label}>Email Address</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="Enter registered email"
              placeholderTextColor="#999"
              keyboardType="email-address"
              autoCapitalize="none"
              value={resetEmail}
              onChangeText={setResetEmail}
            />

            <Text style={styles.label}>New Password</Text>
            <View style={styles.modalPasswordContainer}>
              <TextInput
                style={styles.passwordInput}
                placeholder="Minimum 8 characters"
                placeholderTextColor="#999"
                secureTextEntry={!showNewPassword}
                value={newPassword}
                onChangeText={setNewPassword}
              />
              <TouchableOpacity
                onPress={() => setShowNewPassword(!showNewPassword)}
              >
                <Text style={styles.showPassword}>
                  {showNewPassword ? 'Hide' : 'Show'}
                </Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.label}>Confirm New Password</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="Re-enter new password"
              placeholderTextColor="#999"
              secureTextEntry={!showNewPassword}
              value={confirmNewPassword}
              onChangeText={setConfirmNewPassword}
            />

            {resetError !== '' && (
              <Text style={styles.errorText}>{resetError}</Text>
            )}

            {resetSuccess !== '' && (
              <Text style={styles.successText}>{resetSuccess}</Text>
            )}

            <TouchableOpacity
              style={[styles.loginButton, resetLoading && { opacity: 0.7 }]}
              disabled={resetLoading}
              onPress={handleForgotPassword}
            >
              <Text style={styles.loginButtonText}>
                {resetLoading ? 'Updating Password...' : 'Update Password'}
              </Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>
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
    paddingVertical: 32,
  },
  backBtn: {
    alignSelf: 'flex-start',
    marginBottom: 14,
  },
  backBtnText: {
    color: '#C62828',
    fontSize: 13,
    fontWeight: '600',
  },
  logoContainer: {
    alignItems: 'center',
    marginBottom: 32,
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
    marginBottom: 26,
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
    marginBottom: 20,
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
  forgotPasswordButton: {
    alignSelf: 'center',
    marginTop: 12,
  },
  forgotPasswordText: {
    color: '#C62828',
    fontSize: 13,
    fontWeight: '600',
  },
  errorText: {
    color: '#C62828',
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 15,
  },
  successText: {
    color: '#2E7D32',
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
    marginTop: 24,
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
    marginBottom: 20,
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
    paddingHorizontal: 24,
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
  forgotModalCard: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    elevation: 8,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    zIndex: 1,
  },
  forgotModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  forgotModalTitle: {
    fontSize: 19,
    fontWeight: 'bold',
    color: '#222222',
  },
  closeModalText: {
    fontSize: 18,
    color: '#666666',
    fontWeight: 'bold',
  },
  forgotModalSubtitle: {
    fontSize: 13,
    color: '#777777',
    marginBottom: 16,
    lineHeight: 18,
  },
  modalInput: {
    height: 48,
    borderWidth: 1,
    borderColor: '#DDDDDD',
    borderRadius: 10,
    paddingHorizontal: 14,
    fontSize: 14,
    marginBottom: 14,
    color: '#222222',
  },
  modalPasswordContainer: {
    height: 48,
    borderWidth: 1,
    borderColor: '#DDDDDD',
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    marginBottom: 14,
  },
});