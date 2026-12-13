import React from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import RequestPostCard from './RequestPostCard';

const STATUS_FILTERS = ['All', 'Active', 'Pending', 'Fulfilled', 'Cancelled'];

export default function RequesterMyRequestsTab({
  stats,
  statusFilter,
  onSelectStatusFilter,
  filteredRequests,
  loading,
  searchQuery,
  renderCardProps,
}) {
  return (
    <>
      <View style={styles.myRequestsHeader}>
        <Text style={styles.pageTitle}>My Posted Requests</Text>
        <Text style={styles.pageSubtitle}>
          View and manage your published blood donation posts. Tap the three-dot
          menu on any post to edit or update its status.
        </Text>
      </View>

      <View style={styles.statsRow}>
        <View style={styles.statCard}>
          <Text style={styles.statNumber}>{stats.total}</Text>
          <Text style={styles.statLabel}>Total Posts</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={[styles.statNumber, { color: '#2E7D32' }]}>
            {stats.active}
          </Text>
          <Text style={styles.statLabel}>Active</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={[styles.statNumber, { color: '#1565C0' }]}>
            {stats.fulfilled}
          </Text>
          <Text style={styles.statLabel}>Fulfilled</Text>
        </View>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterRow}
      >
        {STATUS_FILTERS.map((statusOption) => {
          const isSelected = statusFilter === statusOption;
          return (
            <TouchableOpacity
              key={statusOption}
              style={[
                styles.filterChip,
                isSelected && styles.filterChipActive,
              ]}
              onPress={() => onSelectStatusFilter(statusOption)}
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
        <Text style={styles.sectionTitle}>Created Requests</Text>
        <Text style={styles.countText}>
          {filteredRequests.length}{' '}
          {filteredRequests.length === 1 ? 'post' : 'posts'}
        </Text>
      </View>

      {loading ? (
        <ActivityIndicator
          size="large"
          color="#C62828"
          style={{ marginTop: 24 }}
        />
      ) : filteredRequests.length === 0 ? (
        <View style={styles.emptyCard}>
          <Ionicons name="document-text-outline" size={30} color="#999999" />
          <Text style={styles.emptyTitle}>No created requests yet</Text>
          <Text style={styles.emptyDesc}>
            {searchQuery.trim() || statusFilter !== 'All'
              ? 'Try adjusting your search keyword or status filter.'
              : 'Create a blood request from the Home page to see your posts here.'}
          </Text>
        </View>
      ) : (
        filteredRequests.map((item, index) => (
          <RequestPostCard
            key={String(item?._id || item?.id || index)}
            item={item}
            {...renderCardProps(item, index)}
          />
        ))
      )}
    </>
  );
}

const styles = StyleSheet.create({
  myRequestsHeader: {
    marginBottom: 14,
  },
  pageTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#222222',
    marginBottom: 4,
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
});