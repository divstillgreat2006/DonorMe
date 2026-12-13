import React, { useState, useMemo, useEffect } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

const FALLBACK_API_URL = 'http://192.168.68.111:5000/api/v1';
const APPOINTMENT_STATUS_FILTERS = [
  'All',
  'Pending',
  'Confirmed',
  'Completed',
  'Cancelled',
];

const safeDateString = (rawDate) => {
  if (!rawDate) return 'Date to be confirmed';
  try {
    const parsed = new Date(rawDate);
    if (Number.isNaN(parsed.getTime())) return String(rawDate);
    return parsed.toDateString();
  } catch {
    return String(rawDate);
  }
};

export default function AppointmentScreen({
  appointments: initialAppointments = [],
  currentUser,
  user,
  token = '',
  apiUrl = FALLBACK_API_URL,
  onRefresh,
  onBack,
  navigation,
}) {
  const activeUser = currentUser || user || {};
  const activeUserId = activeUser?.id || activeUser?._id || '';

  const [appointments, setAppointments] = useState(
    Array.isArray(initialAppointments) ? initialAppointments : []
  );
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState('All');

  useEffect(() => {
    setAppointments(
      Array.isArray(initialAppointments) ? initialAppointments : []
    );
  }, [initialAppointments]);

  const fetchAppointments = async () => {
    if (onRefresh) {
      await onRefresh();
      return;
    }

    if (!activeUserId) return;
    try {
      setLoading(true);
      const headers = { 'Content-Type': 'application/json' };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }

      const response = await fetch(
        `${apiUrl}/appointments?userId=${activeUserId}`,
        { headers }
      );
      const data = await response.json();
      if (response.ok && Array.isArray(data.appointments)) {
        setAppointments(data.appointments);
      }
    } catch (error) {
      console.error('Error fetching appointments:', error);
    } finally {
      setLoading(false);
    }
  };

  const filteredAppointments = useMemo(() => {
    const list = Array.isArray(appointments) ? appointments : [];
    if (statusFilter === 'All') return list;
    return list.filter(
      (appt) =>
        String(appt?.status || '').toLowerCase() === statusFilter.toLowerCase()
    );
  }, [appointments, statusFilter]);

  const handleBackPress = () => {
    if (onBack) {
      onBack();
      return;
    }
    if (navigation?.goBack) {
      navigation.goBack();
    }
  };

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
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
              <Text style={styles.pageSubtitle}>
                Scheduled blood donation visits and details
              </Text>
            </View>
          </View>

          <TouchableOpacity onPress={fetchAppointments}>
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
            const reqObj =
              appt?.bloodRequest && typeof appt.bloodRequest === 'object'
                ? appt.bloodRequest
                : {};
            const bloodType = reqObj?.bloodType || appt?.bloodType || 'Blood';
            const patientName =
              reqObj?.patientName ||
              appt?.patientName ||
              'Donation Appointment';
            const hospitalName =
              reqObj?.hospitalName || appt?.hospitalName || '';
            const location =
              appt?.location || reqObj?.location || 'Location TBA';
            const unitsNeeded =
              reqObj?.unitsNeeded ?? appt?.unitsNeeded ?? null;
            const contactNumber =
              reqObj?.contactNumber || appt?.contactNumber || '';
            const preferredTime =
              appt?.preferredTime || appt?.timeSlot || appt?.appointmentTime || '';
            const notes = appt?.notes || '';

            return (
              <View
                key={String(appt?._id || appt?.id || index)}
                style={styles.appointmentCard}
              >
                <View style={styles.cardHeader}>
                  <View style={styles.bloodTypeBadge}>
                    <Text style={styles.bloodTypeText}>{bloodType}</Text>
                  </View>

                  <View style={styles.statusBadge}>
                    <Text style={styles.statusText}>
                      {appt?.status || 'Pending'}
                    </Text>
                  </View>
                </View>

                <Text style={styles.patientName}>{patientName}</Text>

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
      </ScrollView>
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
    paddingBottom: 32,
  },
  topHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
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
    fontSize: 20,
    fontWeight: 'bold',
    color: '#222222',
  },
  pageSubtitle: {
    fontSize: 12,
    color: '#777777',
    marginTop: 2,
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
    paddingVertical: 6,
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
    marginTop: 8,
    paddingTop: 10,
  },
  contactText: {
    fontSize: 11,
    color: '#555555',
  },
});