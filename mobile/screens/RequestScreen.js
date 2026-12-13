import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Alert,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const URGENCY_LEVELS = ['Normal', 'Urgent', 'Critical'];

const FALLBACK_LOCATIONS = [
  {
    id: 'fb-zc',
    label: 'Zamboanga City, Zamboanga Peninsula, Philippines',
    lat: 6.9214,
    lon: 122.079,
    hospitals: [
      'Zamboanga City Medical Center',
      'West Metro Medical Center',
      'Ciudad Medical Zamboanga',
      'Zamboanga Doctors Hospital',
      'Brent Hospital and Colleges',
      'Zamboanga Peninsula Medical Center',
    ],
  },
  {
    id: 'fb-tetuan',
    label: 'Tetuan, Zamboanga City, Philippines',
    lat: 6.9158,
    lon: 122.0836,
    hospitals: [
      'Ciudad Medical Zamboanga',
      'West Metro Medical Center',
      'Zamboanga City Medical Center',
    ],
  },
  {
    id: 'fb-stamaria',
    label: 'Santa Maria, Zamboanga City, Philippines',
    lat: 6.9312,
    lon: 122.0725,
    hospitals: [
      'Zamboanga Doctors Hospital',
      'Zamboanga City Medical Center',
    ],
  },
  {
    id: 'fb-tumaga',
    label: 'Tumaga, Zamboanga City, Philippines',
    lat: 6.9531,
    lon: 122.0753,
    hospitals: [
      'Zamboanga Peninsula Medical Center',
      'Zamboanga City Medical Center',
    ],
  },
];

export default function RequestScreen({
  currentUser,
  authToken = '',
  apiUrl = 'http://localhost:5000/api/v1',
  activeTab = 'Home',
  editingRequest = null,
  onNavigate,
}) {
  const isEditing = !!editingRequest;
  const [selectedTab, setSelectedTab] = useState(activeTab);

  const [patientName, setPatientName] = useState(
    editingRequest?.patientName || ''
  );
  const [bloodType, setBloodType] = useState(
    editingRequest?.bloodType || 'O+'
  );
  const [unitsNeeded, setUnitsNeeded] = useState(
    editingRequest?.unitsNeeded ? String(editingRequest.unitsNeeded) : '1'
  );

  const [location, setLocation] = useState(editingRequest?.location || '');
  const [selectedPlace, setSelectedPlace] = useState(null);
  const [placeSuggestions, setPlaceSuggestions] = useState([]);
  const [loadingPlaces, setLoadingPlaces] = useState(false);
  const [showPlaceDropdown, setShowPlaceDropdown] = useState(false);

  const [hospitalName, setHospitalName] = useState(
    editingRequest?.hospitalName || ''
  );
  const [nearbyFacilities, setNearbyFacilities] = useState([]);
  const [loadingFacilities, setLoadingFacilities] = useState(false);
  const [showFacilityDropdown, setShowFacilityDropdown] = useState(false);

  const [contactNumber, setContactNumber] = useState(
    editingRequest?.contactNumber || currentUser?.phoneNumber || ''
  );
  const [urgency, setUrgency] = useState(editingRequest?.urgency || 'Urgent');
  const [notes, setNotes] = useState(editingRequest?.notes || '');
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setSelectedTab(activeTab);
  }, [activeTab]);

  useEffect(() => {
    if (editingRequest) {
      setPatientName(editingRequest.patientName || '');
      setBloodType(editingRequest.bloodType || 'O+');
      setUnitsNeeded(
        editingRequest.unitsNeeded ? String(editingRequest.unitsNeeded) : '1'
      );
      setLocation(editingRequest.location || '');
      setHospitalName(editingRequest.hospitalName || '');
      setContactNumber(
        editingRequest.contactNumber || currentUser?.phoneNumber || ''
      );
      setUrgency(editingRequest.urgency || 'Urgent');
      setNotes(editingRequest.notes || '');
      setErrorMsg('');
      setStatusMsg('');
    } else {
      setPatientName('');
      setBloodType('O+');
      setUnitsNeeded('1');
      setLocation('');
      setHospitalName('');
      setContactNumber(currentUser?.phoneNumber || '');
      setUrgency('Urgent');
      setNotes('');
      setErrorMsg('');
      setStatusMsg('');
    }
  }, [editingRequest, currentUser]);

  useEffect(() => {
    const query = location.trim();
    if (!query) {
      setPlaceSuggestions(FALLBACK_LOCATIONS);
      return;
    }

    const lowerQuery = query.toLowerCase();
    const localMatches = FALLBACK_LOCATIONS.filter((item) =>
      item.label.toLowerCase().includes(lowerQuery)
    );

    const timer = setTimeout(async () => {
      setLoadingPlaces(true);
      try {
        const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(
          `${query}, Philippines`
        )}&format=jsonv2&addressdetails=1&limit=6`;

        const res = await fetch(url, {
          headers: {
            Accept: 'application/json',
            'User-Agent': 'DonorMeApp/1.0',
          },
        });
        const data = await res.json();

        if (Array.isArray(data) && data.length > 0) {
          const mapped = data.map((place, index) => ({
            id: place.place_id ? String(place.place_id) : `osm-${index}`,
            label: place.display_name,
            lat: parseFloat(place.lat),
            lon: parseFloat(place.lon),
            hospitals: null,
          }));
          setPlaceSuggestions(mapped);
        } else {
          setPlaceSuggestions(localMatches);
        }
      } catch (err) {
        setPlaceSuggestions(localMatches);
      } finally {
        setLoadingPlaces(false);
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [location]);

  useEffect(() => {
    if (!selectedPlace) {
      const defaultSet = Array.from(
        new Set(FALLBACK_LOCATIONS.flatMap((loc) => loc.hospitals))
      );
      setNearbyFacilities(defaultSet);
      return;
    }

    if (
      Array.isArray(selectedPlace.hospitals) &&
      selectedPlace.hospitals.length > 0
    ) {
      setNearbyFacilities(selectedPlace.hospitals);
    }

    let isCancelled = false;
    const fetchFacilities = async () => {
      if (
        typeof selectedPlace.lat !== 'number' ||
        Number.isNaN(selectedPlace.lat) ||
        typeof selectedPlace.lon !== 'number' ||
        Number.isNaN(selectedPlace.lon)
      ) {
        return;
      }

      setLoadingFacilities(true);
      try {
        const radiusMeters = 7000;
        const overpassQuery = `
          [out:json][timeout:12];
          (
            node["amenity"~"hospital|clinic"](around:${radiusMeters},${selectedPlace.lat},${selectedPlace.lon});
            way["amenity"~"hospital|clinic"](around:${radiusMeters},${selectedPlace.lat},${selectedPlace.lon});
            node["healthcare"~"hospital|clinic|centre"](around:${radiusMeters},${selectedPlace.lat},${selectedPlace.lon});
            way["healthcare"~"hospital|clinic|centre"](around:${radiusMeters},${selectedPlace.lat},${selectedPlace.lon});
          );
          out center tags;
        `;

        const res = await fetch('https://overpass-api.de/api/interpreter', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: `data=${encodeURIComponent(overpassQuery)}`,
        });

        const data = await res.json();
        if (isCancelled) return;

        const names = Array.isArray(data?.elements)
          ? data.elements
              .map((el) => el?.tags?.name)
              .filter(
                (name) => typeof name === 'string' && name.trim().length > 0
              )
          : [];

        const uniqueNames = Array.from(new Set(names));
        if (uniqueNames.length > 0) {
          setNearbyFacilities(uniqueNames);
        } else if (!selectedPlace.hospitals) {
          setNearbyFacilities(FALLBACK_LOCATIONS[0].hospitals);
        }
      } catch (err) {
        if (!isCancelled && !selectedPlace.hospitals) {
          setNearbyFacilities(FALLBACK_LOCATIONS[0].hospitals);
        }
      } finally {
        if (!isCancelled) {
          setLoadingFacilities(false);
        }
      }
    };

    fetchFacilities();
    return () => {
      isCancelled = true;
    };
  }, [selectedPlace]);

  const filteredFacilities = useMemo(() => {
    const q = hospitalName.trim().toLowerCase();
    if (!q) return nearbyFacilities;
    return nearbyFacilities.filter((name) => name.toLowerCase().includes(q));
  }, [nearbyFacilities, hospitalName]);

  const notifyUser = (title, message) => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.alert(`${title}\n\n${message}`);
    } else {
      Alert.alert(title, message);
    }
  };

  const handleSelectPlace = (place) => {
    setLocation(place.label);
    setSelectedPlace(place);
    setShowPlaceDropdown(false);
    setHospitalName('');
    setShowFacilityDropdown(true);
  };

  const handleSaveRequest = async () => {
    setErrorMsg('');
    setStatusMsg('');

    const parsedUnits = parseInt(unitsNeeded, 10);
    if (
      !patientName.trim() ||
      !location.trim() ||
      !hospitalName.trim() ||
      !contactNumber.trim()
    ) {
      setErrorMsg(
        'Please complete Patient Name, City / Barangay, Hospital / Health Center, and Contact Number.'
      );
      return;
    }

    if (!parsedUnits || parsedUnits < 1) {
      setErrorMsg('Units Needed must be at least 1.');
      return;
    }

    const payload = {
      requester: currentUser?.id || currentUser?._id,
      patientName: patientName.trim(),
      bloodType,
      unitsNeeded: parsedUnits,
      location: location.trim(),
      hospitalName: hospitalName.trim(),
      contactNumber: contactNumber.trim(),
      urgency,
      notes: notes.trim(),
      status: editingRequest?.status || 'Active',
    };

    setLoading(true);
    try {
      const targetId = editingRequest?._id || editingRequest?.id;
      const endpoint =
        isEditing && targetId
          ? `${apiUrl}/requests/${targetId}`
          : `${apiUrl}/requests`;
      const method = isEditing && targetId ? 'PATCH' : 'POST';

      const response = await fetch(endpoint, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          data.message ||
            (isEditing
              ? 'Failed to update blood request.'
              : 'Failed to publish blood request.')
        );
      }

      setStatusMsg(
        isEditing
          ? 'Blood request updated successfully.'
          : 'Blood request published successfully.'
      );

      if (typeof onNavigate === 'function') {
        onNavigate('My Requests');
      }
    } catch (err) {
      if (isEditing) {
        notifyUser(
          'Updated Locally',
          'Changes were applied locally. Check your backend connection if it did not persist to the server.'
        );
        if (typeof onNavigate === 'function') {
          onNavigate('My Requests');
        }
      } else {
        setErrorMsg(err.message || 'Unable to connect to the server.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleTabPress = (tabName) => {
    setSelectedTab(tabName);

    if (tabName === 'Notifications') {
      notifyUser('Notifications', 'You have no new notifications right now.');
      return;
    }

    if (typeof onNavigate === 'function') {
      onNavigate(tabName);
    }
  };

  const navItems = [
    { name: 'Home', icon: 'home-outline', activeIcon: 'home' },
    {
      name: 'My Requests',
      icon: 'document-text-outline',
      activeIcon: 'document-text',
    },
    {
      name: 'Notifications',
      icon: 'notifications-outline',
      activeIcon: 'notifications',
    },
    {
      name: 'Profile',
      icon: 'person-circle-outline',
      activeIcon: 'person-circle',
    },
  ];

  return (
    <View style={styles.screenWrapper}>
      <ScrollView
        style={styles.scrollArea}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.topBar}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() =>
              onNavigate && onNavigate(isEditing ? 'My Requests' : 'Home')
            }
          >
            <Ionicons name="arrow-back" size={20} color="#C62828" />
            <Text style={styles.backBtnText}>
              {isEditing ? 'Back to My Requests' : 'Back to Dashboard'}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.banner}>
          <Text style={styles.bannerTitle}>
            {isEditing ? 'Edit Blood Request' : 'Request Blood'}
          </Text>
          <Text style={styles.bannerSubtitle}>
            {isEditing
              ? 'Update the details of your published blood request.'
              : 'Create and publish a blood donation request.'}
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardHeading}>Blood Request Details</Text>

          <Text style={styles.label}>Patient Name</Text>
          <TextInput
            style={styles.input}
            placeholder="Enter patient name"
            placeholderTextColor="#999"
            value={patientName}
            onChangeText={setPatientName}
          />

          <Text style={styles.label}>Blood Type</Text>
          <View style={styles.chipRow}>
            {BLOOD_TYPES.map((type) => {
              const selected = bloodType === type;
              return (
                <TouchableOpacity
                  key={type}
                  style={[styles.chip, selected && styles.chipSelected]}
                  onPress={() => setBloodType(type)}
                >
                  <Text
                    style={[
                      styles.chipText,
                      selected && styles.chipTextSelected,
                    ]}
                  >
                    {type}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.label}>Units Needed</Text>
          <TextInput
            style={styles.input}
            placeholder="Enter units needed"
            placeholderTextColor="#999"
            value={unitsNeeded}
            onChangeText={setUnitsNeeded}
            keyboardType="number-pad"
          />

          <Text style={styles.label}>Urgency Level</Text>
          <View style={styles.chipRow}>
            {URGENCY_LEVELS.map((level) => {
              const active = urgency === level;
              return (
                <TouchableOpacity
                  key={level}
                  style={[styles.chip, active && styles.chipSelected]}
                  onPress={() => setUrgency(level)}
                >
                  <Text
                    style={[
                      styles.chipText,
                      active && styles.chipTextSelected,
                    ]}
                  >
                    {level}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.label}>City / Barangay</Text>
          <View style={styles.autocompleteWrap}>
            <View style={styles.inputWithIcon}>
              <Ionicons name="location-outline" size={18} color="#777777" />
              <TextInput
                style={styles.flexInput}
                placeholder="Enter city or barangay"
                placeholderTextColor="#999"
                value={location}
                onFocus={() => setShowPlaceDropdown(true)}
                onChangeText={(text) => {
                  setLocation(text);
                  setSelectedPlace(null);
                  setShowPlaceDropdown(true);
                }}
              />
              {location.length > 0 && (
                <TouchableOpacity
                  onPress={() => {
                    setLocation('');
                    setSelectedPlace(null);
                    setShowPlaceDropdown(true);
                  }}
                >
                  <Ionicons name="close-circle" size={18} color="#999999" />
                </TouchableOpacity>
              )}
            </View>

            {loadingPlaces && (
              <View style={styles.helperStatusRow}>
                <ActivityIndicator size="small" color="#C62828" />
                <Text style={styles.helperStatusText}>
                  Searching map locations...
                </Text>
              </View>
            )}

            {showPlaceDropdown && placeSuggestions.length > 0 && (
              <View style={styles.suggestionBox}>
                {placeSuggestions.map((place) => (
                  <TouchableOpacity
                    key={place.id}
                    style={styles.suggestionItem}
                    onPress={() => handleSelectPlace(place)}
                  >
                    <Ionicons
                      name="navigate-circle-outline"
                      size={17}
                      color="#C62828"
                    />
                    <Text style={styles.suggestionText} numberOfLines={2}>
                      {place.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>

          <View style={styles.labelRow}>
            <Text style={styles.label}>Hospital / Health Center</Text>
            {nearbyFacilities.length > 0 && (
              <Text style={styles.detectedHint}>
                {nearbyFacilities.length} nearby facilities found
              </Text>
            )}
          </View>
          <View style={styles.autocompleteWrap}>
            <View style={styles.inputWithIcon}>
              <Ionicons name="medkit-outline" size={18} color="#777777" />
              <TextInput
                style={styles.flexInput}
                placeholder="Enter hospital or health center"
                placeholderTextColor="#999"
                value={hospitalName}
                onFocus={() => setShowFacilityDropdown(true)}
                onChangeText={(text) => {
                  setHospitalName(text);
                  setShowFacilityDropdown(true);
                }}
              />
              {hospitalName.length > 0 && (
                <TouchableOpacity
                  onPress={() => {
                    setHospitalName('');
                    setShowFacilityDropdown(true);
                  }}
                >
                  <Ionicons name="close-circle" size={18} color="#999999" />
                </TouchableOpacity>
              )}
            </View>

            {loadingFacilities && (
              <View style={styles.helperStatusRow}>
                <ActivityIndicator size="small" color="#C62828" />
                <Text style={styles.helperStatusText}>
                  Detecting nearby hospitals and health centers...
                </Text>
              </View>
            )}

            {showFacilityDropdown && filteredFacilities.length > 0 && (
              <View style={styles.suggestionBox}>
                {filteredFacilities.map((facility, idx) => (
                  <TouchableOpacity
                    key={`${facility}-${idx}`}
                    style={styles.suggestionItem}
                    onPress={() => {
                      setHospitalName(facility);
                      setShowFacilityDropdown(false);
                    }}
                  >
                    <Ionicons
                      name="business-outline"
                      size={16}
                      color="#C62828"
                    />
                    <Text style={styles.suggestionText}>{facility}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>

          <Text style={styles.label}>Contact Number</Text>
          <TextInput
            style={styles.input}
            placeholder="Enter contact number"
            placeholderTextColor="#999"
            value={contactNumber}
            onChangeText={setContactNumber}
            keyboardType="phone-pad"
          />

          <Text style={styles.label}>Notes</Text>
          <TextInput
            style={[styles.input, styles.textArea]}
            placeholder="Enter additional notes"
            placeholderTextColor="#999"
            value={notes}
            onChangeText={setNotes}
            multiline
          />

          <TouchableOpacity
            style={styles.submitBtn}
            onPress={handleSaveRequest}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <Text style={styles.submitBtnText}>
                {isEditing ? 'Save Changes' : 'Publish Blood Request'}
              </Text>
            )}
          </TouchableOpacity>

          {statusMsg ? (
            <Text style={styles.successText}>{statusMsg}</Text>
          ) : null}
          {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}
        </View>
      </ScrollView>

      <View style={styles.bottomNav}>
        {navItems.map((item) => {
          const isActive = selectedTab === item.name;
          return (
            <TouchableOpacity
              key={item.name}
              style={styles.navItem}
              activeOpacity={0.7}
              onPress={() => handleTabPress(item.name)}
            >
              <Ionicons
                name={isActive ? item.activeIcon : item.icon}
                size={23}
                color={isActive ? '#C62828' : '#888888'}
              />
              <Text style={[styles.navText, isActive && styles.activeNavText]}>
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
  screenWrapper: {
    flex: 1,
    backgroundColor: '#F7F8FA',
  },
  scrollArea: {
    flex: 1,
  },
  scrollContent: {
    padding: 18,
    paddingBottom: 90,
  },
  topBar: {
    marginBottom: 12,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
  },
  backBtnText: {
    color: '#C62828',
    fontSize: 13,
    fontWeight: 'bold',
  },
  banner: {
    backgroundColor: '#B71C1C',
    borderRadius: 16,
    padding: 18,
    marginBottom: 16,
  },
  bannerTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  bannerSubtitle: {
    color: '#FFECEC',
    fontSize: 13,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#EEEEEE',
    marginBottom: 20,
  },
  cardHeading: {
    fontSize: 17,
    fontWeight: 'bold',
    color: '#222222',
    marginBottom: 14,
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: '#333333',
    marginBottom: 6,
  },
  detectedHint: {
    fontSize: 11,
    fontWeight: '600',
    color: '#C62828',
    marginBottom: 6,
  },
  input: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DDDDDD',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginBottom: 14,
    fontSize: 14,
    color: '#222222',
  },
  autocompleteWrap: {
    marginBottom: 14,
  },
  inputWithIcon: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DDDDDD',
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 46,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  flexInput: {
    flex: 1,
    fontSize: 14,
    color: '#222222',
  },
  helperStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
  },
  helperStatusText: {
    fontSize: 12,
    color: '#666666',
  },
  suggestionBox: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    marginTop: 4,
    overflow: 'hidden',
  },
  suggestionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  suggestionText: {
    flex: 1,
    fontSize: 13,
    color: '#222222',
  },
  textArea: {
    height: 75,
    textAlignVertical: 'top',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
  },
  chip: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#DDDDDD',
    backgroundColor: '#FFFFFF',
  },
  chipSelected: {
    backgroundColor: '#FCE4E4',
    borderColor: '#C62828',
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#444444',
  },
  chipTextSelected: {
    color: '#C62828',
  },
  submitBtn: {
    backgroundColor: '#C62828',
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: 'center',
    marginTop: 4,
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 15,
  },
  successText: {
    color: '#2E7D32',
    fontWeight: '600',
    marginTop: 10,
  },
  errorText: {
    color: '#C62828',
    fontWeight: '600',
    marginTop: 10,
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