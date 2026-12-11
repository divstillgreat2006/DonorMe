import { useState, useEffect } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  Alert,
  StatusBar,
  ActivityIndicator,
  Modal,
  TextInput,
  Pressable,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

const FALLBACK_API_URL = 'http://192.168.68.111:5000/api/v1';
const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const URGENCY_LEVELS = ['Normal', 'Urgent', 'Critical'];

export default function RequesterDashboard({
  currentUser,
  onLogout,
  apiUrl = FALLBACK_API_URL,
}) {
  const [activeTab, setActiveTab] = useState('Home');
  const [requests, setRequests] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);

  const [showNotificationsModal, setShowNotificationsModal] = useState(false);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [patientName, setPatientName] = useState('');
  const [bloodType, setBloodType] = useState('O+');
  const [unitsNeeded, setUnitsNeeded] = useState('1');
  const [hospitalName, setHospitalName] = useState('');
  const [location, setLocation] = useState('Zamboanga City');
  const [contactNumber, setContactNumber] = useState(
    currentUser?.phoneNumber || ''
  );
  const [urgency, setUrgency] = useState('Urgent');
  const [notes, setNotes] = useState('');

  const firstName = currentUser?.fullName?.split(' ')[0] || 'User';

  const fetchMyRequests = async () => {
    try {
      setLoading(true);
      const query = currentUser?.id ? `?requesterId=${currentUser.id}` : '';
      const response = await fetch(`${apiUrl}/requests${query}`);
      const data = await response.json();

      if (response.ok && Array.isArray(data.requests)) {
        setRequests(data.requests);
      }
    } catch (error) {
      console.error('Error fetching requester requests:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchNotifications = async () => {
    if (!currentUser?.id) return;
    try {
      const response = await fetch(
        `${apiUrl}/notifications?recipientId=${currentUser.id}`
      );
      const data = await response.json();
      if (response.ok && Array.isArray(data.notifications)) {
        setNotifications(data.notifications);
      }
    } catch (error) {
      console.error('Error fetching notifications:', error);
    }
  };

  useEffect(() => {
    fetchMyRequests();
    fetchNotifications();
  }, [currentUser?.id]);

  useEffect(() => {
    if (currentUser?.phoneNumber && !contactNumber) {
      setContactNumber(currentUser.phoneNumber);
    }
  }, [currentUser?.phoneNumber]);

  const resetCreateForm = () => {
    setPatientName('');
    setBloodType('O+');
    setUnitsNeeded('1');
    setHospitalName('');
    setLocation('Zamboanga City');
    setContactNumber(currentUser?.phoneNumber || '');
    setUrgency('Urgent');
    setNotes('');
  };

  const handleCreateRequest = async () => {
    const parsedUnits = Number(unitsNeeded);

    if (
      !patientName.trim() ||
      !bloodType ||
      !unitsNeeded.trim() ||
      Number.isNaN(parsedUnits) ||
      parsedUnits < 1 ||
      !hospitalName.trim() ||
      !location.trim() ||
      !contactNumber.trim()
    ) {
      Alert.alert(
        'Missing Information',
        'Please fill out all required fields and enter at least 1 unit.'
      );
      return;
    }

    try {
      setSubmitting(true);

      const response = await fetch(`${apiUrl}/requests`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          requester: currentUser?.id,
          patientName: patientName.trim(),
          bloodType,
          unitsNeeded: parsedUnits,
          hospitalName: hospitalName.trim(),
          location: location.trim(),
          contactNumber: contactNumber.trim(),
          urgency,
          notes: notes.trim(),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        Alert.alert(
          'Submission Failed',
          data.message || 'Could not publish blood request.'
        );
        return;
      }

      setShowCreateModal(false);
      resetCreateForm();
      await fetchMyRequests();

      Alert.alert(
        'Request Published',
        'Your blood request has been saved and is now active.'
      );
    } catch (error) {
      Alert.alert(
        'Connection Error',
        'Could not connect to the server. Please make sure the backend is running.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateStatus = async (requestId, newStatus) => {
    try {
      const response = await fetch(`${apiUrl}/requests/${requestId}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      });
      const data = await response.json();

      if (!response.ok) {
        Alert.alert('Update Failed', data.message || 'Could not update status.');
        return;
      }

      await fetchMyRequests();
      Alert.alert('Status Updated', `Request marked as ${newStatus}.`);
    } catch (error) {
      Alert.alert('Connection Error', 'Could not reach the backend server.');
    }
  };

  const handleDeleteRequest = (requestItem) => {
    Alert.alert(
      'Delete Blood Request',
      `Are you sure you want to delete the request for ${requestItem.patientName}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              const response = await fetch(
                `${apiUrl}/requests/${requestItem._id}`,
                { method: 'DELETE' }
              );
              if (response.ok) {
                await fetchMyRequests();
              } else {
                Alert.alert('Delete Failed', 'Could not delete blood request.');
              }
            } catch (error) {
              Alert.alert('Connection Error', 'Could not reach the backend server.');
            }
          },
        },
      ]
    );
  };

  const handleMarkNotificationRead = async (notifId) => {
    try {
      const response = await fetch(`${apiUrl}/notifications/${notifId}/read`, {
        method: 'PUT',
      });
      if (response.ok) {
        setNotifications((prev) =>
          prev.map((n) => (n._id === notifId ? { ...n, isRead: true } : n))
        );
      }
    } catch (error) {
      console.error('Error marking notification read:', error);
    }
  };

  const activeCount = requests.filter((r) => r.status === 'Active').length;
  const fulfilledCount = requests.filter((r) => r.status === 'Fulfilled').length;
  const closedCount = requests.filter((r) => r.status === 'Closed').length;
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const formatCount = (num) => String(num).padStart(2, '0');

  const navigation = [
    { name: 'Home', icon: 'home-outline', activeIcon: 'home' },
    { name: 'My Requests', icon: 'document-text-outline', activeIcon: 'document-text' },
    { name: 'Notifications', icon: 'notifications-outline', activeIcon: 'notifications' },
    { name: 'Profile', icon: 'person-circle-outline', activeIcon: 'person-circle' },
  ];

  const handleNavigation = (tab) => {
    setActiveTab(tab);

    if (tab === 'Home' || tab === 'My Requests') return;

    if (tab === 'Notifications') {
      fetchNotifications();
      setShowNotificationsModal(true);
      return;
    }

    if (tab === 'Profile') {
      Alert.alert(
        'My Profile',
        `${currentUser?.fullName || 'User'}\nRole: ${currentUser?.role || 'requester'}\nBlood Type: ${currentUser?.bloodType || 'N/A'}\nPhone: ${currentUser?.phoneNumber || 'N/A'}`
      );
    }
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <View style={styles.profileSection}>
            <View style={styles.avatar}>
              <Ionicons name="person" size={25} color="#C62828" />
            </View>

            <View>
              <Text style={styles.greeting}>Welcome back,</Text>
              <Text style={styles.userName}>{firstName}!</Text>
            </View>
          </View>

          <View style={styles.headerActions}>
            <TouchableOpacity
              style={styles.iconButton}
              onPress={() => handleNavigation('Notifications')}
            >
              <Ionicons name="notifications-outline" size={23} color="#333333" />
              {unreadCount > 0 && <View style={styles.notificationDot} />}
            </TouchableOpacity>

            <TouchableOpacity style={styles.logoutButton} onPress={onLogout}>
              <Ionicons name="log-out-outline" size={22} color="#C62828" />
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.banner}>
          <View style={styles.bannerTextContainer}>
            <Text style={styles.bannerTitle}>Every request matters.</Text>
            <Text style={styles.bannerSubtitle}>
              Manage your blood requests and stay updated on donor responses.
            </Text>
          </View>
          <Ionicons name="heart" size={43} color="#FFFFFF" />
        </View>

        <TouchableOpacity
          style={styles.createButton}
          activeOpacity={0.85}
          onPress={() => setShowCreateModal(true)}
        >
          <Ionicons name="add-circle-outline" size={23} color="#FFFFFF" />
          <Text style={styles.createButtonText}>Create Blood Request</Text>
          <Ionicons name="arrow-forward" size={20} color="#FFFFFF" />
        </TouchableOpacity>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Request Overview</Text>
        </View>

        <View style={styles.statsContainer}>
          <View style={styles.statCard}>
            <Text style={styles.statNumber}>{formatCount(activeCount)}</Text>
            <Text style={styles.statLabel}>Active</Text>
            <View style={styles.activeIndicator} />
          </View>

          <View style={styles.statCard}>
            <Text style={styles.statNumber}>{formatCount(fulfilledCount)}</Text>
            <Text style={styles.statLabel}>Fulfilled</Text>
            <View style={styles.fulfilledIndicator} />
          </View>

          <View style={styles.statCard}>
            <Text style={styles.statNumber}>{formatCount(closedCount)}</Text>
            <Text style={styles.statLabel}>Closed</Text>
            <View style={styles.closedIndicator} />
          </View>
        </View>

        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.sectionTitle}>My Blood Requests</Text>
            <Text style={styles.sectionSubtitle}>
              Monitor your submitted requests
            </Text>
          </View>

          <TouchableOpacity onPress={fetchMyRequests}>
            <Text style={styles.viewAll}>Refresh</Text>
          </TouchableOpacity>
        </View>

        {loading ? (
          <ActivityIndicator
            size="large"
            color="#C62828"
            style={{ marginVertical: 20 }}
          />
        ) : requests.length === 0 ? (
          <View style={styles.requestCard}>
            <Text style={styles.detailText}>
              You haven't submitted any blood requests yet.
            </Text>
          </View>
        ) : (
          requests.map((request) => (
            <View key={request._id} style={styles.requestCard}>
              <View style={styles.cardHeader}>
                <View style={styles.bloodTypeBadge}>
                  <Text style={styles.bloodTypeText}>{request.bloodType}</Text>
                </View>

                <View
                  style={[
                    styles.statusBadge,
                    request.status === 'Active' && styles.activeBadge,
                    request.status === 'Fulfilled' && styles.fulfilledBadge,
                    request.status === 'Closed' && styles.closedBadge,
                  ]}
                >
                  <Text
                    style={[
                      styles.statusText,
                      request.status === 'Active' && styles.activeStatusText,
                      request.status === 'Fulfilled' &&
                        styles.fulfilledStatusText,
                      request.status === 'Closed' && styles.closedStatusText,
                    ]}
                  >
                    {request.status}
                  </Text>
                </View>
              </View>

              <Text style={styles.patientName}>{request.patientName}</Text>

              <View style={styles.detailRow}>
                <Ionicons name="business-outline" size={15} color="#777777" />
                <Text style={styles.detailText}>{request.hospitalName}</Text>
              </View>

              <View style={styles.detailRow}>
                <Ionicons name="water-outline" size={15} color="#C62828" />
                <Text style={styles.detailText}>
                  {request.unitsNeeded}{' '}
                  {request.unitsNeeded === 1 ? 'unit' : 'units'} needed
                </Text>
              </View>

              {request.status === 'Active' && (
                <View style={styles.actionRow}>
                  <TouchableOpacity
                    style={styles.fulfilledActionBtn}
                    onPress={() => handleUpdateStatus(request._id, 'Fulfilled')}
                  >
                    <Text style={styles.fulfilledActionText}>Fulfill</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.closeActionBtn}
                    onPress={() => handleUpdateStatus(request._id, 'Closed')}
                  >
                    <Text style={styles.closeActionText}>Close</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.deleteActionBtn}
                    onPress={() => handleDeleteRequest(request)}
                  >
                    <Text style={styles.deleteActionText}>Delete</Text>
                  </TouchableOpacity>
                </View>
              )}

              <View style={styles.cardFooter}>
                <View style={styles.urgencyContainer}>
                  <Ionicons
                    name="time-outline"
                    size={14}
                    color={
                      request.urgency === 'Urgent' ||
                      request.urgency === 'Critical'
                        ? '#C62828'
                        : '#777777'
                    }
                  />
                  <Text
                    style={[
                      styles.urgencyText,
                      (request.urgency === 'Urgent' ||
                        request.urgency === 'Critical') &&
                        styles.urgentText,
                    ]}
                  >
                    {request.urgency}
                  </Text>
                </View>

                <TouchableOpacity
                  style={styles.detailsButton}
                  activeOpacity={0.8}
                  onPress={() =>
                    Alert.alert(
                      'Request Details',
                      `${request.patientName}\nBlood Type: ${request.bloodType}\nUnits: ${request.unitsNeeded}\nHospital: ${request.hospitalName}\nLocation: ${request.location}\nStatus: ${request.status}`
                    )
                  }
                >
                  <Text style={styles.detailsButtonText}>View Details</Text>
                  <Ionicons name="arrow-forward" size={15} color="#FFFFFF" />
                </TouchableOpacity>
              </View>
            </View>
          ))
        )}
      </ScrollView>

      <Modal
        visible={showNotificationsModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowNotificationsModal(false)}
      >
        <View style={styles.modalWrapper}>
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => setShowNotificationsModal(false)}
          />
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Notifications</Text>
              <TouchableOpacity
                onPress={() => setShowNotificationsModal(false)}
              >
                <Ionicons name="close" size={24} color="#333333" />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              {notifications.length === 0 ? (
                <Text style={styles.detailText}>No notifications yet.</Text>
              ) : (
                notifications.map((notif) => (
                  <TouchableOpacity
                    key={notif._id}
                    style={[
                      styles.notifItem,
                      !notif.isRead && styles.unreadNotifItem,
                    ]}
                    onPress={() => handleMarkNotificationRead(notif._id)}
                  >
                    <Text style={styles.notifTitle}>{notif.title}</Text>
                    <Text style={styles.notifMessage}>{notif.message}</Text>
                    <Text style={styles.notifMeta}>
                      {notif.isRead ? 'Read' : 'Tap to mark as read'}
                    </Text>
                  </TouchableOpacity>
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal
        visible={showCreateModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowCreateModal(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalWrapper}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => setShowCreateModal(false)}
          />

          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Create Blood Request</Text>
              <TouchableOpacity onPress={() => setShowCreateModal(false)}>
                <Ionicons name="close" size={24} color="#333333" />
              </TouchableOpacity>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <Text style={styles.fieldLabel}>Patient Name *</Text>
              <TextInput
                style={styles.fieldInput}
                placeholder="Enter patient name"
                placeholderTextColor="#999"
                value={patientName}
                onChangeText={setPatientName}
              />

              <Text style={styles.fieldLabel}>Required Blood Type *</Text>
              <View style={styles.chipRow}>
                {BLOOD_TYPES.map((type) => (
                  <TouchableOpacity
                    key={type}
                    style={[
                      styles.chip,
                      bloodType === type && styles.selectedChip,
                    ]}
                    onPress={() => setBloodType(type)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        bloodType === type && styles.selectedChipText,
                      ]}
                    >
                      {type}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.fieldLabel}>Units Needed *</Text>
              <TextInput
                style={styles.fieldInput}
                placeholder="e.g. 1, 2, 3"
                placeholderTextColor="#999"
                keyboardType="number-pad"
                value={unitsNeeded}
                onChangeText={setUnitsNeeded}
              />

              <Text style={styles.fieldLabel}>Urgency Level</Text>
              <View style={styles.chipRow}>
                {URGENCY_LEVELS.map((level) => (
                  <TouchableOpacity
                    key={level}
                    style={[
                      styles.chip,
                      urgency === level && styles.selectedChip,
                    ]}
                    onPress={() => setUrgency(level)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        urgency === level && styles.selectedChipText,
                      ]}
                    >
                      {level}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.fieldLabel}>Hospital / Blood Center *</Text>
              <TextInput
                style={styles.fieldInput}
                placeholder="e.g. Zamboanga City Medical Center"
                placeholderTextColor="#999"
                value={hospitalName}
                onChangeText={setHospitalName}
              />

              <Text style={styles.fieldLabel}>Location *</Text>
              <TextInput
                style={styles.fieldInput}
                placeholder="Enter city or area"
                placeholderTextColor="#999"
                value={location}
                onChangeText={setLocation}
              />

              <Text style={styles.fieldLabel}>Contact Number *</Text>
              <TextInput
                style={styles.fieldInput}
                placeholder="Enter contact number"
                placeholderTextColor="#999"
                keyboardType="phone-pad"
                value={contactNumber}
                onChangeText={setContactNumber}
              />

              <Text style={styles.fieldLabel}>Additional Notes (Optional)</Text>
              <TextInput
                style={[styles.fieldInput, styles.notesInput]}
                placeholder="Ward, room, or extra instructions..."
                placeholderTextColor="#999"
                multiline
                value={notes}
                onChangeText={setNotes}
              />

              <TouchableOpacity
                style={[styles.submitButton, submitting && { opacity: 0.7 }]}
                disabled={submitting}
                onPress={handleCreateRequest}
              >
                <Text style={styles.submitButtonText}>
                  {submitting ? 'Publishing...' : 'Publish Request'}
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <View style={styles.bottomNav}>
        {navigation.map((item) => {
          const isActive = activeTab === item.name;

          return (
            <TouchableOpacity
              key={item.name}
              style={styles.navItem}
              activeOpacity={0.7}
              onPress={() => handleNavigation(item.name)}
            >
              <Ionicons
                name={isActive ? item.activeIcon : item.icon}
                size={23}
                color={isActive ? '#C62828' : '#888888'}
              />

              <Text
                style={[styles.navText, isActive && styles.activeNavText]}
              >
                {item.name}
              </Text>

              {isActive && <View style={styles.navIndicator} />}
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F7F8FA',
  },
  scrollView: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 85,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 22,
  },
  profileSection: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#FCE4E4',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  greeting: {
    fontSize: 12,
    color: '#777777',
  },
  userName: {
    fontSize: 19,
    fontWeight: 'bold',
    color: '#222222',
    marginTop: 2,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  notificationDot: {
    position: 'absolute',
    top: 9,
    right: 10,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#E53935',
  },
  logoutButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#FCE4E4',
    justifyContent: 'center',
    alignItems: 'center',
  },
  banner: {
    backgroundColor: '#B71C1C',
    borderRadius: 17,
    padding: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 17,
  },
  bannerTextContainer: {
    flex: 1,
    paddingRight: 12,
  },
  bannerTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 7,
  },
  bannerSubtitle: {
    color: '#FFECEC',
    fontSize: 12,
    lineHeight: 18,
  },
  createButton: {
    backgroundColor: '#C62828',
    borderRadius: 12,
    paddingVertical: 16,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 25,
    elevation: 3,
  },
  createButtonText: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: 'bold',
    marginLeft: 10,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 13,
    marginTop: 4,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: 'bold',
    color: '#222222',
  },
  sectionSubtitle: {
    fontSize: 11,
    color: '#888888',
    marginTop: 3,
  },
  viewAll: {
    color: '#C62828',
    fontSize: 12,
    fontWeight: 'bold',
  },
  statsContainer: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 25,
  },
  statCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    paddingVertical: 14,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#EEEEEE',
  },
  statNumber: {
    fontSize: 21,
    fontWeight: 'bold',
    color: '#222222',
  },
  statLabel: {
    fontSize: 11,
    color: '#777777',
    marginTop: 4,
  },
  activeIndicator: {
    height: 3,
    backgroundColor: '#E53935',
    borderRadius: 3,
    marginTop: 10,
  },
  fulfilledIndicator: {
    height: 3,
    backgroundColor: '#43A047',
    borderRadius: 3,
    marginTop: 10,
  },
  closedIndicator: {
    height: 3,
    backgroundColor: '#9E9E9E',
    borderRadius: 3,
    marginTop: 10,
  },
  requestCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    marginBottom: 13,
    borderWidth: 1,
    borderColor: '#EEEEEE',
    elevation: 1,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  bloodTypeBadge: {
    backgroundColor: '#FCE4E4',
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 8,
  },
  bloodTypeText: {
    fontSize: 15,
    fontWeight: 'bold',
    color: '#C62828',
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
  },
  activeBadge: {
    backgroundColor: '#FCE4E4',
  },
  fulfilledBadge: {
    backgroundColor: '#E8F5E9',
  },
  closedBadge: {
    backgroundColor: '#EEEEEE',
  },
  statusText: {
    fontSize: 10,
    fontWeight: 'bold',
  },
  activeStatusText: {
    color: '#C62828',
  },
  fulfilledStatusText: {
    color: '#2E7D32',
  },
  closedStatusText: {
    color: '#666666',
  },
  patientName: {
    fontSize: 15,
    fontWeight: 'bold',
    color: '#222222',
    marginBottom: 10,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 7,
  },
  detailText: {
    fontSize: 12,
    color: '#777777',
    marginLeft: 8,
    flex: 1,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
    marginBottom: 4,
  },
  fulfilledActionBtn: {
    flex: 1,
    backgroundColor: '#E8F5E9',
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  fulfilledActionText: {
    color: '#2E7D32',
    fontSize: 11,
    fontWeight: 'bold',
  },
  closeActionBtn: {
    flex: 1,
    backgroundColor: '#F3F4F6',
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  closeActionText: {
    color: '#444444',
    fontSize: 11,
    fontWeight: 'bold',
  },
  deleteActionBtn: {
    flex: 1,
    backgroundColor: '#FCE4E4',
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  deleteActionText: {
    color: '#C62828',
    fontSize: 11,
    fontWeight: 'bold',
  },
  cardFooter: {
    borderTopWidth: 1,
    borderTopColor: '#F0F0F0',
    marginTop: 10,
    paddingTop: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  urgencyContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  urgencyText: {
    fontSize: 11,
    color: '#777777',
    marginLeft: 5,
  },
  urgentText: {
    color: '#C62828',
    fontWeight: 'bold',
  },
  detailsButton: {
    backgroundColor: '#C62828',
    borderRadius: 8,
    paddingVertical: 9,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  detailsButtonText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: 'bold',
  },
  notifItem: {
    padding: 13,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#EEEEEE',
    backgroundColor: '#FFFFFF',
    marginBottom: 10,
  },
  unreadNotifItem: {
    borderColor: '#C62828',
    backgroundColor: '#FFF8F8',
  },
  notifTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#222222',
  },
  notifMessage: {
    fontSize: 12,
    color: '#555555',
    marginTop: 4,
  },
  notifMeta: {
    fontSize: 10,
    color: '#C62828',
    marginTop: 6,
    fontWeight: '600',
  },
  modalWrapper: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    maxHeight: '88%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#222222',
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#333333',
    marginBottom: 6,
  },
  fieldInput: {
    borderWidth: 1,
    borderColor: '#DDDDDD',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
    color: '#222222',
    marginBottom: 14,
  },
  notesInput: {
    height: 75,
    textAlignVertical: 'top',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
  },
  chip: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#DDDDDD',
    backgroundColor: '#FFFFFF',
  },
  selectedChip: {
    borderColor: '#C62828',
    backgroundColor: '#FCE4E4',
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#444444',
  },
  selectedChipText: {
    color: '#C62828',
  },
  submitButton: {
    backgroundColor: '#C62828',
    borderRadius: 10,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 4,
    marginBottom: 12,
  },
  submitButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: 'bold',
  },
  bottomNav: {
    height: 68,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#EEEEEE',
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingBottom: 5,
  },
  navItem: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  navText: {
    fontSize: 10,
    color: '#888888',
  },
  activeNavText: {
    color: '#C62828',
    fontWeight: 'bold',
  },
  navIndicator: {
    position: 'absolute',
    top: 0,
    width: 25,
    height: 3,
    borderBottomLeftRadius: 3,
    borderBottomRightRadius: 3,
    backgroundColor: '#C62828',
  },
});