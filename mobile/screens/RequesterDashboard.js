import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { WebView } from 'react-native-webview';
import {
  StyleSheet,
  Text,
  View,
  SafeAreaView,
  TextInput,
  TouchableOpacity,
  ScrollView,
  RefreshControl,
  Platform,
  StatusBar as RNStatusBar,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import RequesterHomeTab from '../components/RequesterHomeTab';
import RequesterMyRequestsTab from '../components/RequesterMyRequestsTab';
import RequesterNotificationsTab from '../components/RequesterNotificationsTab';
import RequesterProfileTab from '../components/RequesterProfileTab';
import AppointmentScreen from '../components/AppointmentScreen';
import UserProfileAndChatModals from '../components/UserProfileAndChatModals';
import MessengerInboxModal from '../components/MessengerInboxModal';
import {
  normalizeText,
  mergeRegisteredAccounts,
  matchesFlexibleRequestSearch,
  matchesFlexibleAccountSearch,
} from '../utils/searchAndAccountTracker';

let ExpoLocation = null;
try {
  ExpoLocation = require('expo-location');
} catch {
  ExpoLocation = null;
}

let RNMaps = null;
try {
  RNMaps = require('react-native-maps');
} catch {
  RNMaps = null;
}

const INITIAL_NOTIFICATIONS = [
  {
    id: 'notif-req-seed-1',
    type: 'Requests',
    title: 'Requests Sync Active',
    body: 'Live updates enabled for blood requests, status changes, comments, and appointments.',
    time: 'Just now',
    unread: true,
    targetTab: 'Home',
  },
];

const formatNowTime = () => {
  const now = new Date();
  return now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

const normalizeComment = (c, reqId, idx) => ({
  id: String(c?._id || c?.id || `srv-c-${reqId}-${idx}`),
  authorId: String(c?.authorId || c?.userId || 'peer'),
  authorName: c?.authorName || c?.userName || 'Community Member',
  authorRole: c?.authorRole || 'Member',
  bloodType: c?.bloodType || 'Not specified',
  phoneNumber: c?.phoneNumber || 'Not provided',
  email: c?.email || 'Not provided',
  text: c?.text || c?.message || '',
  time: c?.time || c?.createdAt || formatNowTime(),
});

const normalizeSyncedMessage = (m, idx = 0) => {
  const senderId = String(m?.senderId || '').trim();
  const recipientId = String(m?.recipientId || '').trim();
  const text = String(m?.text || m?.message || '').trim();
  const timestamp = Number(
    m?.timestamp || Date.parse(m?.createdAt || '') || Date.now() + idx
  );
  const clientMsgId = String(
    m?.clientMsgId ||
      `${senderId}|${recipientId}|${text}|${Math.floor(timestamp / 3000)}`
  );

  return {
    id: String(m?._id || m?.id || clientMsgId),
    clientMsgId,
    senderId,
    senderName: String(m?.senderName || 'User'),
    senderRole: String(m?.senderRole || 'Member'),
    recipientId,
    recipientName: String(m?.recipientName || 'User'),
    text,
    time: String(m?.time || formatNowTime()),
    timestamp,
    read: Boolean(m?.read),
    requestId: m?.requestId || null,
  };
};

const getAppointmentId = (appt) => String(appt?._id || appt?.id || '').trim();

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

const getAppointmentLiveMapGate = (appt, nowMs = Date.now()) => {
  if (isSessionEndedByAdmin(appt)) {
    return {
      isLive: false,
      reason: 'ended_early',
      label: 'Appointment session ended — Live GPS closed',
    };
  }

  const target = parseCalendarDayParts(appt?.appointmentDate);
  if (!target) {
    return {
      isLive: false,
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
      reason: 'active_window',
      label: `Live GPS Active (${formatted} • Ends at 11:59 PM • ${formatCountdown(remainingMs)} left)`,
    };
  }

  if (nowMs < windowStartMs) {
    const untilStartMs = windowStartMs - nowMs;
    const isUnder24h = untilStartMs <= 24 * 60 * 60 * 1000;
    return {
      isLive: false,
      reason: 'upcoming',
      label: isUnder24h
        ? `Unlocks at 12:00 AM (${formatted}) • Starts in ${formatCountdown(untilStartMs)}`
        : `Unlocks at 12:00 AM on ${formatted}`,
    };
  }

  return {
    isLive: false,
    reason: 'expired',
    label: `Session window ended at 11:59 PM (${formatted}) — Live map closed`,
  };
};

const hasValidCoords = (loc) =>
  Boolean(
    loc &&
      typeof loc.latitude === 'number' &&
      typeof loc.longitude === 'number' &&
      !Number.isNaN(loc.latitude) &&
      !Number.isNaN(loc.longitude)
  );

function RequesterLiveGeoMap({
  donorLoc,
  requesterLoc,
  adminLoc,
  fallbackCoords,
}) {
  const primary =
    (hasValidCoords(requesterLoc) && requesterLoc) ||
    (hasValidCoords(donorLoc) && donorLoc) ||
    (hasValidCoords(adminLoc) && adminLoc) ||
    (hasValidCoords(fallbackCoords) && fallbackCoords) || {
      latitude: 6.9214,
      longitude: 122.079,
    };

  const iframeRef = useRef(null);

  const markersPayload = useMemo(() => {
    const list = [];
    if (hasValidCoords(requesterLoc)) {
      list.push({
        id: 'requester',
        label: 'Requester (You)',
        color: '#1565C0',
        lat: requesterLoc.latitude,
        lng: requesterLoc.longitude,
      });
    }
    if (hasValidCoords(donorLoc)) {
      list.push({
        id: 'donor',
        label: 'Donor',
        color: '#C62828',
        lat: donorLoc.latitude,
        lng: donorLoc.longitude,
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
    return list;
  }, [donorLoc, requesterLoc, adminLoc]);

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
      color: #fff; font-family: sans-serif; font-size: 11px; font-weight: 700;
      padding: 4px 8px; border-radius: 999px; border: 2px solid #fff;
      box-shadow: 0 2px 6px rgba(0,0,0,0.35); white-space: nowrap; transform: translate(-50%, -100%);
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    const map = L.map('map').setView([${primary.latitude}, ${primary.longitude}], 15);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(map);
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
      if (bounds.length > 1) map.fitBounds(bounds, { padding: [28, 28], maxZoom: 16 });
      else map.setView(bounds[0], 15);
    }
    renderPins(${serialized});
    window.addEventListener('message', (event) => {
      try {
        const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (data && Array.isArray(data.markers)) renderPins(data.markers);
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
          title="Requester Live GPS Map"
          srcDoc={mapHtml}
          style={{ width: '100%', height: 200, border: 'none', borderRadius: 10 }}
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

  return null;
}

export default function RequesterDashboard({
  currentUser,
  authToken = '',
  apiUrl = 'https://donorme-api.onrender.com/api/v1',
  activeScreen = 'Home',
  updatedRequest = null,
  onNavigate,
  onLogout,
  onSearchTrackingUpdate,
}) {
  const [activeTab, setActiveTab] = useState(
    activeScreen === 'My Requests' ||
      activeScreen === 'Appointments' ||
      activeScreen === 'Profile' ||
      activeScreen === 'Notifications'
      ? activeScreen
      : 'Home'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [requests, setRequests] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [declinedAppointmentIds, setDeclinedAppointmentIds] = useState([]);
  const [apiRegisteredUsers, setApiRegisteredUsers] = useState([]);
  const [searchTrackingHistory, setSearchTrackingHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [liveCoords, setLiveCoords] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const lastPushedCoordRef = useRef('');

  const [commentsByPost, setCommentsByPost] = useState({});
  const [expandedCommentPostId, setExpandedCommentPostId] = useState(null);
  const [commentDrafts, setCommentDrafts] = useState({});
  const [postingCommentId, setPostingCommentId] = useState(null);

  const [notifications, setNotifications] = useState(INITIAL_NOTIFICATIONS);
  const [notifFilter, setNotifFilter] = useState('All');

  const [syncedMessages, setSyncedMessages] = useState([]);
  const [showMessengerModal, setShowMessengerModal] = useState(false);
  const [messengerInitialPeer, setMessengerInitialPeer] = useState(null);
  const [messengerInitialPostContext, setMessengerInitialPostContext] =
    useState(null);

  const knownRequestIdsRef = useRef(new Set());
  const knownStatusesRef = useRef(new Map());
  const knownCommentCountsRef = useRef(new Map());
  const knownAccountKeysRef = useRef(new Set());
  const knownIncomingMsgIdsRef = useRef(new Set());
  const deletedMessageKeysRef = useRef(new Set());
  const declinedApptIdsRef = useRef(new Set());
  const isFirstFetchRef = useRef(true);
  const isFirstAccountSyncRef = useRef(true);
  const isFirstMsgSyncRef = useRef(true);
  const lastTrackedQueryRef = useRef('');

  const [menuRequest, setMenuRequest] = useState(null);
  const [profileModalUser, setProfileModalUser] = useState(null);
  const [profileModalPostContext, setProfileModalPostContext] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);

  const currentUserId = String(currentUser?.id || currentUser?._id || 'me');
  const currentUserName = currentUser?.fullName || 'Requester';

  useEffect(() => {
    const clockTimer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(clockTimer);
  }, []);

  useEffect(() => {
    if (
      activeScreen === 'Home' ||
      activeScreen === 'My Requests' ||
      activeScreen === 'Appointments' ||
      activeScreen === 'Profile' ||
      activeScreen === 'Notifications'
    ) {
      setActiveTab(activeScreen);
    }
  }, [activeScreen]);

  const getRequestId = (item) => String(item?._id || item?.id || '');

  const buildHeaders = useCallback(
    () => ({
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    }),
    [authToken]
  );

  const pushNotification = useCallback(
    (type, title, body, targetTab = 'Home') => {
      const newEntry = {
        id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        type,
        title,
        body,
        time: formatNowTime(),
        unread: true,
        targetTab,
      };
      setNotifications((prev) => [newEntry, ...prev]);
    },
    []
  );

  const filterOutDeclinedAppointments = useCallback((list) => {
    return (Array.isArray(list) ? list : []).filter((appt) => {
      const id = getAppointmentId(appt);
      if (id && declinedApptIdsRef.current.has(id)) return false;
      if (appt?.removedByRequester) return false;
      return String(appt?.status || '').toLowerCase() !== 'declined';
    });
  }, []);

  const handleAppointmentDeclined = useCallback(
    (declinedId, appt) => {
      const cleanId = String(declinedId || '').trim();
      if (cleanId) {
        declinedApptIdsRef.current.add(cleanId);
        setDeclinedAppointmentIds((prev) =>
          prev.includes(cleanId) ? prev : [...prev, cleanId]
        );
      }

      setAppointments((prev) =>
        prev.filter((item) => getAppointmentId(item) !== cleanId)
      );

      const donorLabel = appt?.donorName || appt?.donor?.fullName || 'Donor';
      pushNotification(
        'Requests',
        'Donor Appointment Declined',
        `You declined ${donorLabel}'s appointment request.`,
        'Appointments'
      );
    },
    [pushNotification]
  );

  const registeredAccounts = useMemo(
    () =>
      mergeRegisteredAccounts({
        apiUsers: apiRegisteredUsers,
        requests,
        commentsByPost,
        appointments,
        currentUser,
      }),
    [apiRegisteredUsers, requests, commentsByPost, appointments, currentUser]
  );

  const donorAccounts = useMemo(
    () => registeredAccounts.filter((acct) => acct.role === 'Donor'),
    [registeredAccounts]
  );

  const requesterAccounts = useMemo(
    () => registeredAccounts.filter((acct) => acct.role === 'Requester'),
    [registeredAccounts]
  );

  const chatContacts = useMemo(
    () =>
      registeredAccounts.filter(
        (acct) =>
          String(acct.id).toLowerCase() !== currentUserId.toLowerCase()
      ),
    [registeredAccounts, currentUserId]
  );

  const unreadMessageCount = useMemo(
    () =>
      syncedMessages.filter(
        (m) =>
          String(m?.recipientId || '').toLowerCase() ===
            currentUserId.toLowerCase() && !m?.read
      ).length,
    [syncedMessages, currentUserId]
  );

  const mergeMessagesList = useCallback((incomingList) => {
    setSyncedMessages((prev) => {
      const map = new Map();
      const addItem = (item, idx = 0) => {
        const norm = normalizeSyncedMessage(item, idx);
        if (!norm.text) return;
        if (
          deletedMessageKeysRef.current.has(String(norm.id)) ||
          deletedMessageKeysRef.current.has(String(norm.clientMsgId))
        ) {
          return;
        }

        let matchKey = null;
        for (const [k, existing] of map.entries()) {
          const sameContent =
            existing.clientMsgId === norm.clientMsgId ||
            (existing.senderId.toLowerCase() === norm.senderId.toLowerCase() &&
              existing.recipientId.toLowerCase() ===
                norm.recipientId.toLowerCase() &&
              existing.text === norm.text &&
              Math.abs((existing.timestamp || 0) - (norm.timestamp || 0)) <
                5000);
          if (sameContent) {
            matchKey = k;
            break;
          }
        }

        const key = matchKey || norm.clientMsgId;
        const existing = matchKey ? map.get(matchKey) : null;
        map.set(key, {
          ...(existing || {}),
          ...norm,
          id:
            norm.id && !String(norm.id).startsWith('local-')
              ? norm.id
              : existing?.id || norm.id,
          read: Boolean(existing?.read || norm.read),
        });
      };

      prev.forEach((p, idx) => addItem(p, idx));
      (Array.isArray(incomingList) ? incomingList : []).forEach((inc, idx) =>
        addItem(inc, idx)
      );

      return Array.from(map.values()).sort(
        (a, b) => (a.timestamp || 0) - (b.timestamp || 0)
      );
    });
  }, []);

  const fetchSyncedMessages = useCallback(async () => {
    const endpoints = [
      `${apiUrl}/messages?userId=${encodeURIComponent(currentUserId)}`,
      `${apiUrl}/messages`,
    ];

    for (const url of endpoints) {
      try {
        const res = await fetch(url, { headers: buildHeaders() });
        if (!res.ok) continue;
        const data = await res.json();
        const rawList = Array.isArray(data?.messages)
          ? data.messages
          : Array.isArray(data)
          ? data
          : null;

        if (rawList) {
          const normalizedList = rawList
            .map((m, idx) => normalizeSyncedMessage(m, idx))
            .filter(
              (m) =>
                !deletedMessageKeysRef.current.has(String(m.id)) &&
                !deletedMessageKeysRef.current.has(String(m.clientMsgId))
            );

          normalizedList.forEach((msg) => {
            const isToMe =
              String(msg.recipientId || '').toLowerCase() ===
              currentUserId.toLowerCase();
            if (isToMe && !knownIncomingMsgIdsRef.current.has(msg.clientMsgId)) {
              knownIncomingMsgIdsRef.current.add(msg.clientMsgId);
              if (!isFirstMsgSyncRef.current) {
                pushNotification(
                  'Messages',
                  `New message from ${msg.senderName}`,
                  msg.text,
                  'Notifications'
                );
              }
            }
          });

          if (isFirstMsgSyncRef.current) {
            isFirstMsgSyncRef.current = false;
          }

          mergeMessagesList(normalizedList);
          return;
        }
      } catch {
        // Keep current messages if offline
      }
    }
  }, [apiUrl, buildHeaders, currentUserId, mergeMessagesList, pushNotification]);

  const handleSendSyncedMessage = useCallback(
    async ({ recipientId, recipientName, text, postContext = null }) => {
      const cleanText = String(text || '').trim();
      const cleanRecipientId = String(recipientId || '').trim();
      if (!cleanText || !cleanRecipientId) return;

      const ts = Date.now();
      const clientMsgId = `local-${currentUserId}-${cleanRecipientId}-${ts}`;
      const localMsg = normalizeSyncedMessage({
        id: clientMsgId,
        clientMsgId,
        senderId: currentUserId,
        senderName: currentUserName,
        senderRole: currentUser?.role || 'Requester',
        recipientId: cleanRecipientId,
        recipientName: recipientName || cleanRecipientId,
        text: cleanText,
        time: formatNowTime(),
        timestamp: ts,
        read: true,
        requestId: postContext?.postId || null,
      });

      knownIncomingMsgIdsRef.current.add(clientMsgId);
      mergeMessagesList([localMsg]);

      try {
        const res = await fetch(`${apiUrl}/messages`, {
          method: 'POST',
          headers: buildHeaders(),
          body: JSON.stringify({
            clientMsgId,
            senderId: currentUserId,
            senderName: currentUserName,
            senderRole: currentUser?.role || 'Requester',
            recipientId: cleanRecipientId,
            recipientName: recipientName || cleanRecipientId,
            text: cleanText,
            message: cleanText,
            timestamp: ts,
            requestId: postContext?.postId || null,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          const saved = data?.message || data?.data || null;
          if (saved) {
            mergeMessagesList([
              {
                ...saved,
                clientMsgId: saved.clientMsgId || clientMsgId,
                timestamp: saved.timestamp || ts,
              },
            ]);
          }
        }
      } catch {
        // Keep local message if backend endpoint is offline
      }
    },
    [
      apiUrl,
      buildHeaders,
      currentUserId,
      currentUserName,
      currentUser?.role,
      mergeMessagesList,
    ]
  );

  const handleDeleteMessage = useCallback(
    async (targetMsg) => {
      const msgId = String(targetMsg?.id || targetMsg?._id || '').trim();
      const clientMsgId = String(targetMsg?.clientMsgId || '').trim();
      if (!msgId && !clientMsgId) return;

      if (msgId) deletedMessageKeysRef.current.add(msgId);
      if (clientMsgId) deletedMessageKeysRef.current.add(clientMsgId);

      setSyncedMessages((prev) =>
        prev.filter((m) => {
          const mId = String(m?.id || m?._id || '').trim();
          const mClientId = String(m?.clientMsgId || '').trim();
          const sameId = msgId && mId === msgId;
          const sameClient = clientMsgId && mClientId === clientMsgId;
          return !sameId && !sameClient;
        })
      );

      const deleteId = encodeURIComponent(msgId || clientMsgId);
      try {
        await fetch(`${apiUrl}/messages/${deleteId}`, {
          method: 'DELETE',
          headers: buildHeaders(),
        });
      } catch {
        // Keep local removal if offline
      }
    },
    [apiUrl, buildHeaders]
  );

  const handleMarkThreadRead = useCallback(
    (peerId) => {
      const cleanPeer = String(peerId || '').toLowerCase();
      if (!cleanPeer) return;
      setSyncedMessages((prev) =>
        prev.map((m) =>
          String(m?.senderId || '').toLowerCase() === cleanPeer &&
          String(m?.recipientId || '').toLowerCase() ===
            currentUserId.toLowerCase()
            ? { ...m, read: true }
            : m
        )
      );
    },
    [currentUserId]
  );

  useEffect(() => {
    const nextKeys = new Set();
    registeredAccounts.forEach((acct) => {
      const key = `${normalizeText(acct.role)}:${normalizeText(
        acct.email !== 'Not provided'
          ? acct.email
          : `${acct.id}|${acct.fullName}`
      )}`;
      nextKeys.add(key);

      if (
        !isFirstAccountSyncRef.current &&
        !knownAccountKeysRef.current.has(key) &&
        (acct.role === 'Donor' || acct.role === 'Requester')
      ) {
        pushNotification(
          'Requests',
          `New ${acct.role} Account Registered`,
          `${acct.fullName}${
            acct.bloodType !== 'Not specified' ? ` (${acct.bloodType})` : ''
          } joined as ${acct.role}.`,
          'Home'
        );
      }
    });

    if (isFirstAccountSyncRef.current && registeredAccounts.length > 0) {
      isFirstAccountSyncRef.current = false;
    }
    knownAccountKeysRef.current = nextKeys;
  }, [registeredAccounts, pushNotification]);

  const fetchRegisteredAccounts = useCallback(async () => {
    const endpoints = [`${apiUrl}/users`, `${apiUrl}/auth/users`];
    for (const endpoint of endpoints) {
      try {
        const response = await fetch(endpoint, { headers: buildHeaders() });
        if (!response.ok) continue;
        const data = await response.json();
        const rawUsers = Array.isArray(data?.users)
          ? data.users
          : Array.isArray(data?.accounts)
          ? data.accounts
          : Array.isArray(data)
          ? data
          : null;

        if (rawUsers) {
          setApiRegisteredUsers(rawUsers);
          return;
        }
      } catch {
        // Keep existing accounts if offline or endpoint is unavailable
      }
    }
  }, [apiUrl, buildHeaders]);

  const resolveRequesterProfile = useCallback(
    (item) => {
      const rawProfile =
        item?.requester && typeof item.requester === 'object'
          ? {
              id: String(item.requester._id || item.requester.id || 'user'),
              fullName: item.requester.fullName || 'Requester',
              role: item.requester.role || 'Blood Requester',
              email: item.requester.email || 'Not provided',
              bloodType:
                item.requester.bloodType || item.bloodType || 'Not specified',
              phoneNumber:
                item.requester.phoneNumber ||
                item.contactNumber ||
                'Not provided',
            }
          : {
              id: String(item?.requester || currentUserId),
              fullName: item?.requesterName || currentUserName,
              role: currentUser?.role || 'Blood Requester',
              email: currentUser?.email || 'Not provided',
              bloodType:
                item?.bloodType || currentUser?.bloodType || 'Not specified',
              phoneNumber:
                item?.contactNumber ||
                currentUser?.phoneNumber ||
                'Not provided',
            };

      const matched = registeredAccounts.find(
        (acct) =>
          (rawProfile.email !== 'Not provided' &&
            normalizeText(acct.email) === normalizeText(rawProfile.email)) ||
          (rawProfile.id &&
            normalizeText(acct.id) === normalizeText(rawProfile.id))
      );

      return {
        ...rawProfile,
        fullName: matched?.fullName || rawProfile.fullName,
        role: matched?.role || rawProfile.role,
        email:
          matched?.email && matched.email !== 'Not provided'
            ? matched.email
            : rawProfile.email,
        phoneNumber:
          matched?.phoneNumber && matched.phoneNumber !== 'Not provided'
            ? matched.phoneNumber
            : rawProfile.phoneNumber,
        bloodType:
          matched?.bloodType && matched.bloodType !== 'Not specified'
            ? matched.bloodType
            : rawProfile.bloodType,
      };
    },
    [currentUser, currentUserId, currentUserName, registeredAccounts]
  );

  const fetchAppointments = useCallback(async () => {
    try {
      const query =
        currentUserId && currentUserId !== 'me'
          ? `?userId=${encodeURIComponent(currentUserId)}`
          : '';
      const response = await fetch(`${apiUrl}/appointments${query}`, {
        headers: buildHeaders(),
      });
      if (!response.ok) return;
      const data = await response.json();
      const list = Array.isArray(data?.appointments)
        ? data.appointments
        : Array.isArray(data)
        ? data
        : [];
      setAppointments(filterOutDeclinedAppointments(list));
    } catch {
      // Keep existing appointments list if offline
    }
  }, [apiUrl, buildHeaders, currentUserId, filterOutDeclinedAppointments]);

  const activeLiveAppointments = useMemo(
    () =>
      appointments.filter((a) => getAppointmentLiveMapGate(a, nowMs).isLive),
    [appointments, nowMs]
  );

  const pushRequesterLocation = useCallback(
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
          getAppointmentId(item) === String(apptId)
            ? {
                ...item,
                requesterLocation: {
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
            role: 'requester',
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
    if (activeLiveAppointments.length === 0) return;

    let isMounted = true;
    let watcherSub = null;
    let webWatchId = null;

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
      activeLiveAppointments.forEach((appt) => {
        if (!getAppointmentLiveMapGate(appt, Date.now()).isLive) return;
        const id = getAppointmentId(appt);
        if (id) pushRequesterLocation(id, nextCoord);
      });
    };

    const startTracking = async () => {
      if (
        ExpoLocation &&
        typeof ExpoLocation.requestForegroundPermissionsAsync === 'function'
      ) {
        try {
          const perm = await ExpoLocation.requestForegroundPermissionsAsync();
          if (perm?.status === 'granted') {
            const cur = await ExpoLocation.getCurrentPositionAsync({
              accuracy: ExpoLocation.Accuracy?.High || 4,
            });
            if (cur?.coords) {
              applyCoords(cur.coords.latitude, cur.coords.longitude);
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
          // Fallback to web geolocation
        }
      }

      if (
        Platform.OS === 'web' &&
        typeof navigator !== 'undefined' &&
        navigator.geolocation
      ) {
        navigator.geolocation.getCurrentPosition(
          (pos) => applyCoords(pos.coords.latitude, pos.coords.longitude),
          () => {}
        );
        webWatchId = navigator.geolocation.watchPosition(
          (pos) => applyCoords(pos.coords.latitude, pos.coords.longitude),
          () => {},
          { enableHighAccuracy: true, maximumAge: 1000, timeout: 8000 }
        );
      }
    };

    startTracking();

    return () => {
      isMounted = false;
      if (watcherSub && typeof watcherSub.remove === 'function') watcherSub.remove();
      if (
        Platform.OS === 'web' &&
        typeof navigator !== 'undefined' &&
        navigator.geolocation &&
        webWatchId !== null
      ) {
        navigator.geolocation.clearWatch(webWatchId);
      }
    };
  }, [activeLiveAppointments, pushRequesterLocation]);

  const fetchServerNotifications = useCallback(async () => {
    if (!currentUserId || currentUserId === 'me') return;
    try {
      const response = await fetch(
        `${apiUrl}/notifications?recipientId=${encodeURIComponent(
          currentUserId
        )}`,
        { headers: buildHeaders() }
      );
      if (!response.ok) return;
      const data = await response.json();
      const serverList = Array.isArray(data?.notifications)
        ? data.notifications
        : Array.isArray(data)
        ? data
        : [];

      if (serverList.length > 0) {
        const mapped = serverList.map((n) => ({
          id: String(n._id || n.id),
          type:
            n.type === 'Comment'
              ? 'Comments'
              : n.type === 'Message'
              ? 'Messages'
              : 'Requests',
          title: n.title || 'Update',
          body: n.message || n.body || '',
          time: n.time || formatNowTime(),
          unread: !n.isRead && n.unread !== false,
          targetTab:
            n.type === 'Response' || n.type === 'Appointment'
              ? 'Appointments'
              : 'Notifications',
        }));

        setNotifications((prev) => {
          const localOnly = prev.filter((item) =>
            String(item.id).startsWith('notif-')
          );
          const mergedIds = new Set(mapped.map((m) => m.id));
          const uniqueLocal = localOnly.filter((l) => !mergedIds.has(l.id));
          return [...mapped, ...uniqueLocal];
        });
      }
    } catch {
      // Keep existing notifications if offline
    }
  }, [apiUrl, buildHeaders, currentUserId]);

  const fetchRequests = useCallback(
    async (isRefresh = false, isBackgroundPoll = false) => {
      if (!isBackgroundPoll) {
        if (isRefresh) {
          setRefreshing(true);
        } else {
          setLoading(true);
        }
      }

      try {
        const response = await fetch(`${apiUrl}/requests`, {
          headers: buildHeaders(),
        });
        const data = await response.json();

        if (response.ok) {
          const list = Array.isArray(data?.requests)
            ? data.requests
            : Array.isArray(data)
            ? data
            : [];
          setRequests(list);

          setCommentsByPost((prev) => {
            const next = { ...prev };
            list.forEach((reqItem) => {
              const rId = getRequestId(reqItem);
              if (rId && Array.isArray(reqItem.comments)) {
                if (reqItem.comments.length > 0) {
                  next[rId] = reqItem.comments.map((c, idx) =>
                    normalizeComment(c, rId, idx)
                  );
                } else if (!next[rId]) {
                  next[rId] = [];
                }
              }
            });
            return next;
          });

          const currentIds = new Set();
          list.forEach((reqItem) => {
            const rId = getRequestId(reqItem);
            if (!rId) return;
            currentIds.add(rId);

            const currentStatus = String(reqItem?.status || 'Active');
            const currentCommentCount = Array.isArray(reqItem?.comments)
              ? reqItem.comments.length
              : 0;

            if (!isFirstFetchRef.current) {
              if (!knownRequestIdsRef.current.has(rId)) {
                pushNotification(
                  'Requests',
                  `New ${reqItem.bloodType || ''} Blood Request`,
                  `${reqItem.patientName || 'Patient'} at ${
                    reqItem.hospitalName || 'Hospital'
                  } (${currentStatus})`,
                  'Home'
                );
              } else {
                const prevStatus = knownStatusesRef.current.get(rId);
                if (
                  prevStatus &&
                  prevStatus.toLowerCase() !== currentStatus.toLowerCase()
                ) {
                  pushNotification(
                    'Requests',
                    `Request Status: ${currentStatus}`,
                    `${reqItem.patientName || 'Blood Request'} is now ${currentStatus}.`,
                    'My Requests'
                  );
                }

                const prevCommentCount =
                  knownCommentCountsRef.current.get(rId) ?? 0;
                if (currentCommentCount > prevCommentCount) {
                  const latestComment =
                    reqItem.comments[reqItem.comments.length - 1];
                  const commenterName =
                    latestComment?.authorName ||
                    latestComment?.userName ||
                    'Someone';
                  const commentText =
                    latestComment?.text || latestComment?.message || '';
                  pushNotification(
                    'Comments',
                    `New comment on ${reqItem.patientName || 'Blood Request'}`,
                    `${commenterName}: "${commentText}"`,
                    'Home'
                  );
                }
              }
            }

            knownStatusesRef.current.set(rId, currentStatus);
            knownCommentCountsRef.current.set(rId, currentCommentCount);
          });

          if (isFirstFetchRef.current) {
            isFirstFetchRef.current = false;
          }
          knownRequestIdsRef.current = currentIds;
        }
      } catch {
        // Keep existing list if offline
      } finally {
        if (!isBackgroundPoll) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [apiUrl, buildHeaders, pushNotification]
  );

  const handleSaveEditedRequest = useCallback(
    async (targetItem, updatedFields) => {
      const id = getRequestId(targetItem || updatedFields);
      if (!id) return null;

      setActionLoading(true);
      try {
        const res = await fetch(`${apiUrl}/requests/${id}`, {
          method: 'PATCH',
          headers: buildHeaders(),
          body: JSON.stringify(updatedFields),
        });
        const data = await res.json().catch(() => ({}));
        const savedReq = data?.request || { ...targetItem, ...updatedFields };

        setRequests((prev) =>
          prev.map((r) => (getRequestId(r) === id ? { ...r, ...savedReq } : r))
        );
        if (savedReq?.status) {
          knownStatusesRef.current.set(id, String(savedReq.status));
        }
        pushNotification(
          'Requests',
          'Blood Request Updated',
          `${
            savedReq?.patientName || targetItem?.patientName || 'Blood Request'
          } post has been updated.`,
          'My Requests'
        );
        await fetchRequests(false, true);
        return savedReq;
      } catch {
        const fallbackSaved = { ...targetItem, ...updatedFields };
        setRequests((prev) =>
          prev.map((r) =>
            getRequestId(r) === id ? { ...r, ...fallbackSaved } : r
          )
        );
        return fallbackSaved;
      } finally {
        setActionLoading(false);
      }
    },
    [apiUrl, buildHeaders, fetchRequests, pushNotification]
  );

  useEffect(() => {
    if (!updatedRequest) return;
    const id = getRequestId(updatedRequest);
    if (!id) return;
    setRequests((prev) => {
      const exists = prev.some((r) => getRequestId(r) === id);
      if (!exists) return prev;
      return prev.map((r) =>
        getRequestId(r) === id ? { ...r, ...updatedRequest } : r
      );
    });
    if (updatedRequest?.status) {
      knownStatusesRef.current.set(id, String(updatedRequest.status));
    }
    fetchRequests(false, true);
  }, [updatedRequest, fetchRequests]);

  const handleManualSync = useCallback(() => {
    fetchRequests(true, false);
    fetchRegisteredAccounts();
    fetchAppointments();
    fetchSyncedMessages();
    fetchServerNotifications();
  }, [
    fetchRequests,
    fetchRegisteredAccounts,
    fetchAppointments,
    fetchSyncedMessages,
    fetchServerNotifications,
  ]);

  useEffect(() => {
    fetchRequests(false, false);
    fetchRegisteredAccounts();
    fetchAppointments();
    fetchSyncedMessages();
    fetchServerNotifications();
  }, [
    fetchRequests,
    fetchRegisteredAccounts,
    fetchAppointments,
    fetchSyncedMessages,
    fetchServerNotifications,
  ]);

  useEffect(() => {
    const interval = setInterval(() => {
      fetchRequests(false, true);
      fetchRegisteredAccounts();
      fetchAppointments();
      fetchSyncedMessages();
      fetchServerNotifications();
    }, 3000);
    return () => clearInterval(interval);
  }, [
    fetchRequests,
    fetchRegisteredAccounts,
    fetchAppointments,
    fetchSyncedMessages,
    fetchServerNotifications,
  ]);

  const myCreatedRequests = useMemo(() => {
    if (!currentUserId || currentUserId === 'me') return requests;
    return requests.filter((item) => {
      const ownerId =
        typeof item?.requester === 'object'
          ? item?.requester?._id || item?.requester?.id
          : item?.requester;
      return !ownerId || String(ownerId) === currentUserId;
    });
  }, [requests, currentUserId]);

  const stats = useMemo(() => {
    const total = myCreatedRequests.length;
    const active = myCreatedRequests.filter(
      (r) => normalizeText(r?.status || 'Active') === 'active'
    ).length;
    const fulfilled = myCreatedRequests.filter(
      (r) => normalizeText(r?.status || '') === 'fulfilled'
    ).length;
    return { total, active, fulfilled };
  }, [myCreatedRequests]);

  const unreadNotifCount = useMemo(
    () => notifications.filter((n) => n.unread).length,
    [notifications]
  );

  const filteredNotifications = useMemo(() => {
    if (notifFilter === 'All') return notifications;
    return notifications.filter((n) => n.type === notifFilter);
  }, [notifications, notifFilter]);

  const filteredRequests = useMemo(() => {
    return myCreatedRequests.filter((item) => {
      const itemStatus = normalizeText(item?.status || 'Active');
      const matchesStatus =
        statusFilter === 'All' || itemStatus === normalizeText(statusFilter);
      if (!matchesStatus) return false;
      if (!normalizeText(searchQuery)) return true;
      return matchesFlexibleRequestSearch(item, searchQuery, registeredAccounts);
    });
  }, [myCreatedRequests, searchQuery, statusFilter, registeredAccounts]);

  const matchedDonorAccounts = useMemo(
    () =>
      donorAccounts.filter((acct) =>
        matchesFlexibleAccountSearch(acct, searchQuery)
      ),
    [donorAccounts, searchQuery]
  );

  const matchedRequesterAccounts = useMemo(
    () =>
      requesterAccounts.filter((acct) =>
        matchesFlexibleAccountSearch(acct, searchQuery)
      ),
    [requesterAccounts, searchQuery]
  );

  const handleClearSearch = useCallback(() => {
    setSearchQuery('');
    setSearchTrackingHistory([]);
    lastTrackedQueryRef.current = '';
  }, []);

  const handleSearchTextChange = useCallback((text) => {
    setSearchQuery(text);
    if (!normalizeText(text)) {
      setSearchTrackingHistory([]);
      lastTrackedQueryRef.current = '';
    }
  }, []);

  const recordSearchTracking = useCallback(
    (rawTerm) => {
      const normalized = normalizeText(rawTerm);
      if (!normalized) {
        lastTrackedQueryRef.current = '';
        return;
      }

      const entry = {
        id: `search-${Date.now()}`,
        query: rawTerm.trim(),
        normalizedQuery: normalized,
        searchedById: currentUserId,
        searchedByName: currentUserName,
        searchedByRole: 'Requester',
        matchedRequestsCount: filteredRequests.length,
        matchedDonorAccountsCount: matchedDonorAccounts.length,
        matchedRequesterAccountsCount: matchedRequesterAccounts.length,
        totalDonorAccounts: donorAccounts.length,
        totalRequesterAccounts: requesterAccounts.length,
        timestamp: new Date().toISOString(),
        timeLabel: formatNowTime(),
      };

      setSearchTrackingHistory((prev) => {
        const next = [entry, ...prev].slice(0, 25);
        if (onSearchTrackingUpdate) {
          onSearchTrackingUpdate({
            latestSearch: entry,
            history: next,
            registeredAccounts,
            donorAccounts,
            requesterAccounts,
          });
        }
        return next;
      });
    },
    [
      currentUserId,
      currentUserName,
      filteredRequests.length,
      matchedDonorAccounts.length,
      matchedRequesterAccounts.length,
      donorAccounts,
      requesterAccounts,
      registeredAccounts,
      onSearchTrackingUpdate,
    ]
  );

  useEffect(() => {
    const normalized = normalizeText(searchQuery);
    if (!normalized) {
      lastTrackedQueryRef.current = '';
      return;
    }
    const timer = setTimeout(() => {
      if (lastTrackedQueryRef.current !== normalized) {
        lastTrackedQueryRef.current = normalized;
        recordSearchTracking(searchQuery);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [searchQuery, recordSearchTracking]);

  const handleNavigation = (tabName) => {
    setActiveTab(tabName);
    if (tabName === 'Notifications') {
      setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
      fetchServerNotifications();
    }
    if (tabName === 'Appointments') {
      fetchAppointments();
    }
    if (tabName === 'Home' || tabName === 'My Requests') {
      fetchRequests(false, true);
      fetchRegisteredAccounts();
      fetchSyncedMessages();
    }
    if (typeof onNavigate === 'function') {
      onNavigate(tabName);
    }
  };

  const handleOpenProfileFromPost = (item) => {
    const author = resolveRequesterProfile(item);
    setProfileModalPostContext({
      postId: getRequestId(item),
      patientName: item.patientName || 'Blood Request',
      bloodType: item.bloodType || 'O+',
      hospitalName: item.hospitalName || 'Hospital',
    });
    setProfileModalUser(author);
  };

  const handleOpenProfileFromCommenter = (comment, item) => {
    setProfileModalPostContext({
      postId: getRequestId(item),
      patientName: item.patientName || 'Blood Request',
      bloodType: item.bloodType || 'O+',
      hospitalName: item.hospitalName || 'Hospital',
    });
    setProfileModalUser({
      id: comment.authorId,
      fullName: comment.authorName,
      role: comment.authorRole || 'Community Member',
      bloodType: comment.bloodType || 'Not specified',
      phoneNumber: comment.phoneNumber || 'Not provided',
      email: comment.email || 'Not provided',
    });
  };

  const handleOpenMessengerInbox = (peerUser = null, postContext = null) => {
    setProfileModalUser(null);
    setMessengerInitialPeer(peerUser || null);
    setMessengerInitialPostContext(postContext || null);
    setShowMessengerModal(true);
    fetchSyncedMessages();
  };

  const handleAddComment = async (item) => {
    const reqId = getRequestId(item);
    if (!reqId) return;
    const draft = (commentDrafts[reqId] || '').trim();
    if (!draft) return;

    setPostingCommentId(reqId);
    const newComment = {
      id: `cmt-${Date.now()}`,
      authorId: currentUserId,
      authorName: currentUserName,
      authorRole: currentUser?.role || 'Blood Requester',
      bloodType: currentUser?.bloodType || 'Not specified',
      phoneNumber: currentUser?.phoneNumber || 'Not provided',
      email: currentUser?.email || 'Not provided',
      text: draft,
      time: formatNowTime(),
    };

    setCommentsByPost((prev) => {
      const updated = [...(prev[reqId] || []), newComment];
      knownCommentCountsRef.current.set(reqId, updated.length);
      return { ...prev, [reqId]: updated };
    });
    setCommentDrafts((prev) => ({ ...prev, [reqId]: '' }));
    setExpandedCommentPostId(reqId);

    try {
      const res = await fetch(`${apiUrl}/requests/${reqId}/comments`, {
        method: 'POST',
        headers: buildHeaders(),
        body: JSON.stringify({
          authorId: currentUserId,
          authorName: currentUserName,
          authorRole: currentUser?.role || 'Blood Requester',
          bloodType: currentUser?.bloodType || 'Not specified',
          phoneNumber: currentUser?.phoneNumber || 'Not provided',
          email: currentUser?.email || 'Not provided',
          text: draft,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.comments)) {
          setCommentsByPost((prev) => {
            const normalized = data.comments.map((c, idx) =>
              normalizeComment(c, reqId, idx)
            );
            knownCommentCountsRef.current.set(reqId, normalized.length);
            return { ...prev, [reqId]: normalized };
          });
        }
      }
    } catch {
      // Keep optimistic comment if offline
    } finally {
      setPostingCommentId(null);
    }

    pushNotification(
      'Comments',
      `New comment on ${item.patientName || 'Blood Request'}`,
      `${currentUserName}: "${draft}"`,
      activeTab
    );
  };

  const handleUpdateStatus = async (item, nextStatus) => {
    const id = getRequestId(item);
    setActionLoading(true);

    try {
      if (id) {
        await fetch(`${apiUrl}/requests/${id}`, {
          method: 'PATCH',
          headers: buildHeaders(),
          body: JSON.stringify({ status: nextStatus }),
        });
      }

      setRequests((prev) =>
        prev.map((r) =>
          getRequestId(r) === id ? { ...r, status: nextStatus } : r
        )
      );
      if (id) knownStatusesRef.current.set(id, nextStatus);
      setMenuRequest(null);
      pushNotification(
        'Requests',
        `Request marked ${nextStatus}`,
        `${item.patientName || 'Blood Request'} is now ${nextStatus}.`,
        'My Requests'
      );
    } catch {
      setRequests((prev) =>
        prev.map((r) =>
          getRequestId(r) === id ? { ...r, status: nextStatus } : r
        )
      );
      if (id) knownStatusesRef.current.set(id, nextStatus);
      setMenuRequest(null);
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteRequest = async (item) => {
    const id = getRequestId(item);
    setActionLoading(true);

    try {
      if (id) {
        await fetch(`${apiUrl}/requests/${id}`, {
          method: 'DELETE',
          headers: buildHeaders(),
        });
      }

      setRequests((prev) => prev.filter((r) => getRequestId(r) !== id));
      knownRequestIdsRef.current.delete(id);
      knownStatusesRef.current.delete(id);
      knownCommentCountsRef.current.delete(id);
      setMenuRequest(null);
    } catch {
      setRequests((prev) => prev.filter((r) => getRequestId(r) !== id));
      setMenuRequest(null);
    } finally {
      setActionLoading(false);
    }
  };

  const handleEditRequest = (item) => {
    setMenuRequest(null);
    if (typeof onNavigate === 'function') {
      onNavigate('EditRequest', item, handleSaveEditedRequest);
    }
  };

  const getCardProps = (item, index) => {
    const reqId = getRequestId(item) || String(index);
    return {
      reqId,
      author: resolveRequesterProfile(item),
      comments: commentsByPost[reqId] || [],
      isCommentOpen: expandedCommentPostId === reqId,
      draftValue: commentDrafts[reqId] || '',
      postingComment: postingCommentId === reqId,
      onToggleComments: (targetId) =>
        setExpandedCommentPostId((prev) => (prev === targetId ? null : targetId)),
      onChangeCommentDraft: (targetId, txt) =>
        setCommentDrafts((prev) => ({ ...prev, [targetId]: txt })),
      onSubmitComment: handleAddComment,
      onOpenPostAuthorProfile: handleOpenProfileFromPost,
      onOpenCommenterProfile: handleOpenProfileFromCommenter,
      onOpenDirectMessage: (peerUser, postContext) =>
        handleOpenMessengerInbox(peerUser, postContext),
      onOpenPostMenu: (targetItem) => setMenuRequest(targetItem),
    };
  };

  const navItems = [
    { name: 'Home', icon: 'home-outline', activeIcon: 'home' },
    {
      name: 'My Requests',
      icon: 'document-text-outline',
      activeIcon: 'document-text',
    },
    {
      name: 'Appointments',
      icon: 'calendar-outline',
      activeIcon: 'calendar',
    },
    {
      name: 'Profile',
      icon: 'person-circle-outline',
      activeIcon: 'person-circle',
    },
  ];

  const hasQuery = Boolean(normalizeText(searchQuery));

  return (
    <SafeAreaView style={styles.screenWrapper}>
      <StatusBar style="dark" />

      {activeTab === 'Home' && (
        <View style={styles.topHeader}>
          <View style={styles.searchBox}>
            <Ionicons name="search-outline" size={18} color="#777777" />
            <TextInput
              style={styles.searchInput}
              placeholder="Search blood type, description, user..."
              placeholderTextColor="#999999"
              value={searchQuery}
              onChangeText={handleSearchTextChange}
              onSubmitEditing={() => recordSearchTracking(searchQuery)}
              returnKeyType="search"
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={handleClearSearch}>
                <Ionicons name="close-circle" size={18} color="#999999" />
              </TouchableOpacity>
            )}
          </View>

          <TouchableOpacity
            style={styles.msgHeaderBtn}
            activeOpacity={0.75}
            onPress={() => handleOpenMessengerInbox(null, null)}
          >
            <Ionicons
              name="chatbubble-ellipses-outline"
              size={21}
              color="#C62828"
            />
            {unreadMessageCount > 0 && (
              <View style={styles.notifBadgeDot}>
                <Text style={styles.notifBadgeCount}>
                  {unreadMessageCount > 9 ? '9+' : unreadMessageCount}
                </Text>
              </View>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.notifBtn}
            activeOpacity={0.75}
            onPress={() => handleNavigation('Notifications')}
          >
            <Ionicons name="notifications-outline" size={22} color="#C62828" />
            {unreadNotifCount > 0 && (
              <View style={styles.notifBadgeDot}>
                <Text style={styles.notifBadgeCount}>
                  {unreadNotifCount > 9 ? '9+' : unreadNotifCount}
                </Text>
              </View>
            )}
          </TouchableOpacity>
        </View>
      )}

      {activeTab === 'Home' && hasQuery && (
        <View style={styles.searchPopunderWrap}>
          <View style={styles.trackerCard}>
            <View style={styles.trackerHeaderRow}>
              <View style={styles.trackerTitleGroup}>
                <Ionicons name="analytics-outline" size={16} color="#C62828" />
                <Text style={styles.trackerTitle}>
                  Search & Registered Accounts Tracker
                </Text>
              </View>
              <Text style={styles.trackerMetaPill}>
                {donorAccounts.length} Donors • {requesterAccounts.length}{' '}
                Requesters
              </Text>
            </View>

            <Text style={styles.trackerSummaryText}>
              Active search "{searchQuery.trim()}" matched{' '}
              {filteredRequests.length} request(s),{' '}
              {matchedDonorAccounts.length} donor account(s), and{' '}
              {matchedRequesterAccounts.length} requester account(s).
            </Text>

            {(matchedDonorAccounts.length > 0 ||
              matchedRequesterAccounts.length > 0) && (
              <View style={styles.matchedAccountsWrap}>
                {[...matchedDonorAccounts, ...matchedRequesterAccounts]
                  .slice(0, 6)
                  .map((acct) => (
                    <TouchableOpacity
                      key={`${acct.role}-${acct.id}`}
                      style={styles.matchedAccountChip}
                      onPress={() => {
                        setProfileModalPostContext(null);
                        setProfileModalUser(acct);
                      }}
                    >
                      <Text style={styles.matchedAccountName}>
                        {acct.fullName}
                      </Text>
                      <Text style={styles.matchedAccountRole}>
                        {acct.role}
                        {acct.bloodType !== 'Not specified'
                          ? ` • ${acct.bloodType}`
                          : ''}
                      </Text>
                    </TouchableOpacity>
                  ))}
              </View>
            )}
          </View>
        </View>
      )}

      {activeTab === 'Appointments' ? (
        <ScrollView
          style={styles.scrollArea}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleManualSync}
              colors={['#C62828']}
              tintColor="#C62828"
            />
          }
        >
          {appointments.map((appt, idx) => {
            const gate = getAppointmentLiveMapGate(appt, nowMs);
            const requesterLoc = hasValidCoords(appt?.requesterLocation)
              ? appt.requesterLocation
              : liveCoords;
            const donorLoc = hasValidCoords(appt?.donorLocation)
              ? appt.donorLocation
              : null;
            const adminLoc = hasValidCoords(appt?.adminLocation)
              ? appt.adminLocation
              : null;

            return (
              <View
                key={getAppointmentId(appt) || String(idx)}
                style={styles.apptMapCard}
              >
                <Text style={styles.apptMapTitle}>
                  {appt?.bloodRequest?.patientName ||
                    appt?.patientName ||
                    'Donation Appointment'}
                </Text>
                <Text style={styles.apptMapSub}>
                  Date: {appt?.appointmentDate || 'TBD'} • Status:{' '}
                  {appt?.status || 'Pending'}
                </Text>

                {!gate.isLive ? (
                  <View style={styles.lockedMapBox}>
                    <Ionicons
                      name={
                        gate.reason === 'ended_early'
                          ? 'checkmark-circle-outline'
                          : 'lock-closed-outline'
                      }
                      size={15}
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
                ) : (
                  <View style={styles.liveMapCard}>
                    <Text style={styles.liveMapTitle}>{gate.label}</Text>
                    <RequesterLiveGeoMap
                      donorLoc={donorLoc}
                      requesterLoc={requesterLoc}
                      adminLoc={adminLoc}
                      fallbackCoords={liveCoords}
                    />
                  </View>
                )}
              </View>
            );
          })}

          <AppointmentScreen
            embedded
            appointments={appointments}
            declinedAppointmentIds={declinedAppointmentIds}
            onAppointmentDeclined={handleAppointmentDeclined}
            currentUser={currentUser}
            token={authToken}
            apiUrl={apiUrl}
            onRefresh={fetchAppointments}
            onBack={() => handleNavigation('Home')}
          />
        </ScrollView>
      ) : (
        <ScrollView
          style={styles.scrollArea}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleManualSync}
              colors={['#C62828']}
              tintColor="#C62828"
            />
          }
        >
          {activeTab === 'Profile' && (
            <RequesterProfileTab
              currentUser={currentUser}
              currentUserName={currentUserName}
              onLogout={onLogout}
            />
          )}

          {activeTab === 'Notifications' && (
            <RequesterNotificationsTab
              notifFilter={notifFilter}
              onSelectNotifFilter={setNotifFilter}
              filteredNotifications={filteredNotifications}
              onSyncNow={handleManualSync}
              onMarkAllRead={() =>
                setNotifications((prev) =>
                  prev.map((n) => ({ ...n, unread: false }))
                )
              }
              onPressNotification={(notif) => {
                setNotifications((prev) =>
                  prev.map((n) =>
                    n.id === notif.id ? { ...n, unread: false } : n
                  )
                );
                if (notif.type === 'Messages') {
                  handleOpenMessengerInbox(null, null);
                } else if (notif.targetTab) {
                  handleNavigation(notif.targetTab);
                }
              }}
            />
          )}

          {activeTab === 'My Requests' && (
            <RequesterMyRequestsTab
              stats={stats}
              statusFilter={statusFilter}
              onSelectStatusFilter={setStatusFilter}
              filteredRequests={filteredRequests}
              loading={loading}
              searchQuery={searchQuery}
              renderCardProps={getCardProps}
            />
          )}

          {activeTab === 'Home' && (
            <RequesterHomeTab
              currentUserName={currentUserName}
              stats={stats}
              statusFilter={statusFilter}
              onSelectStatusFilter={setStatusFilter}
              filteredRequests={filteredRequests}
              loading={loading}
              searchQuery={searchQuery}
              refreshing={refreshing}
              onRefreshRequests={handleManualSync}
              onCreateRequestPress={() => {
                if (typeof onNavigate === 'function') {
                  onNavigate('RequestScreen');
                }
              }}
              renderCardProps={getCardProps}
            />
          )}
        </ScrollView>
      )}

      <MessengerInboxModal
        visible={showMessengerModal}
        currentUserId={currentUserId}
        currentUserName={currentUserName}
        currentUserRole={currentUser?.role || 'Requester'}
        contacts={chatContacts}
        messages={syncedMessages}
        initialPeer={messengerInitialPeer}
        initialPostContext={messengerInitialPostContext}
        onSendMessage={handleSendSyncedMessage}
        onDeleteMessage={handleDeleteMessage}
        onMarkThreadRead={handleMarkThreadRead}
        onClose={() => {
          setShowMessengerModal(false);
          setMessengerInitialPeer(null);
          setMessengerInitialPostContext(null);
        }}
      />

      <UserProfileAndChatModals
        menuRequest={menuRequest}
        actionLoading={actionLoading}
        onCloseMenu={() => setMenuRequest(null)}
        onEditRequest={handleEditRequest}
        onUpdateStatus={handleUpdateStatus}
        onDeleteRequest={handleDeleteRequest}
        profileModalUser={profileModalUser}
        profileModalPostContext={profileModalPostContext}
        onCloseProfile={() => setProfileModalUser(null)}
        onOpenDirectMessage={(peerUser, postContext) =>
          handleOpenMessengerInbox(peerUser, postContext)
        }
        activeChatPeer={null}
        activeChatPostContext={null}
        activeThreadMessages={[]}
        dmInput=""
        sendingDm={false}
        onChangeDmInput={() => {}}
        onSendDirectMessage={() => {}}
        onCloseChat={() => {}}
      />

      <View style={styles.bottomNav}>
        {navItems.map((item) => {
          const isActive = activeTab === item.name;
          return (
            <TouchableOpacity
              key={item.name}
              style={styles.navItem}
              activeOpacity={0.7}
              onPress={() => handleNavigation(item.name)}
            >
              <View style={styles.navIconWrap}>
                <Ionicons
                  name={isActive ? item.activeIcon : item.icon}
                  size={22}
                  color={isActive ? '#C62828' : '#888888'}
                />
              </View>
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
    gap: 8,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#EEEEEE',
  },
  searchBox: {
    flex: 1,
    height: 40,
    backgroundColor: '#F3F4F6',
    borderRadius: 10,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  searchInput: { flex: 1, fontSize: 13, color: '#222222', minWidth: 0 },
  msgHeaderBtn: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: '#FCE4E4',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  notifBtn: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: '#FCE4E4',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  notifBadgeDot: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#C62828',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  notifBadgeCount: { color: '#FFFFFF', fontSize: 10, fontWeight: 'bold' },
  searchPopunderWrap: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#EEEEEE',
  },
  trackerCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#F3D6D6',
    padding: 12,
    gap: 8,
  },
  trackerHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  trackerTitleGroup: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  trackerTitle: { fontSize: 12, fontWeight: 'bold', color: '#222222' },
  trackerMetaPill: {
    fontSize: 11,
    fontWeight: '700',
    color: '#C62828',
    backgroundColor: '#FCE4E4',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
  },
  trackerSummaryText: { fontSize: 12, color: '#555555', lineHeight: 17 },
  matchedAccountsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  matchedAccountChip: {
    backgroundColor: '#F7F8FA',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  matchedAccountName: { fontSize: 11, fontWeight: '700', color: '#222222' },
  matchedAccountRole: { fontSize: 10, color: '#666666' },
  scrollArea: { flex: 1 },
  scrollContent: { padding: 14, paddingBottom: 96 },
  apptMapCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#EEEEEE',
  },
  apptMapTitle: {
    fontSize: 15,
    fontWeight: 'bold',
    color: '#222222',
    marginBottom: 4,
  },
  apptMapSub: {
    fontSize: 12,
    color: '#555555',
    marginBottom: 6,
  },
  lockedMapBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFF8E1',
    borderWidth: 1,
    borderColor: '#FFE082',
    borderRadius: 10,
    padding: 10,
    marginTop: 6,
  },
  lockedMapText: { fontSize: 12, fontWeight: '600', color: '#E65100', flex: 1 },
  endedMapText: { color: '#2E7D32' },
  liveMapCard: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    padding: 10,
    marginTop: 6,
    gap: 8,
  },
  liveMapTitle: { fontSize: 12, fontWeight: 'bold', color: '#1E293B' },
  realMapContainer: {
    width: '100%',
    height: 200,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#E2E8F0',
  },
  nativeMap: { width: '100%', height: 200 },
  bottomNav: {
    minHeight: 64,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#EEEEEE',
    flexDirection: 'row',
    justifyContent: 'space-around',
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
  navIconWrap: { position: 'relative' },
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