import { useState, useEffect } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  View,
  TouchableOpacity,
  ScrollView,
  Alert,
  Modal,
  Pressable,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';

export default function DonorProfile({
  apiUrl,
  token = '',
  user = {},
  onUserUpdate,
  onLogout,
}) {
  const [profileUser, setProfileUser] = useState(user || {});

  // Edit Phone Number states
  const [phoneNumber, setPhoneNumber] = useState(user?.phoneNumber || '');
  const [savingPhone, setSavingPhone] = useState(false);
  const [phoneMessage, setPhoneMessage] = useState('');
  const [phoneError, setPhoneError] = useState('');

  // Change Password modal states
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState('');

  useEffect(() => {
    setProfileUser(user || {});
    setPhoneNumber(user?.phoneNumber || '');
  }, [user]);

  const buildHeaders = () => {
    const headers = {
      'Content-Type': 'application/json',
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    return headers;
  };

  const handleSavePhoneNumber = async () => {
    const trimmedPhone = phoneNumber.trim();
    if (!trimmedPhone) {
      setPhoneError('Please enter your phone number.');
      setPhoneMessage('');
      return;
    }

    setPhoneError('');
    setPhoneMessage('');
    setSavingPhone(true);

    const userId = profileUser?._id || profileUser?.id;

    try {
      let response = await fetch(`${apiUrl}/users/profile`, {
        method: 'PUT',
        headers: buildHeaders(),
        body: JSON.stringify({
          userId,
          email: profileUser?.email,
          phoneNumber: trimmedPhone,
        }),
      });

      // Fallback kung naka-setup ang backend mo sa /users/:id
      if (response.status === 404 && userId) {
        response = await fetch(`${apiUrl}/users/${userId}`, {
          method: 'PATCH',
          headers: buildHeaders(),
          body: JSON.stringify({
            phoneNumber: trimmedPhone,
          }),
        });
      }

      const data = await response.json();

      if (!response.ok) {
        setPhoneError(data.message || 'Failed to update phone number.');
        return;
      }

      const updatedUser = {
        ...profileUser,
        ...(data.user || {}),
        phoneNumber: data.user?.phoneNumber || trimmedPhone,
      };

      setProfileUser(updatedUser);
      setPhoneNumber(updatedUser.phoneNumber);
      setPhoneMessage('Phone number updated successfully!');

      if (onUserUpdate) {
        onUserUpdate(updatedUser);
      }
    } catch (error) {
      setPhoneError(
        'Cannot connect to server. Make sure node server.js is running.'
      );
    } finally {
      setSavingPhone(false);
    }
  };

  const openPasswordModal = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setShowPasswords(false);
    setPasswordError('');
    setPasswordSuccess('');
    setShowPasswordModal(true);
  };

  const handleUpdatePassword = async () => {
    if (!currentPassword || !newPassword || !confirmPassword) {
      setPasswordError('Please fill out all password fields.');
      return;
    }

    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError('New passwords do not match.');
      return;
    }

    setPasswordError('');
    setPasswordSuccess('');
    setSavingPassword(true);

    const userId = profileUser?._id || profileUser?.id;

    try {
      const response = await fetch(`${apiUrl}/auth/change-password`, {
        method: 'POST',
        headers: buildHeaders(),
        body: JSON.stringify({
          userId,
          email: profileUser?.email,
          currentPassword,
          newPassword,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        setPasswordError(data.message || 'Could not update password.');
        return;
      }

      setPasswordSuccess('Password updated successfully!');
      setTimeout(() => {
        setShowPasswordModal(false);
        setPasswordSuccess('');
      }, 1100);
    } catch (error) {
      setPasswordError(
        'Cannot connect to server. Make sure node server.js is running.'
      );
    } finally {
      setSavingPassword(false);
    }
  };

  const handleLogoutPress = () => {
    Alert.alert(
      'Log Out',
      'Are you sure you want to log out of your DonorMe account?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Log Out',
          style: 'destructive',
          onPress: () => {
            if (onLogout) {
              onLogout();
            }
          },
        },
      ]
    );
  };

  const initial = (profileUser?.fullName || 'D').charAt(0).toUpperCase();

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        {/* Header / Donor Summary Card */}
        <View style={styles.heroCard}>
          <View style={styles.avatarCircle}>
            <Text style={styles.avatarText}>{initial}</Text>
          </View>
          <View style={styles.heroInfo}>
            <Text style={styles.nameText}>
              {profileUser?.fullName || 'Donor Account'}
            </Text>
            <Text style={styles.emailText}>{profileUser?.email || 'No email'}</Text>
            <View style={styles.badgeRow}>
              <View style={styles.bloodBadge}>
                <Text style={styles.bloodBadgeText}>
                  Blood Type: {profileUser?.bloodType || '—'}
                </Text>
              </View>
              <View style={styles.roleBadge}>
                <Text style={styles.roleBadgeText}>
                  {(profileUser?.role || 'donor').toUpperCase()}
                </Text>
              </View>
            </View>
          </View>
        </View>

        {/* Edit Phone Number Section */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Contact Information</Text>
          <Text style={styles.sectionSubtitle}>
            Keep your mobile number updated so requesters or clinics can reach you.
          </Text>

          <Text style={styles.label}>Phone Number</Text>
          <TextInput
            style={styles.input}
            placeholder="09XXXXXXXXX"
            placeholderTextColor="#999999"
            keyboardType="phone-pad"
            value={phoneNumber}
            onChangeText={(text) => {
              setPhoneNumber(text);
              if (phoneError) setPhoneError('');
              if (phoneMessage) setPhoneMessage('');
            }}
          />

          {phoneError !== '' && <Text style={styles.errorText}>{phoneError}</Text>}
          {phoneMessage !== '' && (
            <Text style={styles.successText}>{phoneMessage}</Text>
          )}

          <TouchableOpacity
            style={[styles.primaryButton, savingPhone && styles.disabledButton]}
            disabled={savingPhone}
            onPress={handleSavePhoneNumber}
          >
            <Text style={styles.primaryButtonText}>
              {savingPhone ? 'Saving Number...' : 'Save Phone Number'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Account Security & Logout Section */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Account & Security</Text>
          <Text style={styles.sectionSubtitle}>
            Change your password or sign out of this session.
          </Text>

          <TouchableOpacity
            style={styles.secondaryButton}
            onPress={openPasswordModal}
          >
            <Text style={styles.secondaryButtonText}>Change Password</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.logoutButton}
            onPress={handleLogoutPress}
          >
            <Text style={styles.logoutButtonText}>Log Out</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Change Password Modal */}
      <Modal
        visible={showPasswordModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowPasswordModal(false)}
      >
        <Pressable
          style={styles.modalOverlay}
          onPress={() => setShowPasswordModal(false)}
        >
          <View style={styles.modalBackdrop} />
          <Pressable
            style={styles.modalCard}
            onPress={(event) => event.stopPropagation()}
          >
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Change Password</Text>
              <TouchableOpacity onPress={() => setShowPasswordModal(false)}>
                <Text style={styles.closeText}>✕</Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.label}>Current Password</Text>
            <View style={styles.passwordBox}>
              <TextInput
                style={styles.passwordInput}
                placeholder="Enter current password"
                placeholderTextColor="#999999"
                secureTextEntry={!showPasswords}
                value={currentPassword}
                onChangeText={setCurrentPassword}
              />
              <TouchableOpacity onPress={() => setShowPasswords(!showPasswords)}>
                <Text style={styles.toggleText}>
                  {showPasswords ? 'Hide' : 'Show'}
                </Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.label}>New Password</Text>
            <View style={styles.passwordBox}>
              <TextInput
                style={styles.passwordInput}
                placeholder="Minimum 8 characters"
                placeholderTextColor="#999999"
                secureTextEntry={!showPasswords}
                value={newPassword}
                onChangeText={setNewPassword}
              />
            </View>

            <Text style={styles.label}>Confirm New Password</Text>
            <View style={styles.passwordBox}>
              <TextInput
                style={styles.passwordInput}
                placeholder="Re-enter new password"
                placeholderTextColor="#999999"
                secureTextEntry={!showPasswords}
                value={confirmPassword}
                onChangeText={setConfirmPassword}
              />
            </View>

            {passwordError !== '' && (
              <Text style={styles.errorText}>{passwordError}</Text>
            )}
            {passwordSuccess !== '' && (
              <Text style={styles.successText}>{passwordSuccess}</Text>
            )}

            <TouchableOpacity
              style={[
                styles.primaryButton,
                savingPassword && styles.disabledButton,
              ]}
              disabled={savingPassword}
              onPress={handleUpdatePassword}
            >
              <Text style={styles.primaryButtonText}>
                {savingPassword ? 'Updating...' : 'Update Password'}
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
    backgroundColor: '#F7F7F8',
  },
  content: {
    padding: 16,
    paddingBottom: 32,
    gap: 14,
  },
  heroCard: {
    backgroundColor: '#C62828',
    borderRadius: 14,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  avatarCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: 'bold',
  },
  heroInfo: {
    flex: 1,
  },
  nameText: {
    color: '#FFFFFF',
    fontSize: 19,
    fontWeight: 'bold',
  },
  emailText: {
    color: '#FFEBEE',
    fontSize: 13,
    marginTop: 2,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },
  bloodBadge: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  bloodBadgeText: {
    color: '#C62828',
    fontSize: 12,
    fontWeight: '700',
  },
  roleBadge: {
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  roleBadgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#ECECEC',
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#222222',
  },
  sectionSubtitle: {
    fontSize: 13,
    color: '#666666',
    marginTop: 4,
    marginBottom: 14,
    lineHeight: 18,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: '#333333',
    marginBottom: 7,
  },
  input: {
    height: 48,
    borderWidth: 1,
    borderColor: '#DDDDDD',
    borderRadius: 10,
    paddingHorizontal: 14,
    fontSize: 15,
    color: '#222222',
    marginBottom: 12,
    backgroundColor: '#FFFFFF',
  },
  passwordBox: {
    height: 48,
    borderWidth: 1,
    borderColor: '#DDDDDD',
    borderRadius: 10,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    backgroundColor: '#FFFFFF',
  },
  passwordInput: {
    flex: 1,
    fontSize: 15,
    color: '#222222',
  },
  toggleText: {
    color: '#C62828',
    fontWeight: '600',
    fontSize: 13,
  },
  primaryButton: {
    height: 48,
    backgroundColor: '#C62828',
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 4,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryButton: {
    height: 48,
    borderWidth: 1,
    borderColor: '#C62828',
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#FFF5F5',
    marginBottom: 10,
  },
  secondaryButtonText: {
    color: '#C62828',
    fontSize: 15,
    fontWeight: '700',
  },
  logoutButton: {
    height: 48,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#222222',
  },
  logoutButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  disabledButton: {
    opacity: 0.7,
  },
  errorText: {
    color: '#C62828',
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 10,
  },
  successText: {
    color: '#2E7D32',
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 10,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 22,
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  modalCard: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
    elevation: 8,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#222222',
  },
  closeText: {
    fontSize: 18,
    color: '#666666',
    fontWeight: 'bold',
  },
});