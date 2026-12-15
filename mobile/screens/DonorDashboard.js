import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { WebView } from 'react-native-webview';
import {
  StyleSheet,
  Text,
  View,
  SafeAreaView,
  ScrollView,
  TouchableOpacity,
  Alert,
  StatusBar as RNStatusBar,
  ActivityIndicator,
  Modal,
  TextInput,
  Pressable,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import DonorProfile from '../components/DonorProfile';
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

const FALLBACK_API_URL = 'https://donorme-api.onrender.com/api/v1';
const STATUS_FILTERS = ['All', 'Active', 'Pending', 'Fulfilled', 'Cancelled'];
const NOTIF_FILTERS = ['All', 'Requests', 'Comments', 'Messages'];

const INITIAL_NOTIFICATIONS = [
  {
    id: 'notif-donor-seed-1',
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

const isDonorRole = (role) => normalizeText(role).includes('donor');

const extractAppointmentRequestId = (appt) =>
  String(
    appt?.bloodRequestId ||
      appt?.requestId ||
      appt?.bloodRequest?._id ||
      appt?.bloodRequest?.id ||
      appt?.request?._id ||
      appt?.request?.id ||
      ''
  ).trim();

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

function DonorLiveGeoMap({ donorLoc, requesterLoc, adminLoc, fallbackCoords }) {
  const primary =
    (hasValidCoords(donorLoc) && donorLoc) ||
    (hasValidCoords(requesterLoc) && requesterLoc) ||
    (hasValidCoords(adminLoc) && adminLoc) ||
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
        label: 'Donor (You)',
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
          title="Donor Live GPS Map"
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

const getStatusBadgeColors = (rawStatus) => {
  const normalized = normalizeText(rawStatus || 'Active');

  if (normalized === 'fulfilled') {
    return { label: 'Fulfilled', badgeBg: '#E3F2FD', textColor: '#1565C0' };
  }
  if (normalized === 'pending') {
    return { label: 'Pending', badgeBg: '#FFF3E0', textColor: '#E65100' };
  }
  if (normalized === 'cancelled' || normalized === 'canceled') {
    return { label: 'Cancelled', badgeBg: '#FCE4E4', textColor: '#C62828' };
  }
  return { label: 'Active', badgeBg: '#E8F5E9', textColor: '#2E7D32' };
};

export default function DonorDashboard({
  currentUser,
  onLogout,
  onUserUpdate,
  onSearchTrackingUpdate,
  token = '',
  apiUrl = FALLBACK_API_URL,
}) {
  const [activeTab, setActiveTab] = useState('Home');
  const [profileUser, setProfileUser] = useState(currentUser || null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [requests, setRequests] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [declinedAppointmentIds, setDeclinedAppointmentIds] = useState([]);
  const [declinedPostIds, setDeclinedPostIds] = useState([]);
  const [apiRegisteredUsers, setApiRegisteredUsers] = useState([]);
  const [donatedPostIds, setDonatedPostIds] = useState([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [searchTrackingHistory, setSearchTrackingHistory] = useState([]);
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
  const deletedCommentIdsRef = useRef(new Set());
  const deletedMessageKeysRef = useRef(new Set());
  const readNotifIdsRef = useRef(new Set());
  const seenDonorApptMetaRef = useRef(new Map());
  const hasSeededDonorApptsRef = useRef(false);
  const notifiedDeclineIdsRef = useRef(new Set());
  const isFirstFetchRef = useRef(true);
  const isFirstAccountSyncRef = useRef(true);
  const isFirstMsgSyncRef = useRef(true);
  const lastTrackedQueryRef = useRef('');

  const [profileModalUser, setProfileModalUser] = useState(null);
  const [profileModalPostContext, setProfileModalPostContext] = useState(null);

  const [selectedRequest, setSelectedRequest] = useState(null);
  const [appointmentDate, setAppointmentDate] = useState(
    new Date().toISOString().split('T')[0]
  );
  const [responseNotes, setResponseNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const clockTimer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(clockTimer);
  }, []);

  useEffect(() => {
    setProfileUser(currentUser || null);
  }, [currentUser]);

  const activeUser = profileUser || currentUser;
  const currentUserId = String(activeUser?.id || activeUser?._id || 'donor');
  const currentUserName = activeUser?.fullName || 'Donor';
  const firstName = currentUserName.split(' ')[0] || 'Donor';

  const getRequestId = (item) => String(item?._id || item?.id || '');

  const markPostAsDonated = useCallback((postId) => {
    const cleanId = String(postId || '').trim();
    if (!cleanId) return;
    setDeclinedPostIds((prev) => prev.filter((id) => id !== cleanId));
    setDonatedPostIds((prev) =>
      prev.includes(cleanId) ? prev : [...prev, cleanId]
    );
  }, []);

  const handleUserProfileUpdate = (updatedUser) => {
    setProfileUser(updatedUser);
    if (onUserUpdate) {
      onUserUpdate(updatedUser);
    }
  };

  const buildHeaders = useCallback(() => {
    const headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    return headers;
  }, [token]);

  const pushNotification = useCallback(
    (type, title, body, targetTab = 'Home') => {
      const entry = {
        id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        type,
        title,
        body,
        time: formatNowTime(),
        unread: true,
        targetTab,
      };
      setNotifications((prev) => [entry, ...prev]);
    },
    []
  );

  const clearPostDonationState = useCallback((linkedPostId) => {
    const cleanPostId = String(linkedPostId || '').trim();
    if (!cleanPostId) return;
    setDeclinedPostIds((prev) =>
      prev.includes(cleanPostId) ? prev : [...prev, cleanPostId]
    );
    setDonatedPostIds((prev) => prev.filter((id) => id !== cleanPostId));
  }, []);

  const handleDonorDeclineNotification = useCallback(
    (notif) => {
      const cleanId = String(notif?.id || '').trim();
      const linkedPostId = String(
        notif?.bloodRequestId || notif?.requestId || ''
      ).trim();

      if (cleanId) {
        notifiedDeclineIdsRef.current.add(cleanId);
        setDeclinedAppointmentIds((prev) =>
          prev.includes(cleanId) ? prev : [...prev, cleanId]
        );
        setAppointments((prev) => {
          const targetAppt = prev.find(
            (appt) => String(appt?._id || appt?.id || '').trim() === cleanId
          );
          const resolvedPostId =
            linkedPostId || extractAppointmentRequestId(targetAppt);
          if (resolvedPostId) {
            clearPostDonationState(resolvedPostId);
          }
          return prev.filter(
            (appt) => String(appt?._id || appt?.id || '').trim() !== cleanId
          );
        });
      }

      if (linkedPostId) {
        clearPostDonationState(linkedPostId);
      }

      pushNotification(
        'Requests',
        notif?.title || 'Donation Appointment Declined',
        notif?.body || 'The requester declined your donation appointment request.',
        'Appointments'
      );
    },
    [clearPostDonationState, pushNotification]
  );

  const markNotificationRead = useCallback((notifId) => {
    const cleanId = String(notifId || '').trim();
    if (cleanId) readNotifIdsRef.current.add(cleanId);
    setNotifications((prev) =>
      prev.map((n) => (n.id === cleanId ? { ...n, unread: false } : n))
    );
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => {
      prev.forEach((n) => {
        if (n?.id) readNotifIdsRef.current.add(String(n.id));
      });
      return prev.map((n) => ({ ...n, unread: false }));
    });
  }, []);

  const registeredAccounts = useMemo(
    () =>
      mergeRegisteredAccounts({
        apiUsers: apiRegisteredUsers,
        requests,
        commentsByPost,
        appointments,
        currentUser: activeUser,
      }),
    [apiRegisteredUsers, requests, commentsByPost, appointments, activeUser]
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
        senderRole: activeUser?.role || 'Donor',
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
            senderRole: activeUser?.role || 'Donor',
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
      activeUser?.role,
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
        // Try next candidate endpoint or keep fallback accounts
      }
    }
  }, [apiUrl, buildHeaders]);

  const isRequesterPost = useCallback(
    (item) => {
      const ownerObj =
        item?.requester && typeof item.requester === 'object'
          ? item.requester
          : null;
      const ownerId = ownerObj
        ? String(ownerObj._id || ownerObj.id || '')
        : String(item?.requester || item?.requesterId || '');
      const ownerRole = normalizeText(
        ownerObj?.role || item?.requesterRole || ''
      );

      if (ownerRole === 'donor') return false;
      if (ownerId && currentUserId !== 'donor' && ownerId === currentUserId) {
        return false;
      }
      return true;
    },
    [currentUserId]
  );

  const resolveRequesterProfile = useCallback(
    (item) => {
      const rawProfile =
        item?.requester && typeof item.requester === 'object'
          ? {
              id: String(item.requester._id || item.requester.id || 'requester'),
              fullName:
                item.requester.fullName || item.requesterName || 'Requester',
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
              id: String(item?.requester || item?.requesterId || 'requester'),
              fullName:
                item?.requesterName || item?.patientName || 'Blood Requester',
              role: item?.requesterRole || 'Blood Requester',
              email: item?.requesterEmail || 'Not provided',
              bloodType: item?.bloodType || 'Not specified',
              phoneNumber: item?.contactNumber || 'Not provided',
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
    [registeredAccounts]
  );

  const fetchAppointments = useCallback(async () => {
    try {
      const query =
        currentUserId && currentUserId !== 'donor'
          ? `?userId=${encodeURIComponent(currentUserId)}`
          : '';
      const response = await fetch(`${apiUrl}/appointments${query}`, {
        headers: buildHeaders(),
      });
      if (!response.ok) return;
      const data = await response.json();
      const rawList = Array.isArray(data?.appointments)
        ? data.appointments
        : Array.isArray(data)
        ? data
        : [];

      const declinedSet = new Set(declinedAppointmentIds.map(String));

      const activeList = rawList.filter((appt) => {
        const apptId = String(appt?._id || appt?.id || '').trim();
        if (apptId && declinedSet.has(apptId)) return false;
        if (appt?.removedByRequester) return false;
        const st = String(appt?.status || '').toLowerCase();
        return st !== 'declined' && st !== 'cancelled' && st !== 'canceled';
      });

      const nextMetaMap = new Map();
      activeList.forEach((appt) => {
        const apptId = String(appt?._id || appt?.id || '').trim();
        if (!apptId) return;
        nextMetaMap.set(apptId, {
          requestId: extractAppointmentRequestId(appt),
        });
      });

      if (!hasSeededDonorApptsRef.current) {
        seenDonorApptMetaRef.current = nextMetaMap;
        hasSeededDonorApptsRef.current = true;
      } else {
        seenDonorApptMetaRef.current.forEach((meta, prevId) => {
          if (
            prevId &&
            !nextMetaMap.has(prevId) &&
            !notifiedDeclineIdsRef.current.has(prevId)
          ) {
            notifiedDeclineIdsRef.current.add(prevId);
            if (meta?.requestId) {
              clearPostDonationState(meta.requestId);
            }
            pushNotification(
              'Requests',
              'Donation Appointment Declined',
              'The requester declined your donation appointment request.',
              'Appointments'
            );
          }
        });
        seenDonorApptMetaRef.current = nextMetaMap;
      }

      setAppointments(activeList);

      const extractedIds = activeList
        .map(extractAppointmentRequestId)
        .filter(Boolean);

      if (extractedIds.length > 0) {
        setDeclinedPostIds((prev) =>
          prev.filter((id) => !extractedIds.includes(String(id)))
        );
        setDonatedPostIds((prev) =>
          Array.from(new Set([...prev, ...extractedIds]))
        );
      }
    } catch {
      // Keep existing appointments list if offline
    }
  }, [
    apiUrl,
    buildHeaders,
    clearPostDonationState,
    currentUserId,
    declinedAppointmentIds,
    pushNotification,
  ]);

  const activeLiveAppointments = useMemo(
    () =>
      appointments.filter((a) => getAppointmentLiveMapGate(a, nowMs).isLive),
    [appointments, nowMs]
  );

  const pushDonorLocation = useCallback(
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
                donorLocation: {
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
            role: 'donor',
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
        const id = String(appt?._id || appt?.id || '').trim();
        if (id) pushDonorLocation(id, nextCoord);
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
  }, [activeLiveAppointments, pushDonorLocation]);

  const fetchServerNotifications = useCallback(async () => {
    if (!currentUserId || currentUserId === 'donor') return;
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
        const mapped = serverList.map((n) => {
          const id = String(n._id || n.id);
          const isReadLocally = readNotifIdsRef.current.has(id);
          return {
            id,
            type:
              n.type === 'Comment'
                ? 'Comments'
                : n.type === 'Message'
                ? 'Messages'
                : 'Requests',
            title: n.title || 'Update',
            body: n.message || n.body || '',
            time: n.time || formatNowTime(),
            unread: isReadLocally ? false : !n.isRead && n.unread !== false,
            targetTab:
              n.type === 'Response' || n.type === 'Appointment'
                ? 'Appointments'
                : 'Notifications',
          };
        });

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
          const rawList = Array.isArray(data?.requests)
            ? data.requests
            : Array.isArray(data)
            ? data
            : [];

          const requesterPosts = rawList.filter(isRequesterPost);
          setRequests(requesterPosts);

          setCommentsByPost((prev) => {
            const next = { ...prev };
            requesterPosts.forEach((reqItem) => {
              const rId = getRequestId(reqItem);
              if (rId && Array.isArray(reqItem.comments)) {
                const filteredComments = reqItem.comments
                  .map((c, idx) => normalizeComment(c, rId, idx))
                  .filter(
                    (cmt) => !deletedCommentIdsRef.current.has(String(cmt.id))
                  );
                if (filteredComments.length > 0) {
                  next[rId] = filteredComments;
                } else if (!next[rId]) {
                  next[rId] = [];
                }
              }
            });
            return next;
          });

          const currentIds = new Set();
          requesterPosts.forEach((reqItem) => {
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
                    'Donated'
                  );
                }

                const prevCommentCount =
                  knownCommentCountsRef.current.get(rId) ?? 0;
                if (currentCommentCount > prevCommentCount) {
                  const latestComment =
                    reqItem.comments[reqItem.comments.length - 1];
                  const latestId = String(
                    latestComment?._id || latestComment?.id || ''
                  );
                  if (!deletedCommentIdsRef.current.has(latestId)) {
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
    [apiUrl, buildHeaders, isRequesterPost, pushNotification]
  );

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

  const donatedIdSet = useMemo(() => {
    const declinedSet = new Set(declinedPostIds.map(String));
    const activeApptRequestIds = new Set(
      appointments.map(extractAppointmentRequestId).filter(Boolean)
    );

    const s = new Set(
      donatedPostIds
        .map(String)
        .filter((id) => !declinedSet.has(id) || activeApptRequestIds.has(id))
    );

    activeApptRequestIds.forEach((linkedId) => {
      s.add(linkedId);
    });

    return s;
  }, [donatedPostIds, declinedPostIds, appointments]);

  const donatedPosts = useMemo(() => {
    return requests.filter((item) => {
      const reqId = getRequestId(item);
      if (reqId && donatedIdSet.has(reqId)) return true;
      const postComments = commentsByPost[reqId] || item?.comments || [];
      return postComments.some(
        (c) =>
          String(c?.authorId || c?.userId || '') === currentUserId &&
          isDonorRole(c?.authorRole)
      );
    });
  }, [requests, donatedIdSet, commentsByPost, currentUserId]);

  const donatedStats = useMemo(() => {
    const totalDonated = donatedPosts.length;
    const activeDonation = donatedPosts.filter(
      (r) => normalizeText(r?.status || 'Active') === 'active'
    ).length;
    const fulfilledDonation = donatedPosts.filter(
      (r) => normalizeText(r?.status || '') === 'fulfilled'
    ).length;
    return { totalDonated, activeDonation, fulfilledDonation };
  }, [donatedPosts]);

  const stats = useMemo(() => {
    const total = requests.length;
    const active = requests.filter(
      (r) => normalizeText(r?.status || 'Active') === 'active'
    ).length;
    const fulfilled = requests.filter(
      (r) => normalizeText(r?.status || '') === 'fulfilled'
    ).length;
    return { total, active, fulfilled };
  }, [requests]);

  const unreadNotifCount = useMemo(
    () => notifications.filter((n) => n.unread).length,
    [notifications]
  );

  const filteredNotifications = useMemo(() => {
    if (notifFilter === 'All') return notifications;
    return notifications.filter((n) => n.type === notifFilter);
  }, [notifications, notifFilter]);

  const filterPostsList = useCallback(
    (sourceList, applySearch = true) => {
      const q = applySearch ? searchQuery : '';
      return sourceList.filter((item) => {
        const itemStatus = normalizeText(item?.status || 'Active');
        const matchesStatus =
          statusFilter === 'All' || itemStatus === normalizeText(statusFilter);
        if (!matchesStatus) return false;
        if (!normalizeText(q)) return true;
        return matchesFlexibleRequestSearch(item, q, registeredAccounts);
      });
    },
    [searchQuery, statusFilter, registeredAccounts]
  );

  const filteredRequests = useMemo(
    () => filterPostsList(requests, true),
    [requests, filterPostsList]
  );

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

  const filteredDonatedPosts = useMemo(
    () => filterPostsList(donatedPosts, false),
    [donatedPosts, filterPostsList]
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
        searchedByRole: 'Donor',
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
      fetchServerNotifications();
    }
    if (tabName === 'Appointments') fetchAppointments();
    if (tabName === 'Home' || tabName === 'Donated') {
      fetchRequests(false, true);
      fetchRegisteredAccounts();
      fetchSyncedMessages();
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
      authorRole: activeUser?.role || 'Blood Donor',
      bloodType: activeUser?.bloodType || 'Not specified',
      phoneNumber: activeUser?.phoneNumber || 'Not provided',
      email: activeUser?.email || 'Not provided',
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
          authorRole: activeUser?.role || 'Blood Donor',
          bloodType: activeUser?.bloodType || 'Not specified',
          phoneNumber: activeUser?.phoneNumber || 'Not provided',
          email: activeUser?.email || 'Not provided',
          text: draft,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.comments)) {
          setCommentsByPost((prev) => {
            const normalized = data.comments
              .map((c, idx) => normalizeComment(c, reqId, idx))
              .filter(
                (cmt) => !deletedCommentIdsRef.current.has(String(cmt.id))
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
      `Commented on ${item.patientName || 'Blood Request'}`,
      `${currentUserName}: "${draft}"`,
      activeTab
    );
  };

  const handleDeleteComment = useCallback(
    async (item, commentId) => {
      const reqId = getRequestId(item);
      const targetCommentId = String(commentId || '').trim();
      if (!reqId || !targetCommentId) return;

      deletedCommentIdsRef.current.add(targetCommentId);

      setCommentsByPost((prev) => {
        const current = prev[reqId] || [];
        const nextList = current.filter(
          (c) => String(c?.id || c?._id || '').trim() !== targetCommentId
        );
        knownCommentCountsRef.current.set(reqId, nextList.length);
        return { ...prev, [reqId]: nextList };
      });

      try {
        await fetch(
          `${apiUrl}/requests/${encodeURIComponent(
            reqId
          )}/comments/${encodeURIComponent(targetCommentId)}`,
          {
            method: 'DELETE',
            headers: buildHeaders(),
          }
        );
      } catch {
        // Keep local removal if offline
      }
    },
    [apiUrl, buildHeaders]
  );

  const handleRespondToRequest = async () => {
    if (!selectedRequest) return;
    if (!appointmentDate.trim()) {
      Alert.alert('Missing Date', 'Please enter your preferred donation date.');
      return;
    }

    const targetReqId = getRequestId(selectedRequest);
    const targetPatientName = selectedRequest.patientName || 'Patient';

    try {
      setSubmitting(true);
      const response = await fetch(`${apiUrl}/appointments/respond`, {
        method: 'POST',
        headers: buildHeaders(),
        body: JSON.stringify({
          bloodRequestId: targetReqId,
          donorId: currentUserId,
          donorName: currentUserName,
          appointmentDate: appointmentDate.trim(),
          notes: responseNotes.trim(),
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        Alert.alert(
          'Response Failed',
          data.message || 'Could not submit your donation response.'
        );
        return;
      }

      markPostAsDonated(targetReqId);
      if (data.appointment) {
        const createdApptId = String(
          data.appointment?._id || data.appointment?.id || ''
        ).trim();
        if (createdApptId) {
          notifiedDeclineIdsRef.current.delete(createdApptId);
          setDeclinedAppointmentIds((prev) =>
            prev.filter((id) => id !== createdApptId)
          );
          seenDonorApptMetaRef.current.set(createdApptId, {
            requestId: targetReqId,
          });
        }
        setAppointments((prev) => [data.appointment, ...prev]);
      }

      setSelectedRequest(null);
      setResponseNotes('');
      await fetchAppointments();
      setActiveTab('Donated');
      pushNotification(
        'Requests',
        'Donation Recorded',
        `You responded to ${targetPatientName}'s request for ${appointmentDate.trim()}.`,
        'Donated'
      );
      Alert.alert(
        'Donation Recorded!',
        'This post has been added to your Donated tab.'
      );
    } catch {
      Alert.alert('Connection Error', 'Could not reach the backend server.');
    } finally {
      setSubmitting(false);
    }
  };

  const navItems = [
    { name: 'Home', icon: 'home-outline', activeIcon: 'home' },
    { name: 'Donated', icon: 'heart-outline', activeIcon: 'heart' },
    { name: 'Appointments', icon: 'calendar-outline', activeIcon: 'calendar' },
    {
      name: 'Profile',
      icon: 'person-circle-outline',
      activeIcon: 'person-circle',
    },
  ];

  const renderRequestCards = (
    list,
    emptyTitle,
    emptyDesc,
    isDonatedTab = false
  ) => {
    if (list.length === 0) {
      return (
        <View style={styles.emptyCard}>
          <Ionicons name="document-text-outline" size={30} color="#999999" />
          <Text style={styles.emptyTitle}>{emptyTitle}</Text>
          <Text style={styles.emptyDesc}>{emptyDesc}</Text>
        </View>
      );
    }

    return list.map((item, idx) => {
      const reqId = getRequestId(item) || String(idx);
      const author = resolveRequesterProfile(item);
      const authorIsDonor = isDonorRole(author.role);
      const postContext = {
        postId: reqId,
        patientName: item.patientName || 'Blood Request',
        bloodType: item.bloodType || 'O+',
        hospitalName: item.hospitalName || 'Hospital',
      };
      const comments = commentsByPost[reqId] || [];
      const isCommentOpen = expandedCommentPostId === reqId;
      const draftValue = commentDrafts[reqId] || '';
      const isPosting = postingCommentId === reqId;
      const postDescription =
        item.description || item.details || item.notes || item.reason || '';

      const statusBadge = getStatusBadgeColors(item?.status);
      const isFulfilled = statusBadge.label === 'Fulfilled';
      const canDonate = statusBadge.label === 'Active';
      const alreadyDonated =
        !canDonate &&
        (isDonatedTab || (Boolean(reqId) && donatedIdSet.has(reqId)));
      const showDonateButton = !alreadyDonated;

      return (
        <View key={reqId} style={styles.postCard}>
          <View style={styles.postTopRow}>
            <View style={styles.authorLeftGroup}>
              <View style={styles.defaultAvatarCircle}>
                <Ionicons name="person" size={15} color="#C62828" />
              </View>
              <Text style={styles.authorName} numberOfLines={1}>
                {author.fullName}
              </Text>
              {authorIsDonor && (
                <View style={styles.donorBadge}>
                  <Ionicons name="water" size={10} color="#C62828" />
                  <Text style={styles.donorBadgeText}>Donor</Text>
                </View>
              )}
            </View>

            <View style={styles.rightHeaderGroup}>
              <TouchableOpacity
                style={styles.profileChipBtn}
                activeOpacity={0.75}
                onPress={() => handleOpenProfileFromPost(item)}
              >
                <Ionicons
                  name="person-circle-outline"
                  size={15}
                  color="#C62828"
                />
                <Text style={styles.profileChipText}>Profile</Text>
              </TouchableOpacity>

              <View
                style={[
                  styles.statusPill,
                  { backgroundColor: statusBadge.badgeBg },
                ]}
              >
                <Text
                  style={[
                    styles.statusPillText,
                    { color: statusBadge.textColor },
                  ]}
                >
                  {statusBadge.label}
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.bloodRow}>
            <View style={styles.bloodBadge}>
              <Text style={styles.bloodBadgeText}>
                {item.bloodType || 'O+'}
              </Text>
            </View>
            <View style={styles.urgencyBadge}>
              <Text style={styles.urgencyText}>
                {item.urgency || 'Urgent'}
              </Text>
            </View>
          </View>

          <Text style={styles.patientTitle}>
            {item.patientName || 'Patient'}
          </Text>

          {Boolean(postDescription) && (
            <Text style={styles.postDescriptionText}>{postDescription}</Text>
          )}

          <View style={styles.infoLine}>
            <Ionicons name="business-outline" size={15} color="#666666" />
            <Text style={styles.infoText}>
              {item.hospitalName || 'Hospital'}
              {item.location ? ` (${item.location})` : ''}
            </Text>
          </View>

          <View style={styles.infoLine}>
            <Ionicons name="water-outline" size={15} color="#C62828" />
            <Text style={styles.infoText}>
              {item.unitsNeeded || 1}{' '}
              {(item.unitsNeeded || 1) === 1 ? 'unit' : 'units'} needed
            </Text>
          </View>

          <View style={styles.infoLine}>
            <Ionicons name="call-outline" size={15} color="#666666" />
            <Text style={styles.infoText}>
              Contact: {item.contactNumber || author.phoneNumber}
            </Text>
          </View>

          <View style={styles.actionSection}>
            <View style={styles.actionBar}>
              <TouchableOpacity
                style={[styles.actionBtn, styles.commentActionBtn]}
                activeOpacity={0.75}
                onPress={() =>
                  setExpandedCommentPostId((prev) =>
                    prev === reqId ? null : reqId
                  )
                }
              >
                <Ionicons
                  name="chatbubble-outline"
                  size={15}
                  color="#C62828"
                />
                <Text style={styles.commentActionText} numberOfLines={1}>
                  Comments ({comments.length})
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.actionBtn, styles.messageActionBtn]}
                activeOpacity={0.75}
                onPress={() => handleOpenMessengerInbox(author, postContext)}
              >
                <Ionicons
                  name="paper-plane-outline"
                  size={15}
                  color="#1565C0"
                />
                <Text style={styles.messageActionText} numberOfLines={1}>
                  Message
                </Text>
              </TouchableOpacity>

              {showDonateButton && (
                <TouchableOpacity
                  style={[
                    styles.donateCompactBtn,
                    !canDonate && styles.donateBtnDisabled,
                  ]}
                  activeOpacity={0.8}
                  disabled={!canDonate}
                  onPress={() => setSelectedRequest(item)}
                >
                  <Ionicons
                    name={isFulfilled ? 'checkmark-circle' : 'heart'}
                    size={14}
                    color="#FFFFFF"
                  />
                  <Text style={styles.donateBtnText} numberOfLines={1}>
                    {canDonate ? 'Donate' : statusBadge.label}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </View>

          {isCommentOpen && (
            <View style={styles.commentsBox}>
              {comments.length === 0 ? (
                <Text style={styles.emptyComments}>
                  No comments yet. Start the conversation below.
                </Text>
              ) : (
                comments.map((cmt) => {
                  const commenterIsDonor = isDonorRole(cmt.authorRole);
                  return (
                    <View key={cmt.id} style={styles.commentItem}>
                      <View style={styles.commentTop}>
                        <TouchableOpacity
                          style={styles.commentAuthorRow}
                          onPress={() =>
                            handleOpenProfileFromCommenter(cmt, item)
                          }
                        >
                          <View style={styles.commentMiniAvatar}>
                            <Ionicons
                              name="person"
                              size={11}
                              color="#C62828"
                            />
                          </View>
                          <Text style={styles.commentAuthor} numberOfLines={1}>
                            {cmt.authorName}
                          </Text>
                          {commenterIsDonor && (
                            <View style={styles.donorBadge}>
                              <Ionicons
                                name="water"
                                size={9}
                                color="#C62828"
                              />
                              <Text style={styles.donorBadgeText}>Donor</Text>
                            </View>
                          )}
                        </TouchableOpacity>
                        <View style={styles.commentRightMeta}>
                          <Text style={styles.commentTime}>{cmt.time}</Text>
                          <TouchableOpacity
                            style={styles.commentDeleteBtn}
                            activeOpacity={0.75}
                            onPress={() => handleDeleteComment(item, cmt.id)}
                          >
                            <Ionicons
                              name="trash-outline"
                              size={14}
                              color="#C62828"
                            />
                          </TouchableOpacity>
                        </View>
                      </View>
                      <Text style={styles.commentBody}>{cmt.text}</Text>
                    </View>
                  );
                })
              )}

              <View style={styles.commentComposer}>
                <TextInput
                  style={styles.commentField}
                  placeholder="Write a comment..."
                  placeholderTextColor="#999999"
                  value={draftValue}
                  onChangeText={(txt) =>
                    setCommentDrafts((prev) => ({ ...prev, [reqId]: txt }))
                  }
                />
                <TouchableOpacity
                  style={styles.commentSubmit}
                  disabled={isPosting || !draftValue.trim()}
                  onPress={() => handleAddComment(item)}
                >
                  <Ionicons name="send" size={15} color="#FFFFFF" />
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>
      );
    });
  };

  const renderSearchAccountTrackerBanner = () => {
    const hasQuery = Boolean(normalizeText(searchQuery));
    if (!hasQuery) return null;

    return (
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
            {filteredRequests.length} request(s), {matchedDonorAccounts.length}{' '}
            donor account(s), and {matchedRequesterAccounts.length} requester
            account(s).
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
    );
  };

  const renderDonorHomepageContent = (list) => {
    if (loading && list.length === 0) {
      return (
        <ActivityIndicator
          size="large"
          color="#C62828"
          style={{ marginVertical: 24 }}
        />
      );
    }

    return (
      <>
        <View style={styles.heroCard}>
          <Text style={styles.greeting}>Hello, {firstName}!</Text>
          <Text style={styles.heroSubtitle}>
            Browse requester blood requests, check live status and comments,
            message requesters, or schedule a donation.
          </Text>
          <View style={styles.bloodSummaryPill}>
            <Ionicons name="water" size={16} color="#C62828" />
            <Text style={styles.bloodSummaryText}>
              Your Blood Type: {activeUser?.bloodType || 'Not set'}
            </Text>
          </View>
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
          <Text style={styles.sectionTitle}>Requester Blood Requests</Text>

          <View style={styles.sectionRightGroup}>
            <Text style={styles.countText}>
              {list.length} {list.length === 1 ? 'result' : 'results'}
            </Text>

            <TouchableOpacity
              style={styles.refreshBtn}
              activeOpacity={0.75}
              disabled={refreshing}
              onPress={handleManualSync}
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
          </View>
        </View>

        {renderRequestCards(
          list,
          'No requester posts found',
          searchQuery.trim() || statusFilter !== 'All'
            ? 'Try adjusting your search keyword, blood type, description, or status filter.'
            : 'Pull down or tap Refresh to sync requester blood requests.',
          false
        )}
      </>
    );
  };

  const renderDonatedTabContent = (list) => {
    if (loading && donatedPosts.length === 0) {
      return (
        <ActivityIndicator
          size="large"
          color="#C62828"
          style={{ marginVertical: 24 }}
        />
      );
    }

    return (
      <>
        <View style={styles.donatedHeaderBlock}>
          <Text style={styles.donatedPageTitle}>Donated</Text>
          <Text style={styles.donatedPageSubtitle}>
            Posts you have donated to and their current status.
          </Text>
        </View>

        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <Text style={styles.statNumber}>{donatedStats.totalDonated}</Text>
            <Text style={styles.statLabel}>Total Donated</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={[styles.statNumber, { color: '#2E7D32' }]}>
              {donatedStats.activeDonation}
            </Text>
            <Text style={styles.statLabel}>Active Donation</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={[styles.statNumber, { color: '#1565C0' }]}>
              {donatedStats.fulfilledDonation}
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
          <Text style={styles.sectionTitle}>Donated Posts</Text>

          <View style={styles.sectionRightGroup}>
            <Text style={styles.countText}>
              {list.length} {list.length === 1 ? 'post' : 'posts'}
            </Text>

            <TouchableOpacity
              style={styles.refreshBtn}
              activeOpacity={0.75}
              disabled={refreshing}
              onPress={handleManualSync}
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
          </View>
        </View>

        {renderRequestCards(
          list,
          'No donated posts yet',
          'Posts you schedule a donation for will appear here.',
          true
        )}
      </>
    );
  };

  const renderNotificationsTabContent = () => {
    return (
      <View>
        <View style={styles.notifHeaderCard}>
          <View style={styles.notifHeaderTop}>
            <View style={{ flex: 1 }}>
              <Text style={styles.notifPageTitle}>Notifications</Text>
              <Text style={styles.notifPageSubtitle}>
                Real-time alerts for new requests, comments, and direct messages.
              </Text>
            </View>

            <View style={styles.livePill}>
              <View style={styles.liveDot} />
              <Text style={styles.liveText}>Live</Text>
            </View>
          </View>

          <View style={styles.notifActionButtonsRow}>
            <TouchableOpacity
              style={styles.notifSyncBtn}
              activeOpacity={0.75}
              onPress={handleManualSync}
            >
              <Ionicons name="refresh-outline" size={15} color="#C62828" />
              <Text style={styles.notifSyncBtnText}>Sync Now</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.notifMarkReadBtn}
              activeOpacity={0.75}
              onPress={markAllNotificationsRead}
            >
              <Ionicons name="checkmark" size={16} color="#2E7D32" />
              <Text style={styles.notifMarkReadBtnText}>Mark All Read</Text>
            </TouchableOpacity>
          </View>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {NOTIF_FILTERS.map((cat) => {
            const active = notifFilter === cat;
            return (
              <TouchableOpacity
                key={cat}
                style={[styles.filterChip, active && styles.filterChipActive]}
                onPress={() => setNotifFilter(cat)}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    active && styles.filterChipTextActive,
                  ]}
                >
                  {cat}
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
            <Text style={styles.emptyTitle}>No notifications yet</Text>
            <Text style={styles.emptyDesc}>
              Pull down or tap Sync Now to check for live updates.
            </Text>
          </View>
        ) : (
          filteredNotifications.map((notif) => {
            const iconName =
              notif.type === 'Comments'
                ? 'chatbubble-outline'
                : notif.type === 'Messages'
                ? 'mail-outline'
                : 'water-outline';

            return (
              <TouchableOpacity
                key={notif.id}
                activeOpacity={0.8}
                style={[
                  styles.notifCard,
                  notif.unread && styles.unreadNotifCard,
                ]}
                onPress={() => {
                  markNotificationRead(notif.id);
                  if (notif.type === 'Messages') {
                    handleOpenMessengerInbox(null, null);
                  } else if (notif.targetTab) {
                    handleNavigation(notif.targetTab);
                  }
                }}
              >
                <View style={styles.notifRowInner}>
                  <View style={styles.notifLeftIconWrap}>
                    <Ionicons name={iconName} size={18} color="#E57373" />
                  </View>

                  <View style={styles.notifContentCol}>
                    <View style={styles.notifCardTopLine}>
                      <Text style={styles.notifTitle} numberOfLines={1}>
                        {notif.title}
                      </Text>
                      <Text style={styles.notifTimeText}>{notif.time}</Text>
                    </View>

                    <Text style={styles.notifBody}>{notif.body}</Text>

                    <Text style={styles.notifCategoryLabel}>
                      {notif.type || 'Requests'}
                    </Text>
                  </View>
                </View>
              </TouchableOpacity>
            );
          })
        )}
      </View>
    );
  };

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
              <View style={styles.badgeDot}>
                <Text style={styles.badgeCount}>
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
              <View style={styles.badgeDot}>
                <Text style={styles.badgeCount}>
                  {unreadNotifCount > 9 ? '9+' : unreadNotifCount}
                </Text>
              </View>
            )}
          </TouchableOpacity>
        </View>
      )}

      {activeTab === 'Home' && renderSearchAccountTrackerBanner()}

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
            const donorLoc = hasValidCoords(appt?.donorLocation)
              ? appt.donorLocation
              : liveCoords;
            const requesterLoc = hasValidCoords(appt?.requesterLocation)
              ? appt.requesterLocation
              : null;
            const adminLoc = hasValidCoords(appt?.adminLocation)
              ? appt.adminLocation
              : null;

            return (
              <View
                key={String(appt?._id || appt?.id || idx)}
                style={styles.postCard}
              >
                <Text style={styles.patientTitle}>
                  {appt?.bloodRequest?.patientName ||
                    appt?.patientName ||
                    'Donation Appointment'}
                </Text>
                <Text style={styles.infoText}>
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
                    <DonorLiveGeoMap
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
            apiUrl={apiUrl}
            token={token}
            currentUser={activeUser}
            appointments={appointments}
            declinedAppointmentIds={declinedAppointmentIds}
            onRefresh={fetchAppointments}
            onBack={() => handleNavigation('Home')}
            onDonorDeclineNotification={handleDonorDeclineNotification}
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
            <DonorProfile
              apiUrl={apiUrl}
              token={token}
              user={activeUser}
              onUserUpdate={handleUserProfileUpdate}
              onLogout={onLogout}
            />
          )}

          {activeTab === 'Notifications' && renderNotificationsTabContent()}

          {activeTab === 'Donated' &&
            renderDonatedTabContent(filteredDonatedPosts)}

          {activeTab === 'Home' &&
            renderDonorHomepageContent(filteredRequests)}
        </ScrollView>
      )}

      <MessengerInboxModal
        visible={showMessengerModal}
        currentUserId={currentUserId}
        currentUserName={currentUserName}
        currentUserRole={activeUser?.role || 'Donor'}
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
        menuRequest={null}
        actionLoading={false}
        onCloseMenu={() => {}}
        onEditRequest={() => {}}
        onUpdateStatus={() => {}}
        onDeleteRequest={() => {}}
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

      <Modal
        visible={Boolean(selectedRequest)}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedRequest(null)}
      >
        <KeyboardAvoidingView
          style={styles.modalWrapper}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => setSelectedRequest(null)}
          />
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Schedule Donation</Text>
              <TouchableOpacity onPress={() => setSelectedRequest(null)}>
                <Ionicons name="close" size={24} color="#333333" />
              </TouchableOpacity>
            </View>

            <Text style={styles.fieldLabel}>
              Patient: {selectedRequest?.patientName} (
              {selectedRequest?.bloodType})
            </Text>

            <Text style={styles.fieldLabel}>Preferred Date (YYYY-MM-DD)</Text>
            <TextInput
              style={styles.fieldInput}
              placeholder="2026-12-15"
              placeholderTextColor="#999"
              value={appointmentDate}
              onChangeText={setAppointmentDate}
            />

            <Text style={styles.fieldLabel}>Notes (Optional)</Text>
            <TextInput
              style={[styles.fieldInput, styles.notesInput]}
              placeholder="Preferred time or message to requester..."
              placeholderTextColor="#999"
              multiline
              value={responseNotes}
              onChangeText={setResponseNotes}
            />

            <TouchableOpacity
              style={[styles.submitButton, submitting && { opacity: 0.7 }]}
              disabled={submitting}
              onPress={handleRespondToRequest}
            >
              <Text style={styles.submitButtonText}>
                {submitting ? 'Submitting...' : 'Confirm Donation'}
              </Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>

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
  badgeDot: {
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
  badgeCount: { color: '#FFFFFF', fontSize: 10, fontWeight: 'bold' },
  searchPopunderWrap: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#EEEEEE',
  },
  scrollArea: { flex: 1 },
  scrollContent: { padding: 14, paddingBottom: 96 },
  lockedMapBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFF8E1',
    borderWidth: 1,
    borderColor: '#FFE082',
    borderRadius: 10,
    padding: 10,
    marginTop: 8,
  },
  lockedMapText: { fontSize: 12, fontWeight: '600', color: '#E65100', flex: 1 },
  endedMapText: { color: '#2E7D32' },
  liveMapCard: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    padding: 10,
    marginTop: 8,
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
  donatedHeaderBlock: { marginBottom: 14 },
  donatedPageTitle: { fontSize: 21, fontWeight: 'bold', color: '#222222' },
  donatedPageSubtitle: { fontSize: 13, color: '#666666', marginTop: 2 },
  notifHeaderCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#EEEEEE',
    padding: 14,
    marginBottom: 14,
    gap: 12,
  },
  notifHeaderTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  notifPageTitle: {
    fontSize: 19,
    fontWeight: 'bold',
    color: '#1F2937',
  },
  notifPageSubtitle: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 3,
    lineHeight: 17,
  },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#E8F5E9',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#2E7D32',
  },
  liveText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#2E7D32',
  },
  notifActionButtonsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  notifSyncBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
  },
  notifSyncBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#C62828',
  },
  notifMarkReadBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
  },
  notifMarkReadBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1F2937',
  },
  heroCard: {
    backgroundColor: '#B71C1C',
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
  },
  greeting: {
    color: '#FFFFFF',
    fontSize: 19,
    fontWeight: 'bold',
    marginBottom: 5,
  },
  heroSubtitle: {
    color: '#FFECEC',
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 12,
  },
  bloodSummaryPill: {
    alignSelf: 'flex-start',
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    paddingVertical: 7,
    paddingHorizontal: 11,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  bloodSummaryText: { color: '#C62828', fontWeight: 'bold', fontSize: 12 },
  statsRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  statCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#EEEEEE',
    paddingVertical: 12,
    paddingHorizontal: 4,
    alignItems: 'center',
  },
  statNumber: { fontSize: 18, fontWeight: 'bold', color: '#222222' },
  statLabel: {
    fontSize: 11,
    color: '#777777',
    marginTop: 2,
    textAlign: 'center',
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
  filterRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  filterChip: {
    paddingVertical: 7,
    paddingHorizontal: 13,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DDDDDD',
  },
  filterChipActive: { backgroundColor: '#FCE4E4', borderColor: '#C62828' },
  filterChipText: { fontSize: 12, fontWeight: '600', color: '#555555' },
  filterChipTextActive: { color: '#C62828' },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 10,
  },
  sectionTitle: { fontSize: 15, fontWeight: 'bold', color: '#222222', flexShrink: 1 },
  sectionRightGroup: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  countText: { fontSize: 12, color: '#777777' },
  refreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FCE4E4',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
  },
  refreshBtnText: { color: '#C62828', fontSize: 11, fontWeight: 'bold' },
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
  postCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#EEEEEE',
  },
  postTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    marginBottom: 10,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  authorLeftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    minWidth: 0,
    gap: 6,
  },
  defaultAvatarCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#FCE4E4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  authorName: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: 'bold',
    color: '#222222',
  },
  donorBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#FCE4E4',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 12,
  },
  donorBadgeText: { fontSize: 10, fontWeight: '700', color: '#C62828' },
  rightHeaderGroup: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  profileChipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 20,
    backgroundColor: '#FCE4E4',
  },
  profileChipText: { fontSize: 11, fontWeight: '700', color: '#C62828' },
  statusPill: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 20 },
  statusPillText: { fontSize: 11, fontWeight: 'bold' },
  bloodRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  bloodBadge: {
    backgroundColor: '#FCE4E4',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  bloodBadgeText: { color: '#C62828', fontWeight: 'bold', fontSize: 14 },
  urgencyBadge: {
    backgroundColor: '#FFF3E0',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 16,
  },
  urgencyText: { color: '#E65100', fontSize: 11, fontWeight: 'bold' },
  patientTitle: {
    fontSize: 15,
    fontWeight: 'bold',
    color: '#222222',
    marginBottom: 6,
  },
  postDescriptionText: {
    fontSize: 13,
    color: '#444444',
    lineHeight: 18,
    marginBottom: 8,
  },
  infoLine: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginBottom: 5,
  },
  infoText: { fontSize: 12, color: '#555555', flex: 1, lineHeight: 17 },
  actionSection: {
    marginTop: 12,
  },
  actionBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  actionBtn: {
    flexGrow: 1,
    minWidth: 96,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 9,
    paddingHorizontal: 8,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  commentActionBtn: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E5E7EB',
  },
  commentActionText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#C62828',
  },
  messageActionBtn: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E5E7EB',
  },
  messageActionText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#1565C0',
  },
  donateCompactBtn: {
    flexGrow: 1,
    minWidth: 84,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: '#C62828',
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  donateBtnDisabled: {
    backgroundColor: '#9E9E9E',
  },
  donateBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: 'bold',
  },
  commentsBox: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F0F0F0',
  },
  emptyComments: { fontSize: 12, color: '#888888', marginBottom: 8 },
  commentItem: {
    backgroundColor: '#F7F8FA',
    borderRadius: 10,
    padding: 10,
    marginBottom: 8,
  },
  commentTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  commentAuthorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flex: 1,
    minWidth: 0,
  },
  commentMiniAvatar: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#FCE4E4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  commentAuthor: { fontSize: 12, fontWeight: 'bold', color: '#C62828', flexShrink: 1 },
  commentRightMeta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  commentTime: { fontSize: 10, color: '#999999' },
  commentDeleteBtn: { padding: 3 },
  commentBody: { fontSize: 12, color: '#333333' },
  commentComposer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  commentField: {
    flex: 1,
    height: 38,
    borderWidth: 1,
    borderColor: '#E0E0E0',
    borderRadius: 18,
    paddingHorizontal: 12,
    fontSize: 12,
    color: '#222222',
    backgroundColor: '#FFFFFF',
  },
  commentSubmit: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#C62828',
    alignItems: 'center',
    justifyContent: 'center',
  },
  notifCard: {
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#EEEEEE',
    backgroundColor: '#FFFFFF',
    marginBottom: 10,
  },
  unreadNotifCard: {
    borderColor: '#F2B8B5',
    backgroundColor: '#FFF9F9',
  },
  notifRowInner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  notifLeftIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FDECEC',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  notifContentCol: {
    flex: 1,
  },
  notifCardTopLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  notifTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: 'bold',
    color: '#1F2937',
  },
  notifTimeText: {
    fontSize: 11,
    color: '#9CA3AF',
  },
  notifBody: {
    fontSize: 13,
    color: '#4B5563',
    marginTop: 3,
    lineHeight: 18,
  },
  notifCategoryLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#C62828',
    marginTop: 6,
  },
  modalWrapper: { flex: 1, justifyContent: 'flex-end' },
  modalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    maxHeight: '88%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  modalTitle: { fontSize: 18, fontWeight: 'bold', color: '#222222' },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#333333',
    marginBottom: 6,
  },
  fieldInput: {
    borderWidth: 1,
    borderColor: '#DDDDDD',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
    color: '#222222',
    marginBottom: 14,
  },
  notesInput: { height: 75, textAlignVertical: 'top' },
  submitButton: {
    backgroundColor: '#C62828',
    borderRadius: 10,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 4,
    marginBottom: 12,
  },
  submitButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: 'bold' },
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