import React, { useMemo, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

const DONATION_STATUS_FILTERS = [
  'All',
  'Pending',
  'Confirmed',
  'Completed',
  'Cancelled',
];

const formatSafeDate = (rawDate) => {
  if (!rawDate) return 'Date to be confirmed';
  const parsed = new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) return String(rawDate);
  return parsed.toDateString();
};

export default function DonorMyDonationsTab({
  appointments = [],
  loading = false,
  onRefresh,
  onOpenAppointmentsTab,
}) {
  const [statusFilter, setStatusFilter] = useState('All');

  const list = useMemo(
    () => (Array.isArray(appointments) ? appointments : []),
    [appointments]
  );

  const stats = useMemo(() => {
    const total = list.length;
    const upcoming = list.filter((item) => {
      const st = String(item?.status || 'Pending').toLowerCase();
      return st === 'pending' || st === 'confirmed';
    }).length;
    const completed = list.filter(
      (item) => String(item?.status || '').toLowerCase() === 'completed'
    ).length;

    return { total, upcoming, completed };
  }, [list]);

  const filteredDonations = useMemo(() => {
    if (statusFilter === 'All') return list;
    return list.filter(
      (item) =>
        String(item?.status || 'Pending').toLowerCase() ===
        statusFilter.toLowerCase()
    );
  }, [list, statusFilter]);

  return (
    <>
      <View style={styles.myDonationsHeader}>
        <View style={styles.headerTopRow}>
          <Text style={styles.pageTitle}>My Blood Donations</Text>
          {typeof onRefresh === 'function' && (
            <TouchableOpacity onPress={onRefresh}>
              <Text style={styles.refreshText}>Refresh</Text>
            </TouchableOpacity>
          )}
        </View>
        <Text style={styles.pageSubtitle}>
          Track and review all your scheduled, confirmed, and completed blood
          donation commitments.
        </Text>
      </View>

      <View style={styles.statsRow}>
        <View style={styles.statCard}>
          <Text style={styles.statNumber}>{stats.total}</Text>
          <Text style={styles.statLabel}>Total Donations</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={[styles.statNumber, { color: '#EF6C00' }]}>
            {stats.upcoming}
          </Text>
          <Text style={styles.statLabel}>Upcoming</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={[styles.statNumber, { color: '#2E7D32' }]}>
            {stats.completed}
          </Text>
          <Text style={styles.statLabel}>Completed</Text>
        </View>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterRow}
      >
        {DONATION_STATUS_FILTERS.map((statusOption) => {
          const isSelected = statusFilter === statusOption;
          return (
            <TouchableOpacity
              key={statusOption}
              style={[
                styles.filterChip,
                isSelected && styles.filterChipActive,
              ]}
              onPress={() => setStatusFilter(statusOption)}
            >
              <Text
                style={[
                  styles.filterChipText,
                  isSelected && styles.filterChipTextActive,
                ]}
              >
                {statusOption}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <View style={styles.sectionHeaderRow}>
        <Text style={styles.sectionTitle}>Donation History</Text>
        <Text style={styles.countText}>
          {filteredDonations.length}{' '}
          {filteredDonations.length === 1 ? 'record' : 'records'}
        </Text>
      </View>

      {loading ? (
        <ActivityIndicator
          size="large"
          color="#C62828"
          style={{ marginTop: 24 }}
        />
      ) : filteredDonations.length === 0 ? (
        <View style={styles.emptyCard}>
          <Ionicons name="heart-outline" size={30} color="#999999" />
          <Text style={styles.emptyTitle}>No donation records yet</Text>
          <Text style={styles.emptyDesc}>
            {statusFilter !== 'All'
              ? 'Try selecting a different donation status filter above.'
              : 'Respond to an active blood request on the Home page to schedule your first donation.'}
          </Text>
          {typeof onOpenAppointmentsTab === 'function' && (
            <TouchableOpacity
              style={styles.appointmentsBtn}
              onPress={onOpenAppointmentsTab}
            >
              <Text style={styles.appointmentsBtnText}>
                Open Appointments
              </Text>
            </TouchableOpacity>
          )}
        </View>
      ) : (
        filteredDonations.map((item, index) => {
          const reqObj =
            item?.bloodRequest && typeof item.bloodRequest === 'object'
              ? item.bloodRequest
              : {};
          const bloodType = reqObj?.bloodType || item?.bloodType || 'Blood';
          const patientName =
            reqObj?.patientName || item?.patientName || 'Blood Donation';
          const hospitalName = reqObj?.hospitalName || item?.hospitalName || '';
          const location = item?.location || reqObj?.location || 'Location TBA';
          const unitsNeeded =
            reqObj?.unitsNeeded ?? item?.unitsNeeded ?? null;
          const status = item?.status || 'Pending';

          return (
            <View
              key={String(item?._id || item?.id || index)}
              style={styles.donationCard}
            >
              <View style={styles.cardHeader}>
                <View style={styles.bloodTypeBadge}>
                  <Text style={styles.bloodTypeText}>{bloodType}</Text>
                </View>

                <View style={styles.statusBadge}>
                  <Text style={styles.statusText}>{status}</Text>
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
                  {formatSafeDate(item?.appointmentDate)}
                </Text>
              </View>

              {unitsNeeded !== null && unitsNeeded !== undefined ? (
                <View style={styles.detailRow}>
                  <Ionicons name="water-outline" size={15} color="#C62828" />
                  <Text style={styles.detailText}>
                    {unitsNeeded}{' '}
                    {Number(unitsNeeded) === 1 ? 'unit' : 'units'} requested
                  </Text>
                </View>
              ) : null}

              {item?.notes ? (
                <View style={styles.cardFooter}>
                  <Text style={styles.notesText}>Notes: {item.notes}</Text>
                </View>
              ) : null}
            </View>
          );
        })
      )}
    </>
  );
}

const styles = StyleSheet.create({
  myDonationsHeader: {
    marginBottom: 14,
  },
  headerTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  pageTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#222222',
  },
  refreshText: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#C62828',
  },
  pageSubtitle: {
    fontSize: 13,
    color: '#666666',
    lineHeight: 18,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 14,
  },
  statCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#EEEEEE',
    paddingVertical: 12,
    alignItems: 'center',
  },
  statNumber: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#222222',
  },
  statLabel: {
    fontSize: 11,
    color: '#777777',
    marginTop: 2,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  filterChip: {
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DDDDDD',
  },
  filterChipActive: {
    backgroundColor: '#FCE4E4',
    borderColor: '#C62828',
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#555555',
  },
  filterChipTextActive: {
    color: '#C62828',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#222222',
  },
  countText: {
    fontSize: 12,
    color: '#777777',
  },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#EEEEEE',
    padding: 24,
    alignItems: 'center',
    gap: 6,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: 'bold',
    color: '#333333',
  },
  emptyDesc: {
    fontSize: 12,
    color: '#777777',
    textAlign: 'center',
  },
  appointmentsBtn: {
    marginTop: 8,
    backgroundColor: '#FCE4E4',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  appointmentsBtnText: {
    color: '#C62828',
    fontSize: 12,
    fontWeight: 'bold',
  },
  donationCard: {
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
  notesText: {
    fontSize: 11,
    color: '#555555',
  },
});