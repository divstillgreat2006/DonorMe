import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

const FALLBACK_API_URL = 'https://donorme-api.onrender.com/api/v1';
const APPOINTMENT_STATUS_FILTERS = [
  'All',
  'Pending',
  'Pending Admin',
  'Confirmed',
  'Completed',
  'Cancelled',
];

const parseCalendarDayParts = (rawDate) => {
  if (!rawDate) return null;
  if (rawDate instanceof Date && !Number.isNaN(rawDate.getTime())) {
    return {
      year: rawDate.getFullYear(),
      month: rawDate.getMonth(),
      day: rawDate.getDate(),
      dateObj: new Date(
        rawDate.getFullYear(),
        rawDate.getMonth(),
        rawDate.getDate()
      ),
    };
  }
  const str = String(rawDate).trim();
  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(str);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]) - 1;
    const day = Number(isoMatch[3]);
    return {
      year,
      month,
      day,
      dateObj: new Date(year, month, day),
    };
  }
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return null;
  return {
    year: parsed.getFullYear(),
    month: parsed.getMonth(),
    day: parsed.getDate(),
    dateObj: new Date(
      parsed.getFullYear(),
      parsed.getMonth(),
      parsed.getDate()
    ),
  };
};

const isSessionEndedByAdmin = (appt) => {
  if (!appt) return false;
  if (appt.sessionEnded === true || appt.isSessionEnded === true) return true;
  if (appt.endedAt || appt.completedAt) return true;
  const st = String(appt.status || '')
    .trim()
    .toLowerCase();
  return (
    st === 'completed' ||
    st === 'ended' ||
    st === 'session ended' ||
    st === 'done' ||
    st === 'cancelled' ||
    st === 'canceled' ||
    st === 'declined'
  );
};

const getAppointmentWindowGate = (appt, nowMs = Date.now()) => {
  if (isSessionEndedByAdmin(appt)) {
    return {
      isLive: false,
      reason: 'ended_early',
      badge: 'Session Ended',
      note: 'Appointment session ended — live location sharing stopped.',
    };
  }

  const target = parseCalendarDayParts(appt?.appointmentDate);
  if (!target) {
    return {
      isLive: false,
      reason: 'no_date',
      badge: 'Scheduled Day Only',
      note: 'No scheduled appointment date set.',
    };
  }

  const startMs = new Date(
    target.year,
    target.month,
    target.day,
    0,
    0,
    0,
    0
  ).getTime();
  const endMs = new Date(
    target.year,
    target.month,
    target.day,
    23,
    59,
    59,
    999
  ).getTime();

  const formattedDate = target.dateObj.toDateString();

  if (nowMs >= startMs && nowMs <= endMs) {
    return {
      isLive: true,
      reason: 'active_window',
      badge: 'Active Today',
      note: 'Sharing my live location',
    };
  }

  if (nowMs < startMs) {
    return {
      isLive: false,
      reason: 'upcoming',
      badge: 'Unlocks 12:00 AM',
      note: `Available starting 12:00 AM on ${formattedDate}.`,
    };
  }

  return {
    isLive: false,
    reason: 'expired',
    badge: 'Ended 11:59 PM',
    note: `Session window ended at 11:59 PM on ${formattedDate}.`,
  };
};

const safeDateString = (rawDate) => {
  const parts = parseCalendarDayParts(rawDate);
  if (parts) return parts.dateObj.toDateString();
  if (!rawDate) return 'Date to be confirmed';
  return String(rawDate);
};

const formatCoords = (coordObj) => {
  if (
    !coordObj ||
    typeof coordObj.latitude !== 'number' ||
    typeof coordObj.longitude !== 'number'
  ) {
    return 'Waiting for GPS update';
  }
  return `${coordObj.latitude.toFixed(5)}, ${coordObj.longitude.toFixed(5)}`;
};

const getApptId = (appt) => String(appt?._id || appt?.id || '').trim();

const getDonorRecipientId = (appt) => {
  if (!appt) return '';
  if (typeof appt.donor === 'object' && appt.donor !== null) {
    return String(appt.donor._id || appt.donor.id || '').trim();
  }
  return String(appt.donor || appt.donorId || '').trim();
};

export default function AppointmentScreen({
  appointments: initialAppointments = [],
  declinedAppointmentIds = [],
  onAppointmentDeclined,
  onDonorDeclineNotification,
  currentUser,
  user,
  token = '',
  apiUrl = FALLBACK_API_URL,
  onRefresh,
  onBack,
  navigation,
  embedded = false,
}) {
  const activeUser = currentUser || user || {};
  const activeUserId = String(activeUser?.id || activeUser?._id || '');
  const activeUserName = String(activeUser?.fullName || 'Requester');
  const normalizedRole = String(activeUser?.role || '').toLowerCase();

  const declinedIdsRef = useRef(
    new Set(
      (Array.isArray(declinedAppointmentIds) ? declinedAppointmentIds : []).map(
        String
      )
    )
  );
  const seenDonorApptIdsRef = useRef(new Set());
  const notifiedDeclineIdsRef = useRef(new Set());
  const hasSeededDonorApptsRef = useRef(false);

  useEffect(() => {
    (Array.isArray(declinedAppointmentIds)
      ? declinedAppointmentIds
      : []
    ).forEach((id) => {
      if (id) declinedIdsRef.current.add(String(id).trim());
    });
  }, [declinedAppointmentIds]);

  const filterOutDeclined = useCallback((list) => {
    return (Array.isArray(list) ? list : []).filter((item) => {
      const id = getApptId(item);
      if (id && declinedIdsRef.current.has(id)) return false;
      if (item?.removedByRequester) return false;
      return String(item?.status || '').toLowerCase() !== 'declined';
    });
  }, []);

  const syncDonorAppointments = useCallback(
    (rawList) => {
      const cleanList = filterOutDeclined(rawList);
      const nextIds = new Set(
        cleanList.map((item) => getApptId(item)).filter(Boolean)
      );

      if (normalizedRole === 'donor') {
        if (!hasSeededDonorApptsRef.current) {
          seenDonorApptIdsRef.current = nextIds;
          hasSeededDonorApptsRef.current = true;
        } else {
          seenDonorApptIdsRef.current.forEach((prevId) => {
            if (
              prevId &&
              !nextIds.has(prevId) &&
              !notifiedDeclineIdsRef.current.has(prevId)
            ) {
              notifiedDeclineIdsRef.current.add(prevId);
              if (typeof onDonorDeclineNotification === 'function') {
                onDonorDeclineNotification({
                  id: prevId,
                  title: 'Donation Appointment Declined',
                  body: 'The requester declined your donation appointment request.',
                });
              }
            }
          });
          seenDonorApptIdsRef.current = nextIds;
        }
      }

      setAppointments(cleanList);
    },
    [filterOutDeclined, normalizedRole, onDonorDeclineNotification]
  );

  const [appointments, setAppointments] = useState(() =>
    filterOutDeclined(initialAppointments)
  );
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState('All');
  const [actionId, setActionId] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    syncDonorAppointments(initialAppointments);
  }, [initialAppointments, syncDonorAppointments]);

  const buildHeaders = useCallback(() => {
    const headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    return headers;
  }, [token]);

  const fetchAppointments = async () => {
    if (onRefresh) {
      await onRefresh();
      return;
    }

    if (!activeUserId) return;
    try {
      setLoading(true);
      const response = await fetch(
        `${apiUrl}/appointments?userId=${encodeURIComponent(activeUserId)}`,
        { headers: buildHeaders() }
      );
      const data = await response.json();
      if (response.ok && Array.isArray(data.appointments)) {
        syncDonorAppointments(data.appointments);
      }
    } catch (error) {
      console.error('Error fetching appointments:', error);
    } finally {
      setLoading(false);
    }
  };

  const notifyDonorOfDecline = useCallback(
    async (appt) => {
      const donorId = getDonorRecipientId(appt);
      if (!donorId) return;

      const reqObj =
        appt?.bloodRequest && typeof appt.bloodRequest === 'object'
          ? appt.bloodRequest
          : {};
      const patientName =
        reqObj?.patientName || appt?.patientName || 'blood request';
      const bloodType = reqObj?.bloodType || appt?.bloodType || '';

      await fetch(`${apiUrl}/notifications`, {
        method: 'POST',
        headers: buildHeaders(),
        body: JSON.stringify({
          recipient: donorId,
          senderId: activeUserId || null,
          senderName: activeUserName,
          title: 'Donation Appointment Declined',
          message: `${activeUserName} declined your ${
            bloodType ? `${bloodType} ` : ''
          }donation appointment for ${patientName}.`,
          type: 'Appointment',
          relatedId: getApptId(appt) || null,
          isRead: false,
        }),
      }).catch(() => null);
    },
    [activeUserId, activeUserName, apiUrl, buildHeaders]
  );

  const handleDeclineAppointment = async (appt) => {
    const apptId = getApptId(appt);
    if (!apptId) return;

    try {
      setActionId(apptId);
      declinedIdsRef.current.add(apptId);

      setAppointments((prev) =>
        prev.filter((item) => getApptId(item) !== apptId)
      );

      if (typeof onAppointmentDeclined === 'function') {
        onAppointmentDeclined(apptId, appt);
      }

      await notifyDonorOfDecline(appt);

      const deleteRes = await fetch(
        `${apiUrl}/appointments/${encodeURIComponent(apptId)}`,
        {
          method: 'DELETE',
          headers: buildHeaders(),
        }
      ).catch(() => null);

      if (!deleteRes || !deleteRes.ok) {
        await fetch(
          `${apiUrl}/appointments/${encodeURIComponent(apptId)}/cancel`,
          {
            method: 'PATCH',
            headers: buildHeaders(),
            body: JSON.stringify({
              status: 'Declined',
              removedByRequester: true,
              actorId: activeUserId,
              actorRole: normalizedRole,
            }),
          }
        ).catch(() => null);
      }
    } finally {
      setActionId('');
    }
  };

  const handleStatusTransition = async (
    appt,
    nextStatus,
    endpointSuffix = ''
  ) => {
    const apptId = getApptId(appt);
    if (!apptId) return;

    try {
      setActionId(apptId);
      const targetUrl = endpointSuffix
        ? `${apiUrl}/appointments/${apptId}/${endpointSuffix}`
        : `${apiUrl}/appointments/${apptId}`;

      await fetch(targetUrl, {
        method: 'PATCH',
        headers: buildHeaders(),
        body: JSON.stringify({
          status: nextStatus,
          adminConfirmationStatus:
            nextStatus === 'Pending Admin' ? 'pending' : undefined,
          actorId: activeUserId,
          actorRole: normalizedRole,
        }),
      }).catch(() => null);

      setAppointments((prev) =>
        prev.map((item) => {
          const itemId = getApptId(item);
          if (itemId === apptId) {
            return {
              ...item,
              status: nextStatus,
              adminConfirmationStatus:
                nextStatus === 'Pending Admin'
                  ? 'pending'
                  : item?.adminConfirmationStatus,
            };
          }
          const sameRequest =
            appt?.bloodRequestId &&
            item?.bloodRequestId &&
            String(item.bloodRequestId) === String(appt.bloodRequestId);
          if (
            normalizedRole === 'requester' &&
            nextStatus === 'Pending Admin' &&
            sameRequest &&
            String(item?.status || '').toLowerCase() === 'pending'
          ) {
            return { ...item, status: 'Cancelled' };
          }
          return item;
        })
      );

      if (normalizedRole === 'requester' && nextStatus === 'Pending Admin') {
        Alert.alert(
          'Sent to Admin',
          `${
            appt?.donorName || 'Selected donor'
          } is now marked Pending Admin for admin confirmation.`
        );
      }
    } finally {
      setActionId('');
    }
  };

  const filteredAppointments = useMemo(() => {
    const list = filterOutDeclined(appointments);
    if (statusFilter === 'All') return list;
    return list.filter(
      (appt) =>
        String(appt?.status || 'Pending').toLowerCase() ===
        statusFilter.toLowerCase()
    );
  }, [appointments, statusFilter, filterOutDeclined]);

  const handleBackPress = () => {
    if (onBack) {
      onBack();
      return;
    }
    if (navigation?.goBack) {
      navigation.goBack();
    }
  };

  // Automatically avoid nested vertical ScrollView + double horizontal padding when inside a dashboard ScrollView
  const isEmbedded = Boolean(embedded || typeof onRefresh === 'function');

  const innerContent = (
    <View style={isEmbedded ? styles.embeddedContent : styles.content}>
      <View style={styles.topHeader}>
        <View style={styles.titleRow}>
          {(onBack || navigation?.canGoBack?.()) && (
            <TouchableOpacity
              style={styles.backButton}
              onPress={handleBackPress}
            >
              <Ionicons name="arrow-back" size={20} color="#222222" />
            </TouchableOpacity>
          )}
          <View style={{ flex: 1 }}>
            <Text style={styles.pageTitle}>My Appointments</Text>
            <Text style={styles.pageSubtitle} numberOfLines={2}>
              Donation queue, approvals, and scheduled-day GPS
            </Text>
          </View>
        </View>

        <TouchableOpacity
          style={styles.refreshBtn}
          onPress={fetchAppointments}
        >
          <Text style={styles.refreshText}>Refresh</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterChipsRow}
      >
        {APPOINTMENT_STATUS_FILTERS.map((statusOption) => {
          const isActive = statusFilter === statusOption;
          return (
            <TouchableOpacity
              key={statusOption}
              style={[
                styles.filterChip,
                isActive && styles.filterChipActive,
              ]}
              onPress={() => setStatusFilter(statusOption)}
            >
              <Text
                style={[
                  styles.filterChipText,
                  isActive && styles.filterChipTextActive,
                ]}
              >
                {statusOption}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {loading ? (
        <ActivityIndicator
          size="large"
          color="#C62828"
          style={{ marginVertical: 24 }}
        />
      ) : filteredAppointments.length === 0 ? (
        <View style={styles.emptyCard}>
          <Ionicons name="calendar-outline" size={28} color="#C62828" />
          <Text style={styles.emptyTitle}>No appointments found</Text>
          <Text style={styles.emptySubtitle}>
            No {statusFilter === 'All' ? '' : `${statusFilter.toLowerCase()} `}
            scheduled blood donation visits yet.
          </Text>
        </View>
      ) : (
        filteredAppointments.map((appt, index) => {
          const apptId = getApptId(appt) || String(index);
          const reqObj =
            appt?.bloodRequest && typeof appt.bloodRequest === 'object'
              ? appt.bloodRequest
              : {};
          const bloodType = reqObj?.bloodType || appt?.bloodType || 'Blood';
          const patientName =
            reqObj?.patientName ||
            appt?.patientName ||
            'Donation Appointment';
          const donorName = appt?.donorName || appt?.donor?.fullName || '';
          const hospitalName =
            reqObj?.hospitalName || appt?.hospitalName || '';
          const location =
            appt?.location || reqObj?.location || 'Location TBA';
          const unitsNeeded =
            reqObj?.unitsNeeded ?? appt?.unitsNeeded ?? null;
          const contactNumber =
            reqObj?.contactNumber || appt?.contactNumber || '';
          const preferredTime =
            appt?.preferredTime ||
            appt?.timeSlot ||
            appt?.appointmentTime ||
            '';
          const notes = appt?.notes || '';
          const statusText = appt?.status || 'Pending';
          const normalizedStatus = String(statusText).toLowerCase();

          const gate = getAppointmentWindowGate(appt, nowMs);
          const donorLoc = appt?.donorLocation || null;
          const requesterLoc = appt?.requesterLocation || null;

          return (
            <View key={apptId} style={styles.appointmentCard}>
              <View style={styles.cardHeader}>
                <View style={styles.bloodTypeBadge}>
                  <Text style={styles.bloodTypeText}>{bloodType}</Text>
                </View>

                <View style={styles.statusBadge}>
                  <Text style={styles.statusText}>{statusText}</Text>
                </View>
              </View>

              <Text style={styles.patientName}>{patientName}</Text>

              {donorName ? (
                <View style={styles.detailRow}>
                  <Ionicons name="person-outline" size={15} color="#C62828" />
                  <Text style={styles.detailText}>Donor: {donorName}</Text>
                </View>
              ) : null}

              <View style={styles.detailRow}>
                <Ionicons name="business-outline" size={15} color="#777777" />
                <Text style={styles.detailText}>
                  {hospitalName ? `${hospitalName} (${location})` : location}
                </Text>
              </View>

              <View style={styles.detailRow}>
                <Ionicons name="calendar-outline" size={15} color="#C62828" />
                <Text style={styles.detailText}>
                  {safeDateString(appt?.appointmentDate)}
                  {preferredTime ? ` • ${preferredTime}` : ''}
                </Text>
              </View>

              {unitsNeeded !== null && unitsNeeded !== undefined ? (
                <View style={styles.detailRow}>
                  <Ionicons name="water-outline" size={15} color="#C62828" />
                  <Text style={styles.detailText}>
                    {unitsNeeded}{' '}
                    {Number(unitsNeeded) === 1 ? 'unit' : 'units'} needed
                  </Text>
                </View>
              ) : null}

              {notes ? (
                <View style={styles.detailRow}>
                  <Ionicons
                    name="document-text-outline"
                    size={15}
                    color="#777777"
                  />
                  <Text style={styles.detailText}>Notes: {notes}</Text>
                </View>
              ) : null}

              <View style={styles.gpsBox}>
                <View style={styles.gpsHeaderRow}>
                  <View style={styles.gpsTitleRow}>
                    <Ionicons
                      name="navigate-outline"
                      size={15}
                      color={gate.isLive ? '#2E7D32' : '#777777'}
                    />
                    <Text style={styles.gpsTitle}>Live GPS Tracking</Text>
                  </View>
                  <Text
                    style={[
                      styles.gpsBadgeText,
                      gate.isLive
                        ? styles.gpsActiveBadge
                        : styles.gpsLockedBadge,
                    ]}
                  >
                    {gate.badge}
                  </Text>
                </View>

                {gate.isLive ? (
                  <>
                    <Text style={styles.gpsCoordLine}>
                      Donor: {formatCoords(donorLoc)}
                      {donorLoc?.updatedAt ? ` (${donorLoc.updatedAt})` : ''}
                    </Text>
                    <Text style={styles.gpsCoordLine}>
                      Requester: {formatCoords(requesterLoc)}
                      {requesterLoc?.updatedAt
                        ? ` (${requesterLoc.updatedAt})`
                        : ''}
                    </Text>
                    <View style={styles.sharingIndicatorBanner}>
                      <View style={styles.sharingDot} />
                      <Text style={styles.sharingIndicatorText}>
                        {gate.note}
                      </Text>
                    </View>
                  </>
                ) : (
                  <Text style={styles.gpsLockedNote}>{gate.note}</Text>
                )}
              </View>

              {normalizedRole === 'requester' &&
                normalizedStatus === 'pending' && (
                  <View style={styles.actionRow}>
                    <TouchableOpacity
                      style={styles.confirmActionBtn}
                      disabled={actionId === apptId}
                      onPress={() =>
                        handleStatusTransition(
                          appt,
                          'Pending Admin',
                          'requester-confirm'
                        )
                      }
                    >
                      <Text style={styles.confirmActionText}>
                        Select Donor (Send to Admin)
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.cancelActionBtn}
                      disabled={actionId === apptId}
                      onPress={() => handleDeclineAppointment(appt)}
                    >
                      <Text style={styles.cancelActionText}>Decline</Text>
                    </TouchableOpacity>
                  </View>
                )}

              {normalizedRole === 'admin' &&
                (normalizedStatus === 'pending admin' ||
                  normalizedStatus === 'pending') && (
                  <View style={styles.actionRow}>
                    <TouchableOpacity
                      style={styles.confirmActionBtn}
                      disabled={actionId === apptId}
                      onPress={() =>
                        handleStatusTransition(
                          appt,
                          'Confirmed',
                          'admin-confirm'
                        )
                      }
                    >
                      <Text style={styles.confirmActionText}>
                        Confirm Appointment
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}

              {contactNumber ? (
                <View style={styles.cardFooter}>
                  <Text style={styles.contactText}>
                    Contact: {contactNumber}
                  </Text>
                </View>
              ) : null}
            </View>
          );
        })
      )}
    </View>
  );

  if (isEmbedded) {
    return <View style={styles.embeddedContainer}>{innerContent}</View>;
  }

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
      >
        {innerContent}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F7F8FA',
  },
  embeddedContainer: {
    width: '100%',
  },
  scrollView: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 32,
  },
  embeddedContent: {
    paddingTop: 4,
    paddingBottom: 16,
  },
  topHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    marginBottom: 14,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#EEEEEE',
    justifyContent: 'center',
    alignItems: 'center',
  },
  pageTitle: {
    fontSize: 19,
    fontWeight: 'bold',
    color: '#222222',
  },
  pageSubtitle: {
    fontSize: 12,
    color: '#777777',
    marginTop: 2,
  },
  refreshBtn: {
    paddingVertical: 6,
    paddingHorizontal: 8,
  },
  refreshText: {
    color: '#C62828',
    fontSize: 12,
    fontWeight: 'bold',
  },
  filterChipsRow: {
    gap: 8,
    paddingBottom: 12,
  },
  filterChip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  filterChipActive: {
    backgroundColor: '#C62828',
    borderColor: '#C62828',
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#444444',
  },
  filterChipTextActive: {
    color: '#FFFFFF',
  },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#EEEEEE',
    gap: 6,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: 'bold',
    color: '#222222',
    marginTop: 4,
  },
  emptySubtitle: {
    fontSize: 12,
    color: '#777777',
    textAlign: 'center',
  },
  appointmentCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 15,
    marginBottom: 13,
    borderWidth: 1,
    borderColor: '#EEEEEE',
    elevation: 1,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  bloodTypeBadge: {
    backgroundColor: '#FCE4E4',
    paddingHorizontal: 12,
    paddingVertical: 6,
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
    paddingVertical: 5,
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
    alignItems: 'flex-start',
    marginBottom: 7,
  },
  detailText: {
    fontSize: 12,
    color: '#777777',
    marginLeft: 8,
    flex: 1,
    lineHeight: 17,
  },
  gpsBox: {
    marginTop: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    gap: 4,
  },
  gpsHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  gpsTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  gpsTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#222222',
  },
  gpsBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  gpsActiveBadge: {
    backgroundColor: '#E8F5E9',
    color: '#2E7D32',
  },
  gpsLockedBadge: {
    backgroundColor: '#F1F5F9',
    color: '#64748B',
  },
  gpsCoordLine: {
    fontSize: 11,
    color: '#374151',
  },
  gpsLockedNote: {
    fontSize: 11,
    color: '#6B7280',
  },
  sharingIndicatorBanner: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: '#E8F5E9',
    borderWidth: 1,
    borderColor: '#C8E6C9',
    borderRadius: 8,
    paddingVertical: 7,
    paddingHorizontal: 10,
  },
  sharingDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#2E7D32',
  },
  sharingIndicatorText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#2E7D32',
  },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },
  confirmActionBtn: {
    flexGrow: 1,
    minWidth: 170,
    backgroundColor: '#C62828',
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  confirmActionText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  cancelActionBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#F3F4F6',
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cancelActionText: {
    color: '#374151',
    fontSize: 12,
    fontWeight: '600',
  },
  cardFooter: {
    borderTopWidth: 1,
    borderTopColor: '#F0F0F0',
    marginTop: 8,
    paddingTop: 10,
  },
  contactText: {
    fontSize: 11,
    color: '#555555',
  },
});