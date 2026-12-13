import { useState, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ScrollView,
  Pressable,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';

export default function LandingScreen({
  onGetStarted,
  onLogin,
  adminUnlocked = false,
  onUnlockAdmin,
}) {
  const [tapCount, setTapCount] = useState(0);
  const resetTimerRef = useRef(null);

  const handleSecretLogoTap = () => {
    if (adminUnlocked) return;

    if (resetTimerRef.current) {
      clearTimeout(resetTimerRef.current);
    }

    const nextCount = tapCount + 1;
    if (nextCount >= 5) {
      setTapCount(0);
      if (typeof onUnlockAdmin === 'function') {
        onUnlockAdmin();
      }
      return;
    }

    setTapCount(nextCount);
    resetTimerRef.current = setTimeout(() => {
      setTapCount(0);
    }, 2000);
  };

  return (
    <View style={styles.container}>
      <StatusBar style="dark" />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <Pressable style={styles.heroBadge} onPress={handleSecretLogoTap}>
          <Text style={styles.heroIcon}>🩸</Text>
          <Text style={styles.brandName}>DonorMe</Text>
        </Pressable>

        {adminUnlocked && (
          <View style={styles.adminUnlockedBadge}>
            <Ionicons name="shield-checkmark" size={14} color="#C62828" />
            <Text style={styles.adminUnlockedText}>
              Admin registration unlocked
            </Text>
          </View>
        )}

        <View style={styles.heroCard}>
          <Text style={styles.heroTitle}>Every drop can save a life.</Text>
          <Text style={styles.heroSubtitle}>
            Connect blood donors and requesters quickly, manage urgent requests,
            and coordinate donation schedules in one place.
          </Text>
        </View>

        <View style={styles.featureList}>
          <View style={styles.featureItem}>
            <Ionicons name="flash-outline" size={22} color="#C62828" />
            <View style={styles.featureTextWrap}>
              <Text style={styles.featureTitle}>Fast Blood Requests</Text>
              <Text style={styles.featureDesc}>
                Post urgent blood requirements with blood type, units, and
                hospital details.
              </Text>
            </View>
          </View>

          <View style={styles.featureItem}>
            <Ionicons name="heart-outline" size={22} color="#C62828" />
            <View style={styles.featureTextWrap}>
              <Text style={styles.featureTitle}>Compatible Donor Matching</Text>
              <Text style={styles.featureDesc}>
                Help donors find active needs that match their blood group and
                availability.
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.actions}>
          <TouchableOpacity
            style={styles.primaryButton}
            activeOpacity={0.85}
            onPress={onGetStarted}
          >
            <Text style={styles.primaryButtonText}>Create Account</Text>
            <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.secondaryButton}
            activeOpacity={0.85}
            onPress={onLogin}
          >
            <Text style={styles.secondaryButtonText}>
              Already have an account? Log In
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 32,
  },
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 14,
    paddingVertical: 6,
  },
  heroIcon: {
    fontSize: 30,
  },
  brandName: {
    fontSize: 34,
    fontWeight: 'bold',
    color: '#C62828',
  },
  adminUnlockedBadge: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FCE4E4',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 20,
    marginBottom: 16,
  },
  adminUnlockedText: {
    color: '#C62828',
    fontSize: 12,
    fontWeight: '600',
  },
  heroCard: {
    backgroundColor: '#B71C1C',
    borderRadius: 18,
    padding: 22,
    marginBottom: 22,
  },
  heroTitle: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  heroSubtitle: {
    color: '#FFECEC',
    fontSize: 14,
    lineHeight: 20,
  },
  featureList: {
    gap: 12,
    marginBottom: 28,
  },
  featureItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    padding: 14,
  },
  featureTextWrap: {
    flex: 1,
  },
  featureTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#1E293B',
    marginBottom: 3,
  },
  featureDesc: {
    fontSize: 12,
    color: '#64748B',
    lineHeight: 17,
  },
  actions: {
    gap: 12,
  },
  primaryButton: {
    height: 52,
    backgroundColor: '#C62828',
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: 'bold',
  },
  secondaryButton: {
    height: 50,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  secondaryButtonText: {
    color: '#C62828',
    fontSize: 14,
    fontWeight: '600',
  },
});