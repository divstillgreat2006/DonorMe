import { useState, useEffect, useMemo, useRef } from 'react';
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
const BLOOD_TYPES = ['All', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

const formatTimeLabel = (dateInput = new Date()) => {
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '08:41 PM';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

export default function RequestScreen({
  currentUser,
  user,
  token = '',
  apiUrl = FALLBACK_API_URL,
  onBack,
  navigation,
}) {
  const activeUser = currentUser || user || {};
  const activeUserId = String(activeUser?.id || activeUser?._id || '');

  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);

  // Blood type search & filter states
  const [bloodSearch, setBloodSearch] = useState('');
  const [selectedBloodFilter, setSelectedBloodFilter] = useState('All');

  // Schedule Donation modal states
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [appointmentDate, setAppointmentDate] = useState(
    new Date().toISOString().split('T')[0]
  );
  const [responseNotes, setResponseNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Bottom Chat Overlay states
  const [chatTarget, setChatTarget] = useState(null);
  const [chatMessages, setChatMessages] = useState([]);
  const [loadingChat, setLoadingChat] = useState(false);
  const [messageText, setMessageText] = useState('');
  const [sendingMessage, setSendingMessage] = useState(false);

  const chatScrollRef = useRef(null);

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

  useEffect(() => {
    fetchActiveRequests();
  }, []);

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

  const loadThreadMessages = async (requestItem, silent = false) => {
    if (!requestItem) return;
    if (!silent) setLoadingChat(true);

    try {
      const requestId = requestItem?._id || requestItem?.id || '';
      const queryParams = new URLSearchParams();
      if (requestId) queryParams.append('bloodRequestId', String(requestId));
      if (activeUserId) queryParams.append('userId', activeUserId);

      const response = await fetch(
        `${apiUrl}/messages?${queryParams.toString()}`,
        { headers: buildHeaders() }
      );

      if (response.ok) {
        const data = await response.json();
        const rawList = Array.isArray(data.messages)
          ? data.messages
          : Array.isArray(data.data)
            ? data.data
            : Array.isArray(data)
              ? data
              : [];

        const formatted = rawList.map((m, idx) => ({
          id: String(m._id || m.id || `${idx}`),
          text: m.message || m.text || m.content || '',
          senderId: String(m.senderId || m.sender?._id || m.sender || ''),
          senderName: m.senderName || m.sender?.fullName || '',
          timeLabel: formatTimeLabel(m.createdAt || m.timestamp || m.updatedAt),
        }));

        setChatMessages((prev) => {
          if (!silent) return formatted;
          const serverTexts = new Set(formatted.map((item) => item.text));
          const pendingLocal = prev.filter(
            (item) => item.isLocal && !serverTexts.has(item.text)
          );
          return [...formatted, ...pendingLocal];
        });
      }
    } catch (error) {
      console.error('Error loading thread messages:', error);
    } finally {
      if (!silent) setLoadingChat(false);
    }
  };

  const openChatOverlay = async (requestItem) => {
    setChatTarget(requestItem);
    setMessageText('');
    setChatMessages([]);
    await loadThreadMessages(requestItem, false);
  };

  useEffect(() => {
    if (!chatTarget) return;
    const interval = setInterval(() => {
      loadThreadMessages(chatTarget, true);
    }, 4000);
    return () => clearInterval(interval);
  }, [chatTarget, activeUserId]);

  const handleCloseChatOverlay = () => {
    setChatTarget(null);
    setChatMessages([]);
    setMessageText('');
  };

  const handleSendMessage = async () => {
    if (!chatTarget) return;
    const trimmed = messageText.trim();
    if (!trimmed) return;

    try {
      setSendingMessage(true);

      const requestId = chatTarget?._id || chatTarget?.id || '';
      const recipientId = String(
        chatTarget?.requesterId ||
          chatTarget?.userId ||
          chatTarget?.createdBy ||
          ''
      );

      let response = await fetch(`${apiUrl}/messages`, {
        method: 'POST',
        headers: buildHeaders(),
        body: JSON.stringify({
          bloodRequestId: requestId,
          senderId: activeUserId,
          senderName: activeUser?.fullName || 'Donor',
          recipientId,
          message: trimmed,
        }),
      });

      if (response.status === 404) {
        response = await fetch(`${apiUrl}/notifications`, {
          method: 'POST',
          headers: buildHeaders(),
          body: JSON.stringify({
            recipientId: recipientId || activeUserId,
            senderId: activeUserId,
            title: `Message from ${activeUser?.fullName || 'Donor'}`,
            message: trimmed,
            bloodRequestId: requestId,
          }),
        });
      }

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        Alert.alert(
          'Send Failed',
          data.message || 'Could not send your message.'
        );
        return;
      }

      const savedMsg =
        data.message && typeof data.message === 'object'
          ? data.message
          : data.data && typeof data.data === 'object'
            ? data.data
            : {};

      setChatMessages((prev) => [
        ...prev,
        {
          id: String(savedMsg._id || savedMsg.id || `local-${Date.now()}`),
          text: trimmed,
          senderId: activeUserId,
          senderName: activeUser?.fullName || 'Donor',
          timeLabel: formatTimeLabel(savedMsg.createdAt || new Date()),
          isLocal: true,
        },
      ]);
      setMessageText('');

      setTimeout(() => {
        chatScrollRef.current?.scrollToEnd?.({ animated: true });
      }, 100);
    } catch (error) {
      Alert.alert('Connection Error', 'Could not reach the backend server.');
    } finally {
      setSendingMessage(false);
    }
  };

  const handleBackPress = () => {
    if (onBack) {
      onBack();
      return;
    }
    if (navigation?.goBack) {
      navigation.goBack();
    }
  };

  const peerName =
    chatTarget?.requesterName ||
    chatTarget?.donorName ||
    chatTarget?.patientName ||
    'Requester';

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Top Header */}
        <View style={styles.sectionHeader}>
          <View style={styles.titleRow}>
            {(onBack || navigation?.canGoBack?.()) && (
              <TouchableOpacity
                style={styles.backButton}
                onPress={handleBackPress}
              >
                <Ionicons name="arrow-back" size={18} color="#222222" />
              </TouchableOpacity>
            )}
            <View>
              <Text style={styles.sectionTitle}>Blood Requests</Text>
              <Text style={styles.sectionSubtitle}>
                Search by blood type and respond or message requesters
              </Text>
            </View>
          </View>

          <TouchableOpacity onPress={fetchActiveRequests}>
            <Text style={styles.viewAll}>Refresh</Text>
          </TouchableOpacity>
        </View>

        {/* Blood Type Search Bar */}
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

        {/* Blood Type Filter Chips */}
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
                style={[styles.bloodChip, active && styles.activeBloodChip]}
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

        {/* Request Cards (Matches DonorDashboard requestCard layout) */}
        {loading ? (
          <ActivityIndicator
            size="large"
            color="#C62828"
            style={{ marginVertical: 20 }}
          />
        ) : filteredRequests.length === 0 ? (
          <View style={styles.requestCard}>
            <Text style={styles.detailText}>
              No matching active blood requests found.
            </Text>
          </View>
        ) : (
          filteredRequests.map((request) => (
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

                <View style={styles.actionRow}>
                  <TouchableOpacity
                    style={styles.messageButton}
                    onPress={() => openChatOverlay(request)}
                  >
                    <Ionicons
                      name="chatbubble-ellipses-outline"
                      size={14}
                      color="#C62828"
                    />
                    <Text style={styles.messageButtonText}>Message</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.detailsButton}
                    onPress={() => setSelectedRequest(request)}
                  >
                    <Text style={styles.detailsButtonText}>Donate Now</Text>
                    <Ionicons name="heart" size={14} color="#FFFFFF" />
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          ))
        )}
      </ScrollView>

      {/* Schedule Donation Modal */}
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
              placeholderTextColor="#999999"
              value={appointmentDate}
              onChangeText={setAppointmentDate}
            />

            <Text style={styles.fieldLabel}>Notes (Optional)</Text>
            <TextInput
              style={[styles.fieldInput, styles.notesInput]}
              placeholder="Preferred time or message to requester..."
              placeholderTextColor="#999999"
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

      {/* Bottom Chat Overlay */}
      {chatTarget ? (
        <KeyboardAvoidingView
          style={styles.chatOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={styles.chatHeader}>
            <View style={styles.chatHeaderLeft}>
              <View style={styles.chatAvatar}>
                <Ionicons name="person" size={18} color="#C62828" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.chatPeerName} numberOfLines={1}>
                  {peerName}
                </Text>
                <Text style={styles.chatPostSub} numberOfLines={1}>
                  Post: {chatTarget?.patientName || 'Blood Request'} (
                  {chatTarget?.bloodType || 'Blood'})
                </Text>
              </View>
            </View>

            <TouchableOpacity
              style={styles.chatCloseBtn}
              onPress={handleCloseChatOverlay}
            >
              <Ionicons name="close" size={20} color="#374151" />
            </TouchableOpacity>
          </View>

          <ScrollView
            ref={chatScrollRef}
            style={styles.chatMessagesArea}
            contentContainerStyle={styles.chatMessagesContent}
            keyboardShouldPersistTaps="handled"
            onContentSizeChange={() =>
              chatScrollRef.current?.scrollToEnd?.({ animated: true })
            }
          >
            {loadingChat ? (
              <ActivityIndicator
                size="small"
                color="#1976D2"
                style={{ marginTop: 14 }}
              />
            ) : chatMessages.length === 0 ? (
              <Text style={styles.chatEmptyText}>
                No messages yet in this thread.
              </Text>
            ) : (
              chatMessages.map((msg) => {
                const isMine =
                  Boolean(activeUserId) &&
                  String(msg.senderId) === String(activeUserId);
                return (
                  <View
                    key={msg.id}
                    style={[
                      styles.chatBubble,
                      isMine ? styles.chatBubbleMine : styles.chatBubbleOther,
                    ]}
                  >
                    <Text
                      style={[
                        styles.chatBubbleText,
                        isMine && styles.chatBubbleTextMine,
                      ]}
                    >
                      {msg.text}
                    </Text>
                    <Text
                      style={[
                        styles.chatTimeText,
                        isMine && styles.chatTimeTextMine,
                      ]}
                    >
                      {msg.timeLabel}
                    </Text>
                  </View>
                );
              })
            )}
          </ScrollView>

          <View style={styles.chatComposerBar}>
            <TextInput
              style={styles.chatPillInput}
              placeholder={`Message ${peerName}...`}
              placeholderTextColor="#9CA3AF"
              value={messageText}
              onChangeText={setMessageText}
              multiline
            />
            <TouchableOpacity
              style={[
                styles.chatSendCircle,
                (!messageText.trim() || sendingMessage) &&
                  styles.chatSendDisabled,
              ]}
              disabled={!messageText.trim() || sendingMessage}
              onPress={handleSendMessage}
            >
              <Ionicons name="send" size={17} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F7F8FA',
    position: 'relative',
  },
  scrollView: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 85,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 13,
    marginTop: 4,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  backButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#EEEEEE',
    justifyContent: 'center',
    alignItems: 'center',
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
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  messageButton: {
    borderWidth: 1,
    borderColor: '#C62828',
    backgroundColor: '#FFF5F5',
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  messageButtonText: {
    color: '#C62828',
    fontSize: 11,
    fontWeight: 'bold',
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
  chatOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '62%',
    backgroundColor: '#F3F4F6',
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
    borderTopWidth: 1,
    borderColor: '#D1D5DB',
    elevation: 10,
  },
  chatHeader: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  chatHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  chatAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FCE4E4',
    justifyContent: 'center',
    alignItems: 'center',
  },
  chatPeerName: {
    fontSize: 15,
    fontWeight: 'bold',
    color: '#111827',
  },
  chatPostSub: {
    fontSize: 11,
    color: '#6B7280',
    marginTop: 1,
  },
  chatCloseBtn: {
    padding: 4,
  },
  chatMessagesArea: {
    flex: 1,
  },
  chatMessagesContent: {
    padding: 14,
    gap: 8,
  },
  chatEmptyText: {
    fontSize: 12,
    color: '#9CA3AF',
    textAlign: 'center',
    marginTop: 18,
  },
  chatBubble: {
    maxWidth: '75%',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderWidth: 1,
  },
  chatBubbleOther: {
    alignSelf: 'flex-start',
    backgroundColor: '#FFFFFF',
    borderColor: '#E5E7EB',
  },
  chatBubbleMine: {
    alignSelf: 'flex-end',
    backgroundColor: '#E3F2FD',
    borderColor: '#BBDEFB',
  },
  chatBubbleText: {
    fontSize: 13,
    color: '#1F2937',
    lineHeight: 18,
  },
  chatBubbleTextMine: {
    color: '#0D47A1',
  },
  chatTimeText: {
    fontSize: 10,
    color: '#9CA3AF',
    alignSelf: 'flex-end',
    marginTop: 3,
  },
  chatTimeTextMine: {
    color: '#5C85B8',
  },
  chatComposerBar: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  chatPillInput: {
    flex: 1,
    minHeight: 42,
    maxHeight: 90,
    backgroundColor: '#F3F4F6',
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 9,
    fontSize: 13,
    color: '#111827',
  },
  chatSendCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#1976D2',
    justifyContent: 'center',
    alignItems: 'center',
  },
  chatSendDisabled: {
    opacity: 0.45,
  },
});