import React from 'react';
import { StyleSheet, Text, View, TouchableOpacity, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

const NOTIF_FILTERS = ['All', 'Requests', 'Comments', 'Messages'];

export default function RequesterNotificationsTab({
  notifFilter,
  onSelectNotifFilter,
  filteredNotifications,
  onSyncNow,
  onMarkAllRead,
  onPressNotification,
}) {
  return (
    <View style={styles.notificationsPageWrap}>
      <View style={styles.notifHeaderCard}>
        <View style={styles.notifHeaderTop}>
          <View>
            <Text style={styles.pageTitle}>Notifications</Text>
            <Text style={styles.pageSubtitle}>
              Real-time alerts for new requests, comments, and direct messages.
            </Text>
          </View>
          <View style={styles.livePill}>
            <View style={styles.liveDot} />
            <Text style={styles.livePillText}>Live</Text>
          </View>
        </View>

        <View style={styles.notifActionRow}>
          <TouchableOpacity style={styles.notifSecondaryBtn} onPress={onSyncNow}>
            <Ionicons name="refresh-outline" size={15} color="#C62828" />
            <Text style={styles.notifSecondaryBtnText}>Sync Now</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.notifSecondaryBtn}
            onPress={onMarkAllRead}
          >
            <Ionicons
              name="checkmark-done-outline"
              size={15}
              color="#2E7D32"
            />
            <Text
              style={[styles.notifSecondaryBtnText, { color: '#2E7D32' }]}
            >
              Mark All Read
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterRow}
      >
        {NOTIF_FILTERS.map((f) => {
          const active = notifFilter === f;
          return (
            <TouchableOpacity
              key={f}
              style={[styles.filterChip, active && styles.filterChipActive]}
              onPress={() => onSelectNotifFilter(f)}
            >
              <Text
                style={[
                  styles.filterChipText,
                  active && styles.filterChipTextActive,
                ]}
              >
                {f}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {filteredNotifications.length === 0 ? (
        <View style={styles.emptyCard}>
          <Ionicons
            name="notifications-off-outline"
            size={30}
            color="#999999"
          />
          <Text style={styles.emptyTitle}>No notifications here</Text>
          <Text style={styles.emptyDesc}>
            New blood requests, comments, and messages will appear here in real
            time.
          </Text>
        </View>
      ) : (
        filteredNotifications.map((notif) => {
          const iconName =
            notif.type === 'Messages'
              ? 'chatbubble-ellipses-outline'
              : notif.type === 'Comments'
              ? 'chatbubble-outline'
              : 'water-outline';

          return (
            <TouchableOpacity
              key={notif.id}
              style={[
                styles.notifFeedCard,
                notif.unread && styles.notifFeedCardUnread,
              ]}
              activeOpacity={0.8}
              onPress={() => onPressNotification(notif)}
            >
              <View style={styles.notifIconCircle}>
                <Ionicons name={iconName} size={18} color="#C62828" />
              </View>
              <View style={styles.notifFeedContent}>
                <View style={styles.notifFeedTop}>
                  <Text style={styles.notifFeedTitle}>{notif.title}</Text>
                  <Text style={styles.notifFeedTime}>{notif.time}</Text>
                </View>
                <Text style={styles.notifFeedBody}>{notif.body}</Text>
                <Text style={styles.notifFeedTag}>{notif.type}</Text>
              </View>
            </TouchableOpacity>
          );
        })
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  notificationsPageWrap: {
    gap: 12,
  },
  notifHeaderCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 16,
    gap: 12,
  },
  notifHeaderTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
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
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#E8F5E9',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 20,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#2E7D32',
  },
  livePillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#2E7D32',
  },
  notifActionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  notifSecondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 10,
    paddingVertical: 9,
  },
  notifSecondaryBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#C62828',
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 2,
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
  notifFeedCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 13,
  },
  notifFeedCardUnread: {
    borderColor: '#FCA5A5',
    backgroundColor: '#FFFDFD',
  },
  notifIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FCE4E4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  notifFeedContent: {
    flex: 1,
    gap: 3,
  },
  notifFeedTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  notifFeedTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#111827',
    flex: 1,
  },
  notifFeedTime: {
    fontSize: 11,
    color: '#6B7280',
  },
  notifFeedBody: {
    fontSize: 12,
    color: '#374151',
    lineHeight: 17,
  },
  notifFeedTag: {
    fontSize: 10,
    fontWeight: '700',
    color: '#C62828',
    marginTop: 2,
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