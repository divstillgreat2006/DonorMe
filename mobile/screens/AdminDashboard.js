import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { WebView } from 'react-native-webview';
import {
  StyleSheet,
  Text,
  View,
  SafeAreaView,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  RefreshControl,
  Alert,
  Platform,
  StatusBar as RNStatusBar,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';

let ExpoLocation = null;
try {
  // eslint-disable-next-line global-require
  ExpoLocation = require('expo-location');
} catch {
  ExpoLocation = null;
}

let RNMaps = null;
try {
  // eslint-disable-next-line global-require
  RNMaps = require('react-native-maps');
} catch {
  RNMaps = null;
}

const APPT_FILTERS = ['All', 'Pending Admin', 'Pending', 'Confirmed', 'Completed'];
const REQUEST_FILTERS = ['All', 'Active', 'Pending', 'Fulfilled', 'Cancelled'];
const USER_ROLE_FILTERS = ['All', 'Donor', 'Requester', 'Admin'];

const normalizeText = (val) =>
  String(val || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

const matchesAdminFlexibleSearch = (fields, rawQuery) => {
  const q = normalizeText(rawQuery);
  if (!q) return true;
  const haystack = normalizeText(
    Array.isArray(fields) ? fields.filter(Boolean).join(' ') : String(fields || '')
  );
  if (!haystack) return false;
  if (haystack.includes(q)) return true;

  const tokens = q.split(' ').filter(Boolean);
  return tokens.every((token) => haystack.includes(token));
};

const getStatusColors = (rawStatus) => {
  const s = normalizeText(rawStatus || 'Active');
  if (s === 'confirmed' || s === 'active') {
    return { bg: '#E8F5E9', text: '#2E7D32' };
  }
  if (s === 'pending admin' || s === 'pending') {
    return { bg: '#FFF3E0', text: '#E65100' };
  }
  if (s === 'completed' || s === 'fulfilled') {
    return { bg: '#E3F2FD', text: '#1565C0' };
  }
  return { bg: '#FCE4E4', text: '#C62828' };
};

const formatRoleLabel = (role, fallback = 'Donor') => {
  const r = normalizeText(role);
  if (r.includes('admin')) return 'Admin';
  if (r.includes('requester')) return 'Requester';
  if (r.includes('donor')) return 'Donor';
  return fallback;
};

const extractLinkedRequestId = (appt) => {
  if (!appt) return '';
  if (appt.bloodRequest && typeof appt.bloodRequest === 'object') {
    return String(appt.bloodRequest._id || appt.bloodRequest.id || '').trim();
  }
  return String(appt.bloodRequest || appt.requestId || '').trim();
};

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
  const d = new Date(str);
  if (Number.isNaN(d.getTime())) return null;
  return {
    year: d.getFullYear(),
    month: d.getMonth(),
    day: d.getDate(),
    dateObj: new Date(d.getFullYear(), d.getMonth(), d.getDate()),
  };
};

const isSessionEndedByAdmin = (appt) => {
  if (!appt) return false;
  if (appt.sessionEnded === true || appt.isSessionEnded === true) return true;
  if (appt.endedAt || appt.completedAt) return true;
  const st = normalizeText(appt.status || '');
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

const formatCountdown = (ms) => {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
};

const getScheduleGateStatus = (appt, nowMs = Date.now()) => {
  if (isSessionEndedByAdmin(appt)) {
    return {
      isLive: false,
      isToday: false,
      reason: 'ended_early',
      label: 'Appointment session ended — Live GPS closed',
    };
  }

  const target = parseCalendarDayParts(appt?.appointmentDate);
  if (!target) {
    return {
      isLive: false,
      isToday: false,
      reason: 'no_date',
      label: 'No scheduled date set — Live map locked',
    };
  }

  const windowStartMs = new Date(
    target.year,
    target.month,
    target.day,
    0,
    0,
    0,
    0
  ).getTime();
  const windowEndMs = new Date(
    target.year,
    target.month,
    target.day,
    23,
    59,
    59,
    999
  ).getTime();

  const formatted = target.dateObj.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  if (nowMs >= windowStartMs && nowMs <= windowEndMs) {
    const remainingMs = windowEndMs - nowMs;
    return {
      isLive: true,
      isToday: true,
      reason: 'active_window',
      label: `Scheduled Today (${formatted}) • Ends 11:59 PM (${formatCountdown(remainingMs)} left)`,
    };
  }

  if (nowMs < windowStartMs) {
    const untilStartMs = windowStartMs - nowMs;
    const isUnder24h = untilStartMs <= 24 * 60 * 60 * 1000;
    return {
      isLive: false,
      isToday: false,
      reason: 'upcoming',
      label: isUnder24h
        ? `Unlocks at 12:00 AM (${formatted}) • Starts in ${formatCountdown(untilStartMs)}`
        : `Live map unlocks at 12:00 AM on ${formatted}`,
    };
  }

  return {
    isLive: false,
    isToday: false,
    reason: 'expired',
    label: `Session window ended at 11:59 PM (${formatted}) — Live map closed`,
  };
};

const isAppointmentSchedulePassed = (appt, nowMs = Date.now()) => {
  if (isSessionEndedByAdmin(appt)) return true;
  const target = parseCalendarDayParts(appt?.appointmentDate);
  if (!target) return false;
  const endOfScheduledDay = new Date(
    target.year,
    target.month,
    target.day,
    23,
    59,
    59,
    999
  ).getTime();
  return nowMs > endOfScheduledDay;
};

const hasValidCoords = (loc) =>
  Boolean(
    loc &&
      typeof loc.latitude === 'number' &&
      typeof loc.longitude === 'number' &&
      !Number.isNaN(loc.latitude) &&
      !Number.isNaN(loc.longitude)
  );

function LiveGeoMap({ donorLoc, requesterLoc, adminLoc, fallbackCoords }) {
  const primary =
    (hasValidCoords(adminLoc) && adminLoc) ||
    (hasValidCoords(donorLoc) && donorLoc) ||
    (hasValidCoords(requesterLoc) && requesterLoc) ||
    (hasValidCoords(fallbackCoords) && fallbackCoords) || {
      latitude: 6.9214,
      longitude: 122.079,
    };

  const iframeRef = useRef(null);

  const markersPayload = useMemo(() => {
    const list = [];
    if (hasValidCoords(donorLoc)) {
      list.push({
        id: 'donor',
        label: 'Donor',
        color: '#C62828',
        lat: donorLoc.latitude,
        lng: donorLoc.longitude,
      });
    }
    if (hasValidCoords(requesterLoc)) {
      list.push({
        id: 'requester',
        label: 'Requester',
        color: '#1565C0',
        lat: requesterLoc.latitude,
        lng: requesterLoc.longitude,
      });
    }
    if (hasValidCoords(adminLoc)) {
      list.push({
        id: 'admin',
        label: 'Admin',
        color: '#2E7D32',
        lat: adminLoc.latitude,
        lng: adminLoc.longitude,
      });
    }
    if (list.length === 0 && hasValidCoords(fallbackCoords)) {
      list.push({
        id: 'admin',
        label: 'Live GPS',
        color: '#2E7D32',
        lat: fallbackCoords.latitude,
        lng: fallbackCoords.longitude,
      });
    }
    return list;
  }, [donorLoc, requesterLoc, adminLoc, fallbackCoords]);

  const mapHtml = useMemo(() => {
    const serialized = JSON.stringify(markersPayload);
    return `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <style>
    html, body, #map { width: 100%; height: 100%; margin: 0; padding: 0; border-radius: 10px; }
    .pin-tag {
      color: #fff;
      font-family: sans-serif;
      font-size: 11px;
      font-weight: 700;
      padding: 4px 8px;
      border-radius: 999px;
      border: 2px solid #fff;
      box-shadow: 0 2px 6px rgba(0,0,0,0.35);
      white-space: nowrap;
      transform: translate(-50%, -100%);
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    const initCenter = [${primary.latitude}, ${primary.longitude}];
    const map = L.map('map').setView(initCenter, 15);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap'
    }).addTo(map);

    let layerGroup = L.layerGroup().addTo(map);

    function renderPins(items) {
      layerGroup.clearLayers();
      if (!Array.isArray(items) || items.length === 0) return;
      const bounds = [];
      items.forEach((m) => {
        const icon = L.divIcon({
          className: '',
          html: '<div class="pin-tag" style="background:' + m.color + '">' + m.label + '</div>',
          iconSize: [0, 0]
        });
        L.marker([m.lat, m.lng], { icon }).addTo(layerGroup);
        bounds.push([m.lat, m.lng]);
      });
      if (bounds.length > 1) {
        map.fitBounds(bounds, { padding: [28, 28], maxZoom: 16 });
      } else {
        map.setView(bounds[0], 15);
      }
    }

    renderPins(${serialized});

    window.addEventListener('message', (event) => {
      try {
        const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (data && Array.isArray(data.markers)) {
          renderPins(data.markers);
        }
      } catch (_) {}
    });
  </script>
</body>
</html>`;
  }, [primary.latitude, primary.longitude]);

  useEffect(() => {
    if (
      Platform.OS === 'web' &&
      iframeRef.current &&
      iframeRef.current.contentWindow
    ) {
      iframeRef.current.contentWindow.postMessage(
        JSON.stringify({ markers: markersPayload }),
        '*'
      );
    }
  }, [markersPayload]);

  if (Platform.OS === 'web') {
    return (
      <View style={styles.realMapContainer}>
        <iframe
          ref={iframeRef}
          title="DonorMe Live GPS Map"
          srcDoc={mapHtml}
          style={{
            width: '100%',
            height: 210,
            border: 'none',
            borderRadius: 10,
          }}
        />
      </View>
    );
  }
  if (Platform.OS !== 'web') {
    return (
      <View style={styles.realMapContainer}>
        <WebView
          originWhitelist={['*']}
          javaScriptEnabled
          domStorageEnabled
          source={{ html: mapHtml }}
          style={{ width: '100%', height: 210, borderRadius: 10 }}
        />
      </View>
    );
  }


  if (RNMaps && RNMaps.MapView) {
    const MapViewComp = RNMaps.MapView;
    const MarkerComp = RNMaps.Marker;
    return (
      <View style={styles.realMapContainer}>
        <MapViewComp
          style={styles.nativeMap}
          showsUserLocation
          showsMyLocationButton
          region={{
            latitude: primary.latitude,
            longitude: primary.longitude,
            latitudeDelta: 0.015,
            longitudeDelta: 0.015,
          }}
        >
          {markersPayload.map((m) => (
            <MarkerComp
              key={m.id}
              coordinate={{ latitude: m.lat, longitude: m.lng }}
              title={m.label}
              pinColor={m.color}
            />
          ))}
        </MapViewComp>
      </View>
    );
  }

  return (
    <View style={styles.coordFallbackBox}>
      <Text style={styles.coordFallbackText}>
        Live GPS Center: {primary.latitude.toFixed(6)}, {primary.longitude.toFixed(6)}
      </Text>
    </View>
  );
}

export default function AdminDashboard({
  currentUser,
  authToken = '',
  apiUrl = 'https://donorme-api.onrender.com/api/v1',
  onLogout,
}) {
  const [activeTab, setActiveTab] = useState('Overview');
  const [searchQuery, setSearchQuery] = useState('');
  const [apptFilter, setApptFilter] = useState('All');
  const [requestFilter, setRequestFilter] = useState('All');
  const [userRoleFilter, setUserRoleFilter] = useState('All');

  const [requests, setRequests] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [liveCoords, setLiveCoords] = useState(null);
  const [gpsStatusText, setGpsStatusText] = useState('Waiting for scheduled date');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const lastPushedCoordRef = useRef('');
  const removedUserKeysRef = useRef(new Set());

  const currentAdminId = String(currentUser?.id || currentUser?._id || 'admin');
  const currentAdminEmail = currentUser?.email || 'admin@donorme.com';

  useEffect(() => {
    const clockTimer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(clockTimer);
  }, []);

  const buildHeaders = useCallback(
    () => ({
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    }),
    [authToken]
  );

  const isUserTombstoned = useCallback((candidate) => {
    if (!candidate || typeof candidate !== 'object') return false;
    const id = String(
      candidate._id ||
        candidate.id ||
        candidate.userId ||
        candidate.donorId ||
        candidate.requesterId ||
        ''
    )
      .trim()
      .toLowerCase();
    const email = String(candidate.email || candidate.donorEmail || candidate.requesterEmail || '')
      .trim()
      .toLowerCase();
    if (id && removedUserKeysRef.current.has(`id:${id}`)) return true;
    if (email && removedUserKeysRef.current.has(`email:${email}`)) return true;
    return false;
  }, []);

  const syncFulfilledRequestForAppointment = useCallback(
    async (appt, currentRequestsList = []) => {
      const linkedReqId = extractLinkedRequestId(appt);
      if (!linkedReqId) return;

      const matchedReq = currentRequestsList.find(
        (r) => String(r?._id || r?.id || '').trim() === linkedReqId
      );
      if (matchedReq && normalizeText(matchedReq.status) === 'fulfilled') {
        return;
      }

      try {
        await fetch(`${apiUrl}/requests/${linkedReqId}`, {
          method: 'PATCH',
          headers: buildHeaders(),
          body: JSON.stringify({ status: 'Fulfilled' }),
        });

        setRequests((prev) =>
          prev.map((r) =>
            String(r?._id || r?.id || '').trim() === linkedReqId
              ? { ...r, status: 'Fulfilled' }
              : r
          )
        );
      } catch {
        // Retry on next poll
      }
    },
    [apiUrl, buildHeaders]
  );

  const fetchAllAdminData = useCallback(
    async (isManual = false, isSilent = false) => {
      if (!isSilent) {
        if (isManual) setRefreshing(true);
        else setLoading(true);
      }

      try {
        const [reqRes, apptRes] = await Promise.all([
          fetch(`${apiUrl}/requests`, { headers: buildHeaders() }).catch(() => null),
          fetch(`${apiUrl}/appointments`, { headers: buildHeaders() }).catch(() => null),
        ]);

        let loadedRequests = [];
        if (reqRes && reqRes.ok) {
          const reqData = await reqRes.json();
          const rawReqs = Array.isArray(reqData?.requests)
            ? reqData.requests
            : Array.isArray(reqData)
            ? reqData
            : [];
          loadedRequests = rawReqs.filter((r) => {
            const ownerId =
              typeof r?.requester === 'object'
                ? r?.requester?._id || r?.requester?.id
                : r?.requester || r?.requesterId;
            const ownerEmail =
              typeof r?.requester === 'object'
                ? r?.requester?.email
                : r?.requesterEmail;
            return !isUserTombstoned({ id: ownerId, email: ownerEmail });
          });
          setRequests(loadedRequests);
        }

        let loadedAppointments = [];
        if (apptRes && apptRes.ok) {
          const apptData = await apptRes.json();
          const rawAppts = Array.isArray(apptData?.appointments)
            ? apptData.appointments
            : Array.isArray(apptData)
            ? apptData
            : [];
          loadedAppointments = rawAppts.filter((a) => {
            const dId =
              typeof a?.donor === 'object' ? a?.donor?._id || a?.donor?.id : a?.donor || a?.donorId;
            const dEmail =
              typeof a?.donor === 'object' ? a?.donor?.email : a?.donorEmail;
            const rId =
              typeof a?.requester === 'object'
                ? a?.requester?._id || a?.requester?.id
                : a?.requester || a?.requesterId;
            const rEmail =
              typeof a?.requester === 'object' ? a?.requester?.email : a?.requesterEmail;
            return (
              !isUserTombstoned({ id: dId, email: dEmail }) &&
              !isUserTombstoned({ id: rId, email: rEmail })
            );
          });
          setAppointments(loadedAppointments);
        }

        const nowCheck = Date.now();
        for (const appt of loadedAppointments) {
          const st = normalizeText(appt?.status);
          const sessionFinished =
            st === 'completed' ||
            (st === 'confirmed' && isAppointmentSchedulePassed(appt, nowCheck));

          if (sessionFinished) {
            if (st === 'confirmed' && isAppointmentSchedulePassed(appt, nowCheck)) {
              const apptId = String(appt?._id || appt?.id || '').trim();
              if (apptId) {
                fetch(`${apiUrl}/appointments/${apptId}/status`, {
                  method: 'PUT',
                  headers: buildHeaders(),
                  body: JSON.stringify({ status: 'Completed' }),
                }).catch(() => null);
              }
            }
            await syncFulfilledRequestForAppointment(appt, loadedRequests);
          }
        }

        const apiUsersList = [];
        let fetchedFromPrimaryUsersEndpoint = false;
        const userEndpoints = [
          `${apiUrl}/users`,
          `${apiUrl}/auth/users`,
          `${apiUrl}/donors`,
          `${apiUrl}/requesters`,
          `${apiUrl}/admins`,
        ];

        for (const ep of userEndpoints) {
          try {
            const uRes = await fetch(ep, { headers: buildHeaders() });
            if (!uRes.ok) continue;
            const uData = await uRes.json();
            const rawUsers = Array.isArray(uData?.users)
              ? uData.users
              : Array.isArray(uData?.accounts)
              ? uData.accounts
              : Array.isArray(uData?.donors)
              ? uData.donors.map((d) => ({ ...d, role: d.role || 'donor' }))
              : Array.isArray(uData?.requesters)
              ? uData.requesters.map((r) => ({ ...r, role: r.role || 'requester' }))
              : Array.isArray(uData?.admins)
              ? uData.admins.map((a) => ({ ...a, role: a.role || 'admin' }))
              : Array.isArray(uData)
              ? uData
              : null;

            if (Array.isArray(rawUsers)) {
              if (ep.endsWith('/users')) fetchedFromPrimaryUsersEndpoint = true;
              apiUsersList.push(...rawUsers);
            }
          } catch {
            // Try next endpoint
          }
        }

        const mergedMap = new Map();
        const addUserEntry = (raw, fallbackRole = 'Donor') => {
          if (!raw || typeof raw !== 'object') return;
          if (raw.isDeleted || isUserTombstoned(raw)) return;

          const id = String(
            raw._id || raw.id || raw.userId || raw.donorId || raw.requesterId || ''
          ).trim();
          const email = String(raw.email || '').trim().toLowerCase();
          const fullName = String(
            raw.fullName || raw.name || raw.userName || raw.donorName || raw.requesterName || ''
          ).trim();
          const roleLabel = formatRoleLabel(raw.role || raw.userRole, fallbackRole);

          if (!email && !id && !fullName) return;

          const key = email || (id ? `${roleLabel}:${id}` : `${roleLabel}:${fullName}`);
          const existing = mergedMap.get(key);

          mergedMap.set(key, {
            id: id || existing?.id || key,
            fullName:
              fullName ||
              existing?.fullName ||
              (roleLabel === 'Admin' ? 'Administrator' : `${roleLabel} Account`),
            email: email || existing?.email || 'Not provided',
            phoneNumber:
              raw.phoneNumber ||
              raw.contactNumber ||
              existing?.phoneNumber ||
              'Not provided',
            bloodType: raw.bloodType || existing?.bloodType || 'Not specified',
            role: existing?.role === 'Admin' || roleLabel === 'Admin' ? 'Admin' : roleLabel,
          });
        };

        apiUsersList.forEach((u) => addUserEntry(u, formatRoleLabel(u?.role, 'Donor')));
        if (currentUser) {
          addUserEntry({ ...currentUser, role: 'admin' }, 'Admin');
        }

        if (!fetchedFromPrimaryUsersEndpoint) {
          loadedRequests.forEach((reqItem) => {
            if (reqItem?.requester && typeof reqItem.requester === 'object') {
              addUserEntry(
                { ...reqItem.requester, role: reqItem.requester.role || 'requester' },
                'Requester'
              );
            } else if (reqItem?.requesterName || reqItem?.requester) {
              addUserEntry(
                {
                  id:
                    typeof reqItem.requester === 'string'
                      ? reqItem.requester
                      : reqItem.requesterId,
                  fullName: reqItem.requesterName,
                  phoneNumber: reqItem.contactNumber,
                  bloodType: reqItem.bloodType,
                  role: 'requester',
                },
                'Requester'
              );
            }
          });

          loadedAppointments.forEach((appt) => {
            if (appt?.donor && typeof appt.donor === 'object') {
              addUserEntry({ ...appt.donor, role: appt.donor.role || 'donor' }, 'Donor');
            } else if (appt?.donorName || appt?.donorId || appt?.donor) {
              addUserEntry(
                {
                  id: typeof appt.donor === 'string' ? appt.donor : appt.donorId,
                  fullName: appt.donorName,
                  email: appt.donorEmail,
                  phoneNumber: appt.donorPhone || appt.contactNumber,
                  bloodType: appt.bloodType,
                  role: 'donor',
                },
                'Donor'
              );
            }
          });
        }

        setUsers(Array.from(mergedMap.values()));
      } catch {
        // Keep current state on transient error
      } finally {
        if (!isSilent) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [apiUrl, buildHeaders, currentUser, isUserTombstoned, syncFulfilledRequestForAppointment]
  );

  useEffect(() => {
    fetchAllAdminData(false, false);
  }, [fetchAllAdminData]);

  useEffect(() => {
    const timer = setInterval(() => {
      fetchAllAdminData(false, true);
    }, 3000);
    return () => clearInterval(timer);
  }, [fetchAllAdminData]);

  const todayScheduledAppointments = useMemo(
    () =>
      appointments.filter((a) => getScheduleGateStatus(a, nowMs).isLive),
    [appointments, nowMs]
  );

  const pushLiveLocationToAppointment = useCallback(
    async (apptId, coords) => {
      if (!apptId || !coords) return;
      const sig = `${apptId}:${coords.latitude.toFixed(6)}:${coords.longitude.toFixed(6)}`;
      if (lastPushedCoordRef.current === sig) return;
      lastPushedCoordRef.current = sig;

      const updatedAt = new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });

      setAppointments((prev) =>
        prev.map((item) =>
          String(item?._id || item?.id) === String(apptId)
            ? {
                ...item,
                adminLocation: {
                  latitude: coords.latitude,
                  longitude: coords.longitude,
                  updatedAt,
                },
              }
            : item
        )
      );

      try {
        await fetch(`${apiUrl}/appointments/${apptId}/location`, {
          method: 'PATCH',
          headers: buildHeaders(),
          body: JSON.stringify({
            role: 'admin',
            latitude: coords.latitude,
            longitude: coords.longitude,
          }),
        });
      } catch {
        // Keep local live coords if offline
      }
    },
    [apiUrl, buildHeaders]
  );

  useEffect(() => {
    if (todayScheduledAppointments.length === 0) {
      setGpsStatusText('Live map locked — outside scheduled window or session ended');
      return;
    }

    let isMounted = true;
    let watcherSub = null;
    let webWatchId = null;
    let pollTimer = null;

    const applyCoords = (lat, lng) => {
      if (!isMounted || typeof lat !== 'number' || typeof lng !== 'number') return;
      const nextCoord = {
        latitude: lat,
        longitude: lng,
        updatedAt: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
      };
      setLiveCoords(nextCoord);
      setGpsStatusText(`Live GPS active • ${nextCoord.updatedAt}`);

      todayScheduledAppointments.forEach((appt) => {
        if (!getScheduleGateStatus(appt, Date.now()).isLive) return;
        const id = String(appt?._id || appt?.id || '').trim();
        if (id) {
          pushLiveLocationToAppointment(id, nextCoord);
        }
      });
    };

    const startLiveTracking = async () => {
      if (ExpoLocation && typeof ExpoLocation.requestForegroundPermissionsAsync === 'function') {
        try {
          const perm = await ExpoLocation.requestForegroundPermissionsAsync();
          if (perm?.status === 'granted') {
            const current = await ExpoLocation.getCurrentPositionAsync({
              accuracy: ExpoLocation.Accuracy?.High || 4,
            });
            if (current?.coords) {
              applyCoords(current.coords.latitude, current.coords.longitude);
            }

            if (typeof ExpoLocation.watchPositionAsync === 'function') {
              watcherSub = await ExpoLocation.watchPositionAsync(
                {
                  accuracy: ExpoLocation.Accuracy?.High || 4,
                  timeInterval: 2000,
                  distanceInterval: 1,
                },
                (pos) => {
                  if (pos?.coords) {
                    applyCoords(pos.coords.latitude, pos.coords.longitude);
                  }
                }
              );
              return;
            }
          }
        } catch {
          // Try browser geolocation
        }
      }

      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (pos) => applyCoords(pos.coords.latitude, pos.coords.longitude),
          () => setGpsStatusText('Allow browser location permission to show live pin'),
          { enableHighAccuracy: true, maximumAge: 1000, timeout: 8000 }
        );

        webWatchId = navigator.geolocation.watchPosition(
          (pos) => applyCoords(pos.coords.latitude, pos.coords.longitude),
          () => {},
          { enableHighAccuracy: true, maximumAge: 1000, timeout: 8000 }
        );

        pollTimer = setInterval(() => {
          navigator.geolocation.getCurrentPosition(
            (pos) => applyCoords(pos.coords.latitude, pos.coords.longitude),
            () => {}
          );
        }, 3000);
      }
    };

    startLiveTracking();

    return () => {
      isMounted = false;
      if (watcherSub && typeof watcherSub.remove === 'function') {
        watcherSub.remove();
      }
      if (
        Platform.OS === 'web' &&
        typeof navigator !== 'undefined' &&
        navigator.geolocation &&
        webWatchId !== null
      ) {
        navigator.geolocation.clearWatch(webWatchId);
      }
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [todayScheduledAppointments, pushLiveLocationToAppointment]);

  const handleConfirmPendingRequestToAppointment = async (reqItem) => {
    const reqId = String(reqItem?._id || reqItem?.id || '').trim();
    if (!reqId) return;

    setBusyId(reqId);
    try {
      await fetch(`${apiUrl}/requests/${reqId}`, {
        method: 'PATCH',
        headers: buildHeaders(),
        body: JSON.stringify({ status: 'Active' }),
      }).catch(() => null);

      setRequests((prev) =>
        prev.map((r) =>
          String(r?._id || r?.id || '').trim() === reqId
            ? { ...r, status: 'Active' }
            : r
        )
      );

      const matchingAppts = appointments.filter(
        (a) => extractLinkedRequestId(a) === reqId
      );

      for (const appt of matchingAppts) {
        const apptId = String(appt?._id || appt?.id || '').trim();
        if (apptId && normalizeText(appt?.status) === 'pending admin') {
          await fetch(`${apiUrl}/appointments/${apptId}/status`, {
            method: 'PUT',
            headers: buildHeaders(),
            body: JSON.stringify({ status: 'Confirmed', confirmedByAdmin: true }),
          }).catch(() => null);
        }
      }

      setApptFilter('All');
      setActiveTab('Appointments');
      await fetchAllAdminData(false, true);
    } finally {
      setBusyId('');
    }
  };

  const handleUpdateAppointmentStatus = async (appt, nextStatus) => {
    const id = String(appt?._id || appt?.id || '').trim();
    if (!id) return;

    const isEnding = normalizeText(nextStatus) === 'completed';
    const endedTimestamp = new Date().toISOString();

    setBusyId(id);
    try {
      let ok = false;
      const payload = {
        status: nextStatus,
        confirmedByAdmin: true,
        ...(isEnding
          ? {
              sessionEnded: true,
              isSessionEnded: true,
              completedAt: endedTimestamp,
              endedAt: endedTimestamp,
            }
          : {}),
      };

      const attempts = [
        {
          url: `${apiUrl}/appointments/${id}/status`,
          method: 'PUT',
          body: payload,
        },
        {
          url: `${apiUrl}/appointments/${id}`,
          method: 'PATCH',
          body: payload,
        },
      ];

      for (const reqAttempt of attempts) {
        try {
          const res = await fetch(reqAttempt.url, {
            method: reqAttempt.method,
            headers: buildHeaders(),
            body: JSON.stringify(reqAttempt.body),
          });
          if (res.ok) {
            ok = true;
            break;
          }
        } catch {
          // Try fallback endpoint
        }
      }

      setAppointments((prev) =>
        prev.map((item) =>
          String(item?._id || item?.id) === id
            ? {
                ...item,
                status: nextStatus,
                ...(isEnding
                  ? {
                      sessionEnded: true,
                      isSessionEnded: true,
                      completedAt: endedTimestamp,
                      endedAt: endedTimestamp,
                    }
                  : {}),
              }
            : item
        )
      );

      if (isEnding) {
        await syncFulfilledRequestForAppointment(appt, requests);
      }

      if (ok) {
        await fetchAllAdminData(false, true);
      }
    } finally {
      setBusyId('');
    }
  };

  const handleDeleteAppointment = (appt) => {
    const id = String(appt?._id || appt?.id || '').trim();
    if (!id) return;

    const executeDelete = async () => {
      setBusyId(id);
      try {
        await fetch(`${apiUrl}/appointments/${id}`, {
          method: 'DELETE',
          headers: buildHeaders(),
        }).catch(() => null);

        setAppointments((prev) =>
          prev.filter((item) => String(item?._id || item?.id) !== id)
        );
        await fetchAllAdminData(false, true);
      } finally {
        setBusyId('');
      }
    };

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (window.confirm('Remove this appointment from both Donor and Requester?')) {
        executeDelete();
      }
      return;
    }

    Alert.alert(
      'Decline / Remove Appointment',
      'Remove this appointment from both Donor and Requester?',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Remove', style: 'destructive', onPress: executeDelete },
      ]
    );
  };

  const handleUpdateRequestStatus = async (reqItem, nextStatus) => {
    const id = String(reqItem?._id || reqItem?.id || '').trim();
    if (!id) return;

    setBusyId(id);
    try {
      await fetch(`${apiUrl}/requests/${id}`, {
        method: 'PATCH',
        headers: buildHeaders(),
        body: JSON.stringify({ status: nextStatus }),
      }).catch(() => null);

      setRequests((prev) =>
        prev.map((r) =>
          String(r?._id || r?.id) === id ? { ...r, status: nextStatus } : r
        )
      );
      await fetchAllAdminData(false, true);
    } finally {
      setBusyId('');
    }
  };

  const handleDeleteRequest = (reqItem) => {
    const id = String(reqItem?._id || reqItem?.id || '').trim();
    if (!id) return;

    const executeDelete = async () => {
      setBusyId(id);
      try {
        await fetch(`${apiUrl}/requests/${id}`, {
          method: 'DELETE',
          headers: buildHeaders(),
        }).catch(() => null);

        setRequests((prev) =>
          prev.filter((r) => String(r?._id || r?.id) !== id)
        );
        await fetchAllAdminData(false, true);
      } finally {
        setBusyId('');
      }
    };

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (
        window.confirm(
          `Delete ${reqItem?.patientName || 'this'} blood request permanently?`
        )
      ) {
        executeDelete();
      }
      return;
    }

    Alert.alert(
      'Delete Blood Request',
      `Delete ${reqItem?.patientName || 'this'} blood request permanently?`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: executeDelete },
      ]
    );
  };

  const handleDeleteUser = (targetUser) => {
    const id = String(targetUser?.id || '').trim();
    const cleanEmail = String(targetUser?.email || '')
      .trim()
      .toLowerCase();
    const hasEmail = cleanEmail && cleanEmail !== 'not provided';
    if ((!id && !hasEmail) || id === currentAdminId) return;

    const executeUserRemoval = async () => {
      setBusyId(id || cleanEmail);
      try {
        if (id) {
          removedUserKeysRef.current.add(`id:${id.toLowerCase()}`);
        }
        if (hasEmail) {
          removedUserKeysRef.current.add(`email:${cleanEmail}`);
        }

        setUsers((prev) =>
          prev.filter((u) => {
            const uId = String(u.id || '').trim().toLowerCase();
            const uEmail = String(u.email || '').trim().toLowerCase();
            if (id && uId === id.toLowerCase()) return false;
            if (hasEmail && uEmail === cleanEmail) return false;
            return true;
          })
        );

        setRequests((prev) =>
          prev.filter((r) => {
            const ownerId =
              typeof r?.requester === 'object'
                ? r?.requester?._id || r?.requester?.id
                : r?.requester || r?.requesterId;
            const ownerEmail =
              typeof r?.requester === 'object'
                ? r?.requester?.email
                : r?.requesterEmail;
            if (id && String(ownerId || '').trim() === id) return false;
            if (hasEmail && String(ownerEmail || '').trim().toLowerCase() === cleanEmail) {
              return false;
            }
            return true;
          })
        );

        setAppointments((prev) =>
          prev.filter((a) => {
            const dId =
              typeof a?.donor === 'object' ? a?.donor?._id || a?.donor?.id : a?.donor || a?.donorId;
            const dEmail =
              typeof a?.donor === 'object' ? a?.donor?.email : a?.donorEmail;
            const rId =
              typeof a?.requester === 'object'
                ? a?.requester?._id || a?.requester?.id
                : a?.requester || a?.requesterId;
            const rEmail =
              typeof a?.requester === 'object' ? a?.requester?.email : a?.requesterEmail;
            if (id && (String(dId || '').trim() === id || String(rId || '').trim() === id)) {
              return false;
            }
            if (
              hasEmail &&
              (String(dEmail || '').trim().toLowerCase() === cleanEmail ||
                String(rEmail || '').trim().toLowerCase() === cleanEmail)
            ) {
              return false;
            }
            return true;
          })
        );

        const querySuffix = hasEmail
          ? `?email=${encodeURIComponent(cleanEmail)}`
          : '';
        const targetParam = encodeURIComponent(id || cleanEmail);

        await Promise.all([
          fetch(`${apiUrl}/users/${targetParam}${querySuffix}`, {
            method: 'DELETE',
            headers: buildHeaders(),
            body: JSON.stringify({
              userId: id || undefined,
              email: hasEmail ? cleanEmail : undefined,
              cascade: true,
            }),
          }).catch(() => null),
          fetch(`${apiUrl}/auth/users/${targetParam}${querySuffix}`, {
            method: 'DELETE',
            headers: buildHeaders(),
            body: JSON.stringify({
              userId: id || undefined,
              email: hasEmail ? cleanEmail : undefined,
              cascade: true,
            }),
          }).catch(() => null),
        ]);

        await fetchAllAdminData(false, true);
      } finally {
        setBusyId('');
      }
    };

    const confirmMsg = `Permanently remove ${targetUser.fullName} (${targetUser.role}) and all of their requests, appointments, and account details? They will no longer be able to log in unless they sign up again.`;

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (window.confirm(confirmMsg)) {
        executeUserRemoval();
      }
      return;
    }

    Alert.alert('Remove Account Permanently', confirmMsg, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove Account', style: 'destructive', onPress: executeUserRemoval },
    ]);
  };

  const pendingRequesterRequests = useMemo(
    () =>
      requests.filter((r) => normalizeText(r?.status || 'Pending') === 'pending'),
    [requests]
  );

  const pendingAdminAppointments = useMemo(
    () =>
      appointments.filter((a) => {
        const st = normalizeText(a?.status);
        return st === 'pending admin' || st === 'pending';
      }),
    [appointments]
  );

  const stats = useMemo(() => {
    const donorsCount = users.filter((u) => u.role === 'Donor').length;
    const requestersCount = users.filter((u) => u.role === 'Requester').length;
    const activeRequests = requests.filter(
      (r) => normalizeText(r?.status || 'Active') === 'active'
    ).length;
    const confirmedAppts = appointments.filter(
      (a) => normalizeText(a?.status) === 'confirmed'
    ).length;

    return {
      donorsCount,
      requestersCount,
      pendingRequestsCount: pendingRequesterRequests.length,
      activeRequests,
      pendingAdminCount: pendingAdminAppointments.length,
      confirmedAppts,
    };
  }, [
    users,
    requests,
    appointments,
    pendingRequesterRequests,
    pendingAdminAppointments,
  ]);

  const searchMatchedAppointments = useMemo(
    () =>
      appointments.filter((appt) =>
        matchesAdminFlexibleSearch(
          [
            appt?.donorName,
            appt?.donor?.fullName,
            appt?.donorEmail,
            appt?.requesterName,
            appt?.requester?.fullName,
            appt?.patientName,
            appt?.bloodRequest?.patientName,
            appt?.bloodType,
            appt?.bloodRequest?.bloodType,
            appt?.hospitalName,
            appt?.bloodRequest?.hospitalName,
            appt?.location,
            appt?.appointmentDate,
            appt?.preferredTime,
            appt?.status,
          ],
          searchQuery
        )
      ),
    [appointments, searchQuery]
  );

  const searchMatchedRequests = useMemo(
    () =>
      requests.filter((reqItem) => {
        const requesterName =
          typeof reqItem?.requester === 'object'
            ? reqItem?.requester?.fullName
            : reqItem?.requesterName;
        const requesterEmail =
          typeof reqItem?.requester === 'object' ? reqItem?.requester?.email : '';
        return matchesAdminFlexibleSearch(
          [
            reqItem?.patientName,
            reqItem?.bloodType,
            reqItem?.hospitalName,
            reqItem?.location,
            reqItem?.contactNumber,
            requesterName,
            requesterEmail,
            reqItem?.notes,
            reqItem?.status,
            reqItem?.urgency,
          ],
          searchQuery
        );
      }),
    [requests, searchQuery]
  );

  const searchMatchedUsers = useMemo(
    () =>
      users.filter((u) =>
        matchesAdminFlexibleSearch(
          [u.fullName, u.email, u.phoneNumber, u.bloodType, u.role],
          searchQuery
        )
      ),
    [users, searchQuery]
  );

  const filteredAppointments = useMemo(() => {
    return searchMatchedAppointments.filter((appt) => {
      const st = normalizeText(appt?.status || 'Pending');
      return apptFilter === 'All' || st === normalizeText(apptFilter);
    });
  }, [searchMatchedAppointments, apptFilter]);

  const filteredRequests = useMemo(() => {
    return searchMatchedRequests.filter((reqItem) => {
      const st = normalizeText(reqItem?.status || 'Active');
      return requestFilter === 'All' || st === normalizeText(requestFilter);
    });
  }, [searchMatchedRequests, requestFilter]);

  const filteredUsers = useMemo(() => {
    return searchMatchedUsers.filter(
      (u) => userRoleFilter === 'All' || u.role === userRoleFilter
    );
  }, [searchMatchedUsers, userRoleFilter]);

  const hasActiveSearch = Boolean(normalizeText(searchQuery));

  const renderLiveMapPanel = (appt) => {
    const gate = getScheduleGateStatus(appt, nowMs);

    if (!gate.isLive) {
      return (
        <View style={styles.lockedMapBox}>
          <Ionicons
            name={
              gate.reason === 'ended_early'
                ? 'checkmark-circle-outline'
                : 'lock-closed-outline'
            }
            size={16}
            color={gate.reason === 'ended_early' ? '#2E7D32' : '#E65100'}
          />
          <Text
            style={[
              styles.lockedMapText,
              gate.reason === 'ended_early' && styles.endedMapText,
            ]}
          >
            {gate.label}
          </Text>
        </View>
      );
    }

    const donorLoc = hasValidCoords(appt?.donorLocation)
      ? appt.donorLocation
      : null;
    const requesterLoc = hasValidCoords(appt?.requesterLocation)
      ? appt.requesterLocation
      : hasValidCoords(appt?.bloodRequest?.coordinates)
      ? appt.bloodRequest.coordinates
      : null;
    const adminLoc = hasValidCoords(appt?.adminLocation)
      ? appt.adminLocation
      : liveCoords;

    return (
      <View style={styles.liveMapCard}>
        <View style={styles.liveMapHeader}>
          <View style={styles.liveDot} />
          <Text style={styles.liveMapTitle}>
            Real-Time Live Map • {gate.label}
          </Text>
        </View>

        <LiveGeoMap
          donorLoc={donorLoc}
          requesterLoc={requesterLoc}
          adminLoc={adminLoc}
          fallbackCoords={liveCoords}
        />

        <View style={styles.coordSummaryRow}>
          <Text style={styles.coordChipText}>
            Donor:{' '}
            {donorLoc
              ? `${donorLoc.latitude.toFixed(5)}, ${donorLoc.longitude.toFixed(5)}`
              : 'Waiting for Donor GPS'}
          </Text>
          <Text style={styles.coordChipText}>
            Requester:{' '}
            {requesterLoc
              ? `${requesterLoc.latitude.toFixed(5)}, ${requesterLoc.longitude.toFixed(5)}`
              : 'Waiting for Requester GPS'}
          </Text>
          <Text style={styles.coordChipText}>
            Admin:{' '}
            {adminLoc
              ? `${adminLoc.latitude.toFixed(5)}, ${adminLoc.longitude.toFixed(5)}`
              : 'Locating...'}
          </Text>
        </View>
      </View>
    );
  };

  const renderAppointmentCard = (appt, idx) => {
    const id = String(appt?._id || appt?.id || idx);
    const statusLabel = appt?.status || 'Pending Admin';
    const normStatus = normalizeText(statusLabel);
    const colors = getStatusColors(statusLabel);
    const isBusy = busyId === id;

    const donorName =
      appt?.donorName || appt?.donor?.fullName || 'Blood Donor';
    const requesterName =
      appt?.requesterName || appt?.requester?.fullName || 'Blood Requester';
    const patientName =
      appt?.patientName || appt?.bloodRequest?.patientName || 'Patient';
    const bloodType =
      appt?.bloodType || appt?.bloodRequest?.bloodType || 'Blood';
    const hospitalName =
      appt?.hospitalName || appt?.bloodRequest?.hospitalName || 'Hospital';

    return (
      <View key={id} style={styles.card}>
        <View style={styles.cardTopRow}>
          <View style={styles.badgeGroup}>
            <View style={styles.bloodBadge}>
              <Text style={styles.bloodBadgeText}>{bloodType}</Text>
            </View>
            <Text style={styles.cardTitle} numberOfLines={1}>
              {donorName} → {patientName}
            </Text>
          </View>

          <View style={[styles.statusPill, { backgroundColor: colors.bg }]}>
            <Text style={[styles.statusPillText, { color: colors.text }]}>
              {statusLabel}
            </Text>
          </View>
        </View>

        <Text style={styles.metaText}>
          Donor: {donorName} • Requester: {requesterName}
        </Text>

        <View style={styles.metaRow}>
          <Ionicons name="business-outline" size={14} color="#666666" />
          <Text style={styles.metaText}>{hospitalName}</Text>
        </View>

        <View style={styles.metaRow}>
          <Ionicons name="calendar-outline" size={14} color="#C62828" />
          <Text style={styles.metaText}>
            Scheduled Date: {appt?.appointmentDate || 'TBD'}
          </Text>
        </View>

        {renderLiveMapPanel(appt)}

        <View style={styles.actionRow}>
          {(normStatus === 'pending admin' || normStatus === 'pending') && (
            <TouchableOpacity
              style={[styles.primaryActionBtn, isBusy && { opacity: 0.6 }]}
              disabled={isBusy}
              onPress={() => handleUpdateAppointmentStatus(appt, 'Confirmed')}
            >
              <Ionicons name="checkmark-circle" size={15} color="#FFFFFF" />
              <Text style={styles.primaryActionText}>Confirm Appointment</Text>
            </TouchableOpacity>
          )}

          {normStatus === 'confirmed' && (
            <TouchableOpacity
              style={[styles.blueActionBtn, isBusy && { opacity: 0.6 }]}
              disabled={isBusy}
              onPress={() => handleUpdateAppointmentStatus(appt, 'Completed')}
            >
              <Ionicons name="ribbon-outline" size={15} color="#FFFFFF" />
              <Text style={styles.primaryActionText}>
                Complete & Fulfill Post
              </Text>
            </TouchableOpacity>
          )}

          {normStatus !== 'completed' && (
            <TouchableOpacity
              style={[styles.dangerOutlineBtn, isBusy && { opacity: 0.6 }]}
              disabled={isBusy}
              onPress={() => handleDeleteAppointment(appt)}
            >
              <Ionicons name="close-circle-outline" size={15} color="#C62828" />
              <Text style={styles.dangerOutlineText}>Decline</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  };

  const navItems = [
    { name: 'Overview', icon: 'grid-outline', activeIcon: 'grid' },
    { name: 'Appointments', icon: 'calendar-outline', activeIcon: 'calendar' },
    { name: 'Requests', icon: 'water-outline', activeIcon: 'water' },
    { name: 'Users', icon: 'people-outline', activeIcon: 'people' },
  ];

  return (
    <SafeAreaView style={styles.screenWrapper}>
      <StatusBar style="dark" />

      <View style={styles.topHeader}>
        <View style={styles.brandGroup}>
          <View style={styles.adminShield}>
            <Ionicons name="shield-checkmark" size={18} color="#FFFFFF" />
          </View>
          <View style={styles.brandTextWrap}>
            <Text style={styles.headerTitle} numberOfLines={1}>
              DonorMe Admin
            </Text>
            <Text style={styles.headerSubtitle} numberOfLines={1}>
              {currentAdminEmail}
            </Text>
          </View>
        </View>

        <View style={styles.headerActions}>
          <TouchableOpacity
            style={styles.syncIconBtn}
            onPress={() => fetchAllAdminData(true, false)}
          >
            <Ionicons
              name={refreshing ? 'sync' : 'refresh-outline'}
              size={19}
              color="#C62828"
            />
          </TouchableOpacity>

          <TouchableOpacity style={styles.logoutIconBtn} onPress={onLogout}>
            <Ionicons name="log-out-outline" size={18} color="#FFFFFF" />
            <Text style={styles.logoutIconText}>Logout</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.searchWrap}>
        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={18} color="#777777" />
          <TextInput
            style={styles.searchInput}
            placeholder="Search appointments, blood types, hospitals, users..."
            placeholderTextColor="#999999"
            value={searchQuery}
            onChangeText={setSearchQuery}
            returnKeyType="search"
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Ionicons name="close-circle" size={18} color="#999999" />
            </TouchableOpacity>
          )}
        </View>

        {hasActiveSearch && (
          <View style={styles.searchTrackerBar}>
            <Text style={styles.searchTrackerText}>
              Matches for "{searchQuery.trim()}":
            </Text>
            <View style={styles.searchJumpRow}>
              <TouchableOpacity
                style={[
                  styles.searchJumpChip,
                  activeTab === 'Appointments' && styles.searchJumpChipActive,
                ]}
                onPress={() => {
                  setApptFilter('All');
                  setActiveTab('Appointments');
                }}
              >
                <Text
                  style={[
                    styles.searchJumpText,
                    activeTab === 'Appointments' && styles.searchJumpTextActive,
                  ]}
                >
                  Appointments ({searchMatchedAppointments.length})
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.searchJumpChip,
                  activeTab === 'Requests' && styles.searchJumpChipActive,
                ]}
                onPress={() => {
                  setRequestFilter('All');
                  setActiveTab('Requests');
                }}
              >
                <Text
                  style={[
                    styles.searchJumpText,
                    activeTab === 'Requests' && styles.searchJumpTextActive,
                  ]}
                >
                  Requests ({searchMatchedRequests.length})
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.searchJumpChip,
                  activeTab === 'Users' && styles.searchJumpChipActive,
                ]}
                onPress={() => {
                  setUserRoleFilter('All');
                  setActiveTab('Users');
                }}
              >
                <Text
                  style={[
                    styles.searchJumpText,
                    activeTab === 'Users' && styles.searchJumpTextActive,
                  ]}
                >
                  Accounts ({searchMatchedUsers.length})
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </View>

      <ScrollView
        style={styles.scrollArea}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => fetchAllAdminData(true, false)}
            colors={['#C62828']}
            tintColor="#C62828"
          />
        }
      >
        {loading && requests.length === 0 && appointments.length === 0 ? (
          <ActivityIndicator
            size="large"
            color="#C62828"
            style={{ marginVertical: 32 }}
          />
        ) : null}

        {activeTab === 'Overview' && (
          <>
            <View style={styles.heroBanner}>
              <Text style={styles.heroTitle}>Control Center</Text>
              <Text style={styles.heroSub}>
                {stats.pendingRequestsCount} Pending Requests •{' '}
                {stats.donorsCount} Donors • {stats.requestersCount} Requesters
              </Text>
              <View style={styles.livePill}>
                <View style={styles.liveDot} />
                <Text style={styles.liveText} numberOfLines={2}>
                  {gpsStatusText}
                </Text>
              </View>
            </View>

            <View style={styles.statsGrid}>
              <TouchableOpacity
                style={styles.statBox}
                onPress={() => {
                  setRequestFilter('Pending');
                  setActiveTab('Requests');
                }}
              >
                <Text
                  style={[styles.statNum, { color: '#E65100' }]}
                  adjustsFontSizeToFit
                  numberOfLines={1}
                >
                  {stats.pendingRequestsCount}
                </Text>
                <Text style={styles.statLbl}>Pending Requests</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.statBox}
                onPress={() => {
                  setApptFilter('Confirmed');
                  setActiveTab('Appointments');
                }}
              >
                <Text
                  style={[styles.statNum, { color: '#2E7D32' }]}
                  adjustsFontSizeToFit
                  numberOfLines={1}
                >
                  {stats.confirmedAppts}
                </Text>
                <Text style={styles.statLbl}>Confirmed Appts</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.statBox}
                onPress={() => {
                  setRequestFilter('Active');
                  setActiveTab('Requests');
                }}
              >
                <Text
                  style={[styles.statNum, { color: '#C62828' }]}
                  adjustsFontSizeToFit
                  numberOfLines={1}
                >
                  {stats.activeRequests}
                </Text>
                <Text style={styles.statLbl}>Active Requests</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.statBox}
                onPress={() => {
                  setUserRoleFilter('All');
                  setActiveTab('Users');
                }}
              >
                <Text
                  style={[styles.statNum, { color: '#1565C0' }]}
                  adjustsFontSizeToFit
                  numberOfLines={1}
                >
                  {stats.donorsCount}D / {stats.requestersCount}R
                </Text>
                <Text style={styles.statLbl}>Donors & Requesters</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>
                Pending Requests from Requesters
              </Text>
              <TouchableOpacity onPress={() => setActiveTab('Requests')}>
                <Text style={styles.seeAllLink}>All Requests →</Text>
              </TouchableOpacity>
            </View>

            {pendingRequesterRequests.filter((reqItem) => {
              const requesterName =
                typeof reqItem?.requester === 'object'
                  ? reqItem?.requester?.fullName
                  : reqItem?.requesterName;
              return matchesAdminFlexibleSearch(
                [
                  reqItem?.patientName,
                  reqItem?.bloodType,
                  reqItem?.hospitalName,
                  reqItem?.location,
                  requesterName,
                  reqItem?.notes,
                  'pending',
                ],
                searchQuery
              );
            }).length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons
                  name="checkmark-done-circle-outline"
                  size={28}
                  color="#2E7D32"
                />
                <Text style={styles.emptyTitle}>No pending requests</Text>
                <Text style={styles.emptyDesc}>
                  {hasActiveSearch
                    ? 'No pending requests match your current search.'
                    : 'All requester blood posts have been reviewed.'}
                </Text>
              </View>
            ) : (
              pendingRequesterRequests
                .filter((reqItem) => {
                  const requesterName =
                    typeof reqItem?.requester === 'object'
                      ? reqItem?.requester?.fullName
                      : reqItem?.requesterName;
                  return matchesAdminFlexibleSearch(
                    [
                      reqItem?.patientName,
                      reqItem?.bloodType,
                      reqItem?.hospitalName,
                      reqItem?.location,
                      requesterName,
                      reqItem?.notes,
                      'pending',
                    ],
                    searchQuery
                  );
                })
                .map((reqItem, idx) => {
                  const id = String(reqItem?._id || reqItem?.id || idx);
                  const requesterName =
                    typeof reqItem?.requester === 'object'
                      ? reqItem?.requester?.fullName
                      : reqItem?.requesterName || 'Requester';
                  const isBusy = busyId === id;

                  return (
                    <View key={id} style={styles.card}>
                      <View style={styles.cardTopRow}>
                        <View style={styles.badgeGroup}>
                          <View style={styles.bloodBadge}>
                            <Text style={styles.bloodBadgeText}>
                              {reqItem?.bloodType || 'O+'}
                            </Text>
                          </View>
                          <Text style={styles.cardTitle} numberOfLines={1}>
                            {reqItem?.patientName || 'Patient'}
                          </Text>
                        </View>
                        <View
                          style={[
                            styles.statusPill,
                            { backgroundColor: '#FFF3E0' },
                          ]}
                        >
                          <Text
                            style={[styles.statusPillText, { color: '#E65100' }]}
                          >
                            Pending
                          </Text>
                        </View>
                      </View>

                      <Text style={styles.metaText}>
                        Requester: {requesterName} • {reqItem?.unitsNeeded || 1}{' '}
                        unit(s)
                      </Text>
                      <Text style={styles.metaText}>
                        Hospital: {reqItem?.hospitalName || 'Hospital'}
                      </Text>

                      <View style={styles.actionRow}>
                        <TouchableOpacity
                          style={[
                            styles.primaryActionBtn,
                            isBusy && { opacity: 0.6 },
                          ]}
                          disabled={isBusy}
                          onPress={() =>
                            handleConfirmPendingRequestToAppointment(reqItem)
                          }
                        >
                          <Ionicons
                            name="calendar-outline"
                            size={15}
                            color="#FFFFFF"
                          />
                          <Text style={styles.primaryActionText}>
                            Confirm → Appointments
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                })
            )}
          </>
        )}

        {activeTab === 'Appointments' && (
          <>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Appointments & Live GPS</Text>
              <Text style={styles.countText}>
                {filteredAppointments.length} total
              </Text>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterRow}
            >
              {APPT_FILTERS.map((f) => {
                const active = apptFilter === f;
                return (
                  <TouchableOpacity
                    key={f}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => setApptFilter(f)}
                  >
                    <Text
                      style={[styles.chipText, active && styles.chipTextActive]}
                    >
                      {f}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {filteredAppointments.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="calendar-outline" size={30} color="#999999" />
                <Text style={styles.emptyTitle}>No appointments found</Text>
                <Text style={styles.emptyDesc}>
                  Confirm a pending request or pull down to sync.
                </Text>
              </View>
            ) : (
              filteredAppointments.map((appt, idx) =>
                renderAppointmentCard(appt, idx)
              )
            )}
          </>
        )}

        {activeTab === 'Requests' && (
          <>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>All Blood Requests</Text>
              <Text style={styles.countText}>
                {filteredRequests.length} posts
              </Text>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterRow}
            >
              {REQUEST_FILTERS.map((f) => {
                const active = requestFilter === f;
                return (
                  <TouchableOpacity
                    key={f}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => setRequestFilter(f)}
                  >
                    <Text
                      style={[styles.chipText, active && styles.chipTextActive]}
                    >
                      {f}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {filteredRequests.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons
                  name="document-text-outline"
                  size={30}
                  color="#999999"
                />
                <Text style={styles.emptyTitle}>No blood requests found</Text>
                <Text style={styles.emptyDesc}>
                  No posts match your current filter or search.
                </Text>
              </View>
            ) : (
              filteredRequests.map((reqItem, idx) => {
                const id = String(reqItem?._id || reqItem?.id || idx);
                const statusLabel = reqItem?.status || 'Active';
                const normStatus = normalizeText(statusLabel);
                const colors = getStatusColors(statusLabel);
                const isBusy = busyId === id;
                const requesterName =
                  typeof reqItem?.requester === 'object'
                    ? reqItem?.requester?.fullName
                    : reqItem?.requesterName || 'Requester';

                return (
                  <View key={id} style={styles.card}>
                    <View style={styles.cardTopRow}>
                      <View style={styles.badgeGroup}>
                        <View style={styles.bloodBadge}>
                          <Text style={styles.bloodBadgeText}>
                            {reqItem?.bloodType || 'O+'}
                          </Text>
                        </View>
                        <Text style={styles.cardTitle} numberOfLines={1}>
                          {reqItem?.patientName || 'Patient'}
                        </Text>
                      </View>

                      <View
                        style={[
                          styles.statusPill,
                          { backgroundColor: colors.bg },
                        ]}
                      >
                        <Text
                          style={[
                            styles.statusPillText,
                            { color: colors.text },
                          ]}
                        >
                          {statusLabel}
                        </Text>
                      </View>
                    </View>

                    <Text style={styles.metaText}>
                      Posted by: {requesterName} • {reqItem?.unitsNeeded || 1}{' '}
                      unit(s)
                    </Text>
                    <Text style={styles.metaText}>
                      Hospital: {reqItem?.hospitalName || 'Hospital'}
                      {reqItem?.location ? ` (${reqItem.location})` : ''}
                    </Text>
                    {Boolean(reqItem?.notes) && (
                      <Text style={styles.notesText}>{reqItem.notes}</Text>
                    )}

                    <View style={styles.actionRow}>
                      {normStatus === 'pending' && (
                        <TouchableOpacity
                          style={[
                            styles.primaryActionBtn,
                            isBusy && { opacity: 0.6 },
                          ]}
                          disabled={isBusy}
                          onPress={() =>
                            handleConfirmPendingRequestToAppointment(reqItem)
                          }
                        >
                          <Ionicons
                            name="checkmark-circle-outline"
                            size={15}
                            color="#FFFFFF"
                          />
                          <Text style={styles.primaryActionText}>Allow</Text>
                        </TouchableOpacity>
                      )}

                      {normStatus !== 'fulfilled' && (
                        <TouchableOpacity
                          style={[
                            styles.blueActionBtn,
                            isBusy && { opacity: 0.6 },
                          ]}
                          disabled={isBusy}
                          onPress={() =>
                            handleUpdateRequestStatus(reqItem, 'Fulfilled')
                          }
                        >
                          <Ionicons
                            name="checkmark-done-outline"
                            size={15}
                            color="#FFFFFF"
                          />
                          <Text style={styles.primaryActionText}>
                            Mark Fulfilled
                          </Text>
                        </TouchableOpacity>
                      )}

                      <TouchableOpacity
                        style={[
                          styles.dangerOutlineBtn,
                          isBusy && { opacity: 0.6 },
                        ]}
                        disabled={isBusy}
                        onPress={() => handleDeleteRequest(reqItem)}
                      >
                        <Ionicons
                          name="trash-outline"
                          size={14}
                          color="#C62828"
                        />
                        <Text style={styles.dangerOutlineText}>Delete</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })
            )}
          </>
        )}

        {activeTab === 'Users' && (
          <>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Registered Accounts</Text>
              <Text style={styles.countText}>
                {filteredUsers.length} accounts
              </Text>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterRow}
            >
              {USER_ROLE_FILTERS.map((r) => {
                const active = userRoleFilter === r;
                return (
                  <TouchableOpacity
                    key={r}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => setUserRoleFilter(r)}
                  >
                    <Text
                      style={[styles.chipText, active && styles.chipTextActive]}
                    >
                      {r}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {filteredUsers.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="people-outline" size={30} color="#999999" />
                <Text style={styles.emptyTitle}>No accounts found</Text>
                <Text style={styles.emptyDesc}>
                  No registered users match the selected filter.
                </Text>
              </View>
            ) : (
              filteredUsers.map((u, idx) => {
                const id = String(u.id || idx);
                const isSelf =
                  id === currentAdminId ||
                  normalizeText(u.email) === normalizeText(currentAdminEmail);
                const roleBadgeStyle =
                  u.role === 'Admin'
                    ? { bg: '#FCE4E4', text: '#C62828' }
                    : u.role === 'Requester'
                    ? { bg: '#FFF3E0', text: '#E65100' }
                    : { bg: '#E8F5E9', text: '#2E7D32' };

                return (
                  <View key={`${u.role}-${id}-${idx}`} style={styles.card}>
                    <View style={styles.cardTopRow}>
                      <View style={styles.badgeGroup}>
                        <View style={styles.avatarCircle}>
                          <Ionicons name="person" size={15} color="#C62828" />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.cardTitle} numberOfLines={1}>
                            {u.fullName} {isSelf ? '(You)' : ''}
                          </Text>
                          <Text style={styles.metaText} numberOfLines={1}>
                            {u.email}
                          </Text>
                        </View>
                      </View>

                      <View
                        style={[
                          styles.statusPill,
                          { backgroundColor: roleBadgeStyle.bg },
                        ]}
                      >
                        <Text
                          style={[
                            styles.statusPillText,
                            { color: roleBadgeStyle.text },
                          ]}
                        >
                          {u.role}
                        </Text>
                      </View>
                    </View>

                    {u.role !== 'Admin' && (
                      <Text style={styles.metaText}>
                        Blood Type: {u.bloodType} • Phone: {u.phoneNumber}
                      </Text>
                    )}

                    {!isSelf && (
                      <View style={styles.actionRow}>
                        <TouchableOpacity
                          style={[
                            styles.dangerOutlineBtn,
                            busyId === id && { opacity: 0.6 },
                          ]}
                          disabled={busyId === id}
                          onPress={() => handleDeleteUser(u)}
                        >
                          <Ionicons
                            name="person-remove-outline"
                            size={14}
                            color="#C62828"
                          />
                          <Text style={styles.dangerOutlineText}>
                            Remove Account
                          </Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                );
              })
            )}
          </>
        )}
      </ScrollView>

      <View style={styles.bottomNav}>
        {navItems.map((item) => {
          const isActive = activeTab === item.name;
          return (
            <TouchableOpacity
              key={item.name}
              style={styles.navItem}
              activeOpacity={0.75}
              onPress={() => setActiveTab(item.name)}
            >
              <Ionicons
                name={isActive ? item.activeIcon : item.icon}
                size={21}
                color={isActive ? '#C62828' : '#888888'}
              />
              <Text
                style={[styles.navText, isActive && styles.activeNavText]}
                numberOfLines={1}
              >
                {item.name}
              </Text>
              {isActive && <View style={styles.navIndicator} />}
            </TouchableOpacity>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

const androidStatusTop =
  Platform.OS === 'android' ? RNStatusBar.currentHeight || 0 : 0;

const styles = StyleSheet.create({
  screenWrapper: {
    flex: 1,
    backgroundColor: '#F7F8FA',
    paddingTop: androidStatusTop,
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#EEEEEE',
  },
  brandGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    flex: 1,
    minWidth: 0,
  },
  brandTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  adminShield: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#C62828',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 15, fontWeight: 'bold', color: '#222222' },
  headerSubtitle: { fontSize: 11, color: '#777777' },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  syncIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#FCE4E4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoutIconBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#C62828',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
  },
  logoutIconText: { color: '#FFFFFF', fontSize: 12, fontWeight: 'bold' },
  searchWrap: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#EEEEEE',
    gap: 8,
  },
  searchBox: {
    height: 40,
    backgroundColor: '#F3F4F6',
    borderRadius: 10,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  searchInput: { flex: 1, fontSize: 13, color: '#222222', minWidth: 0 },
  searchTrackerBar: {
    backgroundColor: '#FFF8F8',
    borderWidth: 1,
    borderColor: '#F5C2C2',
    borderRadius: 10,
    padding: 8,
    gap: 6,
  },
  searchTrackerText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#444444',
  },
  searchJumpRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  searchJumpChip: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  searchJumpChipActive: {
    backgroundColor: '#C62828',
    borderColor: '#C62828',
  },
  searchJumpText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#374151',
  },
  searchJumpTextActive: {
    color: '#FFFFFF',
  },
  scrollArea: { flex: 1 },
  scrollContent: { padding: 14, paddingBottom: 96 },
  heroBanner: {
    backgroundColor: '#B71C1C',
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
  },
  heroTitle: { color: '#FFFFFF', fontSize: 19, fontWeight: 'bold', marginBottom: 4 },
  heroSub: { color: '#FFECEC', fontSize: 12, lineHeight: 18, marginBottom: 12 },
  livePill: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
  },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#2E7D32' },
  liveText: { fontSize: 11, fontWeight: 'bold', color: '#C62828', flexShrink: 1 },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 16,
  },
  statBox: {
    flexBasis: '47%',
    flexGrow: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#EEEEEE',
    paddingVertical: 14,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  statNum: { fontSize: 20, fontWeight: 'bold' },
  statLbl: { fontSize: 11, color: '#666666', marginTop: 3, textAlign: 'center' },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  sectionTitle: { fontSize: 15, fontWeight: 'bold', color: '#222222', flex: 1 },
  seeAllLink: { fontSize: 12, fontWeight: 'bold', color: '#C62828' },
  countText: { fontSize: 12, color: '#777777' },
  filterRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  chip: {
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DDDDDD',
  },
  chipActive: { backgroundColor: '#FCE4E4', borderColor: '#C62828' },
  chipText: { fontSize: 12, fontWeight: '600', color: '#555555' },
  chipTextActive: { color: '#C62828' },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#EEEEEE',
    padding: 14,
    marginBottom: 12,
    gap: 6,
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  badgeGroup: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
  bloodBadge: {
    backgroundColor: '#FCE4E4',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  bloodBadgeText: { color: '#C62828', fontWeight: 'bold', fontSize: 13 },
  avatarCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#FCE4E4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: { fontSize: 14, fontWeight: 'bold', color: '#222222', flexShrink: 1 },
  statusPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20 },
  statusPillText: { fontSize: 11, fontWeight: 'bold' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metaText: { fontSize: 12, color: '#555555', flexShrink: 1 },
  notesText: { fontSize: 12, color: '#666666', fontStyle: 'italic' },
  lockedMapBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFF8E1',
    borderWidth: 1,
    borderColor: '#FFE082',
    borderRadius: 10,
    padding: 10,
    marginTop: 4,
  },
  lockedMapText: { fontSize: 12, fontWeight: '600', color: '#E65100', flex: 1 },
  endedMapText: { color: '#2E7D32' },
  liveMapCard: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    padding: 10,
    marginTop: 4,
    gap: 8,
  },
  liveMapHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  liveMapTitle: { fontSize: 12, fontWeight: 'bold', color: '#1E293B', flex: 1 },
  realMapContainer: {
    width: '100%',
    height: 210,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#E2E8F0',
  },
  nativeMap: {
    width: '100%',
    height: 210,
  },
  coordFallbackBox: {
    padding: 12,
    borderRadius: 10,
    backgroundColor: '#E2E8F0',
  },
  coordFallbackText: { fontSize: 12, color: '#1E293B', fontWeight: '600' },
  coordSummaryRow: {
    gap: 3,
  },
  coordChipText: {
    fontSize: 11,
    color: '#334155',
    fontWeight: '600',
  },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  primaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#2E7D32',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 8,
  },
  blueActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#1565C0',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 8,
  },
  primaryActionText: { color: '#FFFFFF', fontSize: 12, fontWeight: 'bold' },
  dangerOutlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFF5F5',
    borderWidth: 1,
    borderColor: '#F5C2C2',
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderRadius: 8,
  },
  dangerOutlineText: { color: '#C62828', fontSize: 12, fontWeight: 'bold' },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#EEEEEE',
    padding: 24,
    alignItems: 'center',
    gap: 6,
  },
  emptyTitle: { fontSize: 15, fontWeight: 'bold', color: '#333333' },
  emptyDesc: { fontSize: 12, color: '#777777', textAlign: 'center' },
  bottomNav: {
    minHeight: 64,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#EEEEEE',
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 8,
    paddingBottom: Platform.OS === 'ios' ? 18 : 10,
  },
  navItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingHorizontal: 2,
  },
  navText: { fontSize: 10, color: '#888888' },
  activeNavText: { color: '#C62828', fontWeight: 'bold' },
  navIndicator: {
    position: 'absolute',
    top: -8,
    width: 24,
    height: 3,
    borderBottomLeftRadius: 3,
    borderBottomRightRadius: 3,
    backgroundColor: '#C62828',
  },
});