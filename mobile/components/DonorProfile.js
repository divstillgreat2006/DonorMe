import React from 'react';
import { StyleSheet, Text, View, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export default function DonorProfile({
  user,
  currentUser,
  onLogout,
}) {
  const activeUser = user || currentUser || {};
  const displayName = activeUser?.fullName || 'Blood Donor';

  return (
    <View style={styles.profileCard}>
      <View style={styles.profileAvatar}>
        <Ionicons name="person" size={34} color="#C62828" />
      </View>
      <Text style={styles.profileName}>{displayName}</Text>
      <Text style={styles.profileRole}>Blood Donor</Text>

      <View style={styles.infoRow}>
        <Text style={styles.infoLabel}>Email</Text>
        <Text style={styles.infoValue}>{activeUser?.email || 'N/A'}</Text>
      </View>

      <View style={styles.infoRow}>
        <Text style={styles.infoLabel}>Blood Type</Text>
        <Text style={styles.infoValue}>
          {activeUser?.bloodType || 'N/A'}
        </Text>
      </View>

      <View style={styles.infoRow}>
        <Text style={styles.infoLabel}>Phone Number</Text>
        <Text style={styles.infoValue}>
          {activeUser?.phoneNumber || 'N/A'}
        </Text>
      </View>

      <TouchableOpacity
        style={styles.logoutButton}
        activeOpacity={0.85}
        onPress={onLogout}
      >
        <Ionicons name="log-out-outline" size={19} color="#FFFFFF" />
        <Text style={styles.logoutButtonText}>Sign Out</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  profileCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#EEEEEE',
    padding: 20,
    alignItems: 'center',
  },
  profileAvatar: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#FCE4E4',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  profileName: {
    fontSize: 19,
    fontWeight: 'bold',
    color: '#222222',
  },
  profileRole: {
    fontSize: 13,
    color: '#C62828',
    fontWeight: '600',
    marginBottom: 18,
  },
  infoRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 11,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  infoLabel: {
    fontSize: 13,
    color: '#666666',
  },
  infoValue: {
    fontSize: 13,
    fontWeight: '600',
    color: '#222222',
  },
  logoutButton: {
    width: '100%',
    height: 48,
    backgroundColor: '#C62828',
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 20,
  },
  logoutButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: 'bold',
  },
});