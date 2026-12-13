import { useState, useEffect, useMemo } from 'react';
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
import DonorProfile from '../components/DonorProfile';
import AppointmentScreen from '../components/AppointmentScreen';

const FALLBACK_API_URL = 'http://192.168.68.111:5000/api/v1';
const BLOOD_TYPES = ['All', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

export default function DonorDashboard({
  currentUser,
  onLogout,
  onUserUpdate,
  token = '',
  apiUrl = FALLBACK_API_URL,
}) {
  const [activeTab, setActiveTab] = useState('Home');
  const [profileUser, setProfileUser] = useState(currentUser || null);
  const [requests, setRequests] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);

  // Blood type search & filter states (for Requests tab)
  const [bloodSearch, setBloodSearch] = useState('');
  const [selectedBloodFilter, setSelectedBloodFilter] = useState('All');

  const [showNotificationsModal, setShowNotificationsModal] = useState(false);
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [appointmentDate, setAppointmentDate] = useState(
    new Date().toISOString().split('T')[0]
  );
  const [responseNotes, setResponseNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setProfileUser(currentUser || null);
  }, [currentUser]);

  const activeUser = profileUser || currentUser;
  const activeUserId = activeUser?.id || activeUser?._id;
  const firstName = activeUser?.fullName?.split(' ')[0] || 'Donor';

  const handleUserProfileUpdate = (updatedUser) => {
    setProfileUser(updatedUser);
    if (onUserUpdate) {
      onUserUpdate(updatedUser);
    }
  };

  const buildHeaders = () => {
    const headers = { 'Content-Type': 'application/json' };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    return headers;
  };

  const fetchActiveRequests = async () => {
    try {
      setLoading(true);
      const response = await fetch(`${apiUrl}/requests?status=Active`);
      const data = await response.json();
      if (response.ok && Array.isArray(data.requests)) {
        setRequests(data.requests);
      }
    } catch (error) {
      console.error('Error fetching active requests:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchMyAppointments = async () => {
    if (!activeUserId) return;
    try {
      const response = await fetch(
        `${apiUrl}/appointments?userId=${activeUserId}`
      );
      const data = await response.json();
      if (response.ok && Array.isArray(data.appointments)) {
        setAppointments(data.appointments);
      }
    } catch (error) {
      console.error('Error fetching appointments:', error);
    }
  };

  const fetchNotifications = async () => {
    if (!activeUserId) return;
    try {
      const response = await fetch(
        `${apiUrl}/notifications?recipientId=${activeUserId}`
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
    fetchActiveRequests();
    fetchMyAppointments();
    fetchNotifications();
  }, [activeUserId]);

  const filteredRequests = useMemo(() => {
    const query = bloodSearch.trim().toLowerCase();

    return requests.filter((req) => {
      const reqBlood = String(req?.bloodType || '').toLowerCase();

      const matchesChip =
        selectedBloodFilter === 'All' ||
        reqBlood === selectedBloodFilter.toLowerCase();

      const matchesSearch =
        !query ||
        reqBlood.includes(query) ||
        String(req?.patientName || '')
          .toLowerCase()
          .includes(query) ||
        String(req?.hospitalName || '')
          .toLowerCase()
          .includes(query) ||
        String(req?.location || '')
          .toLowerCase()
          .includes(query);

      return matchesChip && matchesSearch;
    });
  }, [requests, bloodSearch, selectedBloodFilter]);

  const handleRespondToRequest = async () => {
    if (!selectedRequest) return;
    if (!appointmentDate.trim()) {
      Alert.alert('Missing Date', 'Please enter your preferred donation date.');
      return;
    }

    try {
      setSubmitting(true);
      const response = await fetch(`${apiUrl}/appointments/respond`, {
        method: 'POST',
        headers: buildHeaders(),
        body: JSON.stringify({
          bloodRequestId: selectedRequest._id,
          donorId: activeUserId,
          donorName: activeUser?.fullName || 'A compatible donor',
          appointmentDate: appointmentDate.trim(),
          notes: responseNotes.trim(),
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        Alert.alert(
          'Response Failed',
          data.message || 'Could not submit your donation response.'
        );
        return;
      }

      setSelectedRequest(null);
      setResponseNotes('');
      await fetchMyAppointments();
      Alert.alert(
        'Response Submitted!',
        'Your donation appointment has been scheduled.'
      );
    } catch (error) {
      Alert.alert('Connection Error', 'Could not reach the backend server.');
    } finally {
      setSubmitting(false);
    }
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

  const compatibleCount = requests.filter(
    (r) => r.bloodType === activeUser?.bloodType
  ).length;
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const formatCount = (num) => String(num).padStart(2, '0');

  const navigation = [
    { name: 'Home', icon: 'home-outline', activeIcon: 'home' },
    { name: 'Requests', icon: 'water-outline', activeIcon: 'water' },
    { name: 'Appointments', icon: 'calendar-outline', activeIcon: 'calendar' },
    { name: 'Profile', icon: 'person-circle-outline', activeIcon: 'person-circle' },
  ];

  const handleNavigation = (tab) => {
    setActiveTab(tab);

    if (tab === 'Home' || tab === 'Requests') {
      fetchActiveRequests();
      return;
    }

    if (tab === 'Appointments') {
      fetchMyAppointments();
    }
  };

  const renderRequestCards = (list) => {
    if (loading) {
      return (
        <ActivityIndicator
          size="large"
          color="#C62828"
          style={{ marginVertical: 20 }}
        />
      );
    }

    if (list.length === 0) {
      return (
        <View style={styles.requestCard}>
          <Text style={styles.detailText}>
            No matching active blood requests found.
          </Text>
        </View>
      );
    }

    return list.map((request) => (
      <View key={request._id} style={styles.requestCard}>
        <View style={styles.cardHeader}>
          <View style={styles.bloodTypeBadge}>
            <Text style={styles.bloodTypeText}>{request.bloodType}</Text>
          </View>

          <View style={styles.statusBadge}>
            <Text style={styles.statusText}>{request.urgency}</Text>
          </View>
        </View>

        <Text style={styles.patientName}>{request.patientName}</Text>

        <View style={styles.detailRow}>
          <Ionicons name="business-outline" size={15} color="#777777" />
          <Text style={styles.detailText}>
            {request.hospitalName} ({request.location})
          </Text>
        </View>

        <View style={styles.detailRow}>
          <Ionicons name="water-outline" size={15} color="#C62828" />
          <Text style={styles.detailText}>
            {request.unitsNeeded}{' '}
            {request.unitsNeeded === 1 ? 'unit' : 'units'} needed
          </Text>
        </View>

        <View style={styles.cardFooter}>
          <Text style={styles.contactText}>
            Contact: {request.contactNumber}
          </Text>

          <TouchableOpacity
            style={styles.detailsButton}
            onPress={() => setSelectedRequest(request)}
          >
            <Text style={styles.detailsButtonText}>Donate Now</Text>
            <Ionicons name="heart" size={14} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      </View>
    ));
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

      {activeTab === 'Appointments' ? (
        <View style={styles.screenTabContainer}>
          <AppointmentScreen
            apiUrl={apiUrl}
            token={token}
            currentUser={activeUser}
            appointments={appointments}
            onRefresh={fetchMyAppointments}
          />
        </View>
      ) : (
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          {/* Header */}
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
                onPress={() => {
                  fetchNotifications();
                  setShowNotificationsModal(true);
                }}
              >
                <Ionicons
                  name="notifications-outline"
                  size={23}
                  color="#333333"
                />
                {unreadCount > 0 && <View style={styles.notificationDot} />}
              </TouchableOpacity>
            </View>
          </View>

          {activeTab === 'Profile' ? (
            <DonorProfile
              apiUrl={apiUrl}
              token={token}
              user={activeUser}
              onUserUpdate={handleUserProfileUpdate}
              onLogout={onLogout}
            />
          ) : activeTab === 'Requests' ? (
            <>
              <View style={styles.sectionHeader}>
                <View>
                  <Text style={styles.sectionTitle}>Blood Requests</Text>
                  <Text style={styles.sectionSubtitle}>
                    Search by blood type to view active requests
                  </Text>
                </View>
                <TouchableOpacity onPress={fetchActiveRequests}>
                  <Text style={styles.viewAll}>Refresh</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.searchBox}>
                <Ionicons name="search-outline" size={18} color="#888888" />
                <TextInput
                  style={styles.searchInput}
                  placeholder="Search blood type (e.g. O+, A+, B-, AB+)..."
                  placeholderTextColor="#999999"
                  autoCapitalize="characters"
                  value={bloodSearch}
                  onChangeText={setBloodSearch}
                />
                {bloodSearch.length > 0 && (
                  <TouchableOpacity onPress={() => setBloodSearch('')}>
                    <Ionicons name="close-circle" size={18} color="#999999" />
                  </TouchableOpacity>
                )}
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipsRow}
              >
                {BLOOD_TYPES.map((type) => {
                  const active = selectedBloodFilter === type;
                  return (
                    <TouchableOpacity
                      key={type}
                      style={[
                        styles.bloodChip,
                        active && styles.activeBloodChip,
                      ]}
                      onPress={() => setSelectedBloodFilter(type)}
                    >
                      <Text
                        style={[
                          styles.bloodChipText,
                          active && styles.activeBloodChipText,
                        ]}
                      >
                        {type}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              {renderRequestCards(filteredRequests)}
            </>
          ) : (
            <>
              {/* Banner */}
              <View style={styles.banner}>
                <View style={styles.bannerTextContainer}>
                  <Text style={styles.bannerTitle}>Be a hero today.</Text>
                  <Text style={styles.bannerSubtitle}>
                    Your blood type ({activeUser?.bloodType || 'All'}) can help
                    save patients in need.
                  </Text>
                </View>
                <Ionicons name="water" size={43} color="#FFFFFF" />
              </View>

              {/* Stats */}
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>Donor Overview</Text>
              </View>

              <View style={styles.statsContainer}>
                <View style={styles.statCard}>
                  <Text style={styles.statNumber}>
                    {formatCount(requests.length)}
                  </Text>
                  <Text style={styles.statLabel}>Active Needs</Text>
                  <View style={styles.activeIndicator} />
                </View>

                <View style={styles.statCard}>
                  <Text style={styles.statNumber}>
                    {formatCount(compatibleCount)}
                  </Text>
                  <Text style={styles.statLabel}>Matching Type</Text>
                  <View style={styles.matchIndicator} />
                </View>

                <View style={styles.statCard}>
                  <Text style={styles.statNumber}>
                    {formatCount(appointments.length)}
                  </Text>
                  <Text style={styles.statLabel}>Appointments</Text>
                  <View style={styles.fulfilledIndicator} />
                </View>
              </View>

              <View style={styles.sectionHeader}>
                <View>
                  <Text style={styles.sectionTitle}>Active Blood Requests</Text>
                  <Text style={styles.sectionSubtitle}>
                    Respond to patients needing blood
                  </Text>
                </View>
                <TouchableOpacity onPress={fetchActiveRequests}>
                  <Text style={styles.viewAll}>Refresh</Text>
                </TouchableOpacity>
              </View>

              {renderRequestCards(requests)}
            </>
          )}
        </ScrollView>
      )}

      {/* Respond / Schedule Modal */}
      <Modal
        visible={Boolean(selectedRequest)}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedRequest(null)}
      >
        <KeyboardAvoidingView
          style={styles.modalWrapper}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => setSelectedRequest(null)}
          />
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Schedule Donation</Text>
              <TouchableOpacity onPress={() => setSelectedRequest(null)}>
                <Ionicons name="close" size={24} color="#333333" />
              </TouchableOpacity>
            </View>

            <Text style={styles.fieldLabel}>
              Patient: {selectedRequest?.patientName} (
              {selectedRequest?.bloodType})
            </Text>

            <Text style={styles.fieldLabel}>Preferred Date (YYYY-MM-DD)</Text>
            <TextInput
              style={styles.fieldInput}
              placeholder="2026-12-15"
              placeholderTextColor="#999"
              value={appointmentDate}
              onChangeText={setAppointmentDate}
            />

            <Text style={styles.fieldLabel}>Notes (Optional)</Text>
            <TextInput
              style={[styles.fieldInput, styles.notesInput]}
              placeholder="Preferred time or message to requester..."
              placeholderTextColor="#999"
              multiline
              value={responseNotes}
              onChangeText={setResponseNotes}
            />

            <TouchableOpacity
              style={[styles.submitButton, submitting && { opacity: 0.7 }]}
              disabled={submitting}
              onPress={handleRespondToRequest}
            >
              <Text style={styles.submitButtonText}>
                {submitting ? 'Submitting...' : 'Confirm Donation'}
              </Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Notifications Modal */}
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

      {/* Fixed Bottom Navigation */}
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
  screenTabContainer: {
    flex: 1,
    paddingBottom: 12,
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
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 46,
    marginBottom: 10,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: '#222222',
  },
  chipsRow: {
    gap: 8,
    paddingBottom: 12,
  },
  bloodChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  activeBloodChip: {
    backgroundColor: '#C62828',
    borderColor: '#C62828',
  },
  bloodChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#444444',
  },
  activeBloodChipText: {
    color: '#FFFFFF',
  },
  banner: {
    backgroundColor: '#B71C1C',
    borderRadius: 17,
    padding: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 22,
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
  matchIndicator: {
    height: 3,
    backgroundColor: '#FB8C00',
    borderRadius: 3,
    marginTop: 10,
  },
  fulfilledIndicator: {
    height: 3,
    backgroundColor: '#43A047',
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
    backgroundColor: '#FCE4E4',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
  },
  statusText: {
    fontSize: 10,
    fontWeight: 'bold',
    color: '#C62828',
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
  cardFooter: {
    borderTopWidth: 1,
    borderTopColor: '#F0F0F0',
    marginTop: 10,
    paddingTop: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  contactText: {
    fontSize: 11,
    color: '#555555',
    flex: 1,
  },
  detailsButton: {
    backgroundColor: '#C62828',
    borderRadius: 8,
    paddingVertical: 9,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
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