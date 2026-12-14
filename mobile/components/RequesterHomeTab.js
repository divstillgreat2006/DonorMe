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

export default function RequesterHomeTab({
  currentUserName,
  stats,
  statusFilter,
  onSelectStatusFilter,
  filteredRequests,
  loading,
  searchQuery,
  refreshing = false,
  onRefreshRequests,
  onCreateRequestPress,
  renderCardProps,
}) {
  return (
    <>
      <View style={styles.heroCard}>
        <Text style={styles.greeting}>Hello, {currentUserName}!</Text>
        <Text style={styles.heroSubtitle}>
          Need blood urgently? Create a request and monitor active donor
          responses.
        </Text>

        <TouchableOpacity
          style={styles.createBtn}
          activeOpacity={0.85}
          onPress={onCreateRequestPress}
        >
          <Ionicons name="add-circle-outline" size={19} color="#C62828" />
          <Text style={styles.createBtnText}>Create Blood Request</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.statsRow}>
        <View style={styles.statCard}>
          <Text style={styles.statNumber}>{stats.total}</Text>
          <Text style={styles.statLabel}>Total</Text>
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
        <Text style={styles.sectionTitle}>Recent Blood Requests</Text>

        <View style={styles.sectionRightGroup}>
          <Text style={styles.countText}>
            {filteredRequests.length}{' '}
            {filteredRequests.length === 1 ? 'result' : 'results'}
          </Text>

          {typeof onRefreshRequests === 'function' && (
            <TouchableOpacity
              style={styles.refreshBtn}
              activeOpacity={0.75}
              disabled={refreshing}
              onPress={onRefreshRequests}
            >
              <Ionicons
                name={refreshing ? 'sync' : 'refresh-outline'}
                size={15}
                color="#C62828"
              />
              <Text style={styles.refreshBtnText}>
                {refreshing ? 'Syncing...' : 'Refresh'}
              </Text>
            </TouchableOpacity>
          )}
        </View>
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
          <Text style={styles.emptyTitle}>No blood requests found</Text>
          <Text style={styles.emptyDesc}>
            {searchQuery.trim() || statusFilter !== 'All'
              ? 'Try adjusting your search keyword or status filter.'
              : 'Tap Create Blood Request above to publish your first post.'}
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
  heroCard: {
    backgroundColor: '#B71C1C',
    borderRadius: 16,
    padding: 18,
    marginBottom: 14,
  },
  greeting: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 6,
  },
  heroSubtitle: {
    color: '#FFECEC',
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 14,
  },
  createBtn: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    paddingVertical: 11,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  createBtnText: {
    color: '#C62828',
    fontWeight: 'bold',
    fontSize: 14,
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
  sectionRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  countText: {
    fontSize: 12,
    color: '#777777',
  },
  refreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FCE4E4',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
  },
  refreshBtnText: {
    color: '#C62828',
    fontSize: 11,
    fontWeight: 'bold',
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