import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  ScrollView,
  RefreshControl,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import RequesterHomeTab from '../components/RequesterHomeTab';
import RequesterMyRequestsTab from '../components/RequesterMyRequestsTab';
import RequesterNotificationsTab from '../components/RequesterNotificationsTab';
import RequesterProfileTab from '../components/RequesterProfileTab';
import UserProfileAndChatModals from '../components/UserProfileAndChatModals';

const INITIAL_NOTIFICATIONS = [
  {
    id: 'notif-seed-1',
    type: 'Requests',
    title: 'New Blood Request Nearby',
    body: 'Urgent O+ blood request posted in Zamboanga City.',
    time: 'Just now',
    unread: true,
    targetTab: 'Home',
  },
];

const formatNowTime = () => {
  const now = new Date();
  return now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

export default function RequesterDashboard({
  currentUser,
  authToken = '',
  apiUrl = 'http://localhost:5000/api/v1',
  activeScreen = 'Home',
  onNavigate,
  onLogout,
}) {
  const [activeTab, setActiveTab] = useState(
    activeScreen === 'My Requests' ||
      activeScreen === 'Profile' ||
      activeScreen === 'Notifications'
      ? activeScreen
      : 'Home'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [commentsByPost, setCommentsByPost] = useState({});
  const [expandedCommentPostId, setExpandedCommentPostId] = useState(null);
  const [commentDrafts, setCommentDrafts] = useState({});
  const [postingCommentId, setPostingCommentId] = useState(null);

  const [notifications, setNotifications] = useState(INITIAL_NOTIFICATIONS);
  const [notifFilter, setNotifFilter] = useState('All');
  const knownRequestIdsRef = useRef(new Set());
  const isFirstFetchRef = useRef(true);

  const [dmThreads, setDmThreads] = useState({});
  const [activeChatPeer, setActiveChatPeer] = useState(null);
  const [activeChatPostContext, setActiveChatPostContext] = useState(null);
  const [dmInput, setDmInput] = useState('');
  const [sendingDm, setSendingDm] = useState(false);

  const [menuRequest, setMenuRequest] = useState(null);
  const [profileModalUser, setProfileModalUser] = useState(null);
  const [profileModalPostContext, setProfileModalPostContext] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);

  const currentUserId = String(currentUser?.id || currentUser?._id || 'me');
  const currentUserName = currentUser?.fullName || 'Requester';

  useEffect(() => {
    if (
      activeScreen === 'Home' ||
      activeScreen === 'My Requests' ||
      activeScreen === 'Profile' ||
      activeScreen === 'Notifications'
    ) {
      setActiveTab(activeScreen);
    }
  }, [activeScreen]);

  const getRequestId = (item) => String(item?._id || item?.id || '');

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

  const resolveRequesterProfile = useCallback(
    (item) => {
      if (item?.requester && typeof item.requester === 'object') {
        return {
          id: String(item.requester._id || item.requester.id || 'user'),
          fullName: item.requester.fullName || 'Requester',
          role: item.requester.role || 'Blood Requester',
          email: item.requester.email || 'Not provided',
          bloodType:
            item.requester.bloodType || item.bloodType || 'Not specified',
          phoneNumber:
            item.requester.phoneNumber || item.contactNumber || 'Not provided',
        };
      }

      return {
        id: String(item?.requester || currentUserId),
        fullName: item?.requesterName || currentUserName,
        role: currentUser?.role || 'Blood Requester',
        email: currentUser?.email || 'Not provided',
        bloodType: item?.bloodType || currentUser?.bloodType || 'Not specified',
        phoneNumber:
          item?.contactNumber || currentUser?.phoneNumber || 'Not provided',
      };
    },
    [currentUser, currentUserId, currentUserName]
  );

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
        const headers = {
          Accept: 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        };
        const response = await fetch(`${apiUrl}/requests`, { headers });
        const data = await response.json();

        if (response.ok) {
          const list = Array.isArray(data)
            ? data
            : Array.isArray(data.requests)
            ? data.requests
            : [];
          setRequests(list);

          setCommentsByPost((prev) => {
            const next = { ...prev };
            list.forEach((reqItem) => {
              const rId = getRequestId(reqItem);
              if (
                rId &&
                Array.isArray(reqItem.comments) &&
                reqItem.comments.length > 0
              ) {
                next[rId] = reqItem.comments.map((c, idx) => ({
                  id: c._id || c.id || `srv-c-${rId}-${idx}`,
                  authorId: String(c.authorId || c.userId || 'peer'),
                  authorName: c.authorName || c.userName || 'Community Member',
                  authorRole: c.authorRole || 'Member',
                  bloodType: c.bloodType || 'Not specified',
                  phoneNumber: c.phoneNumber || 'Not provided',
                  email: c.email || 'Not provided',
                  text: c.text || c.message || '',
                  time: c.time || c.createdAt || formatNowTime(),
                }));
              }
            });
            return next;
          });

          const currentIds = new Set(list.map(getRequestId).filter(Boolean));
          if (!isFirstFetchRef.current) {
            list.forEach((reqItem) => {
              const rId = getRequestId(reqItem);
              if (rId && !knownRequestIdsRef.current.has(rId)) {
                pushNotification(
                  'Requests',
                  `New ${reqItem.bloodType || ''} Blood Request`,
                  `${reqItem.patientName || 'Patient'} at ${
                    reqItem.hospitalName || 'Hospital'
                  } (${reqItem.urgency || 'Urgent'})`,
                  'Home'
                );
              }
            });
          } else {
            isFirstFetchRef.current = false;
          }
          knownRequestIdsRef.current = currentIds;
        }
      } catch (error) {
        // Keep existing list if offline
      } finally {
        if (!isBackgroundPoll) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [apiUrl, authToken, pushNotification]
  );

  useEffect(() => {
    fetchRequests(false, false);
  }, [fetchRequests]);

  useEffect(() => {
    const interval = setInterval(() => {
      fetchRequests(false, true);
    }, 8000);
    return () => clearInterval(interval);
  }, [fetchRequests]);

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
      (r) => (r?.status || 'Active').toLowerCase() === 'active'
    ).length;
    const fulfilled = myCreatedRequests.filter(
      (r) => (r?.status || '').toLowerCase() === 'fulfilled'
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
    const q = searchQuery.trim().toLowerCase();

    return myCreatedRequests.filter((item) => {
      const itemStatus = (item?.status || 'Active').toLowerCase();
      const matchesStatus =
        statusFilter === 'All' || itemStatus === statusFilter.toLowerCase();

      if (!matchesStatus) return false;
      if (!q) return true;

      const patient = (item?.patientName || '').toLowerCase();
      const hospital = (item?.hospitalName || '').toLowerCase();
      const blood = (item?.bloodType || '').toLowerCase();
      const location = (item?.location || '').toLowerCase();
      const urgency = (item?.urgency || '').toLowerCase();

      return (
        patient.includes(q) ||
        hospital.includes(q) ||
        blood.includes(q) ||
        location.includes(q) ||
        urgency.includes(q)
      );
    });
  }, [myCreatedRequests, searchQuery, statusFilter]);

  const handleNavigation = (tabName) => {
    setActiveTab(tabName);
    if (tabName === 'Notifications') {
      setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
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

  const handleOpenDirectMessage = (peerUser, postContext = null) => {
    const peerKey = String(peerUser?.id || peerUser?.fullName || 'peer');
    setProfileModalUser(null);
    setActiveChatPostContext(postContext);
    setActiveChatPeer({
      id: peerKey,
      fullName: peerUser?.fullName || 'User',
      role: peerUser?.role || 'Member',
      bloodType: peerUser?.bloodType || 'Not specified',
      phoneNumber: peerUser?.phoneNumber || 'Not provided',
      email: peerUser?.email || 'Not provided',
    });

    setDmThreads((prev) => {
      if (prev[peerKey]) return prev;
      return {
        ...prev,
        [peerKey]: [
          {
            id: `dm-welcome-${peerKey}`,
            senderId: peerKey,
            senderName: peerUser?.fullName || 'User',
            text: postContext
              ? `Hi! I'm available to talk about the ${postContext.bloodType} request for ${postContext.patientName} at ${postContext.hospitalName}.`
              : 'Hi! How can I help you?',
            time: formatNowTime(),
            isMine: false,
          },
        ],
      };
    });
  };

  const handleSendDirectMessage = async () => {
    const trimmed = dmInput.trim();
    if (!trimmed || !activeChatPeer) return;

    const peerKey = activeChatPeer.id;
    const outgoingMsg = {
      id: `msg-${Date.now()}`,
      senderId: currentUserId,
      senderName: currentUserName,
      text: trimmed,
      time: formatNowTime(),
      isMine: true,
    };

    setDmThreads((prev) => ({
      ...prev,
      [peerKey]: [...(prev[peerKey] || []), outgoingMsg],
    }));
    setDmInput('');
    setSendingDm(true);

    try {
      const headers = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      };
      await fetch(`${apiUrl}/messages`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          recipientId: peerKey,
          senderId: currentUserId,
          senderName: currentUserName,
          message: trimmed,
          requestId: activeChatPostContext?.postId || null,
        }),
      }).catch(() => null);
    } finally {
      setSendingDm(false);
    }

    pushNotification(
      'Messages',
      `Message sent to ${activeChatPeer.fullName}`,
      trimmed,
      'Notifications'
    );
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

    setCommentsByPost((prev) => ({
      ...prev,
      [reqId]: [...(prev[reqId] || []), newComment],
    }));
    setCommentDrafts((prev) => ({ ...prev, [reqId]: '' }));
    setExpandedCommentPostId(reqId);

    try {
      const headers = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      };
      await fetch(`${apiUrl}/requests/${reqId}/comments`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          authorId: currentUserId,
          authorName: currentUserName,
          text: draft,
        }),
      }).catch(() => null);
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
        const headers = {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        };
        await fetch(`${apiUrl}/requests/${id}`, {
          method: 'PATCH',
          headers,
          body: JSON.stringify({ status: nextStatus }),
        });
      }

      setRequests((prev) =>
        prev.map((r) =>
          getRequestId(r) === id ? { ...r, status: nextStatus } : r
        )
      );
      setMenuRequest(null);
      pushNotification(
        'Requests',
        `Request marked ${nextStatus}`,
        `${item.patientName || 'Blood Request'} is now ${nextStatus}.`,
        'My Requests'
      );
    } catch (error) {
      setRequests((prev) =>
        prev.map((r) =>
          getRequestId(r) === id ? { ...r, status: nextStatus } : r
        )
      );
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
        const headers = {
          Accept: 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        };
        await fetch(`${apiUrl}/requests/${id}`, {
          method: 'DELETE',
          headers,
        });
      }

      setRequests((prev) => prev.filter((r) => getRequestId(r) !== id));
      setMenuRequest(null);
    } catch (error) {
      setRequests((prev) => prev.filter((r) => getRequestId(r) !== id));
      setMenuRequest(null);
    } finally {
      setActionLoading(false);
    }
  };

  const handleEditRequest = (item) => {
    setMenuRequest(null);
    if (typeof onNavigate === 'function') {
      onNavigate('EditRequest', item);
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
      onOpenDirectMessage: handleOpenDirectMessage,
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

  const activeThreadMessages = activeChatPeer
    ? dmThreads[activeChatPeer.id] || []
    : [];

  return (
    <View style={styles.screenWrapper}>
      <StatusBar style="dark" />

      {/* Top Header: Shown ONLY on the Home landing page */}
      {activeTab === 'Home' && (
        <View style={styles.topHeader}>
          <View style={styles.searchBox}>
            <Ionicons name="search-outline" size={18} color="#777777" />
            <TextInput
              style={styles.searchInput}
              placeholder="Search patient, blood type, hospital..."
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

      <ScrollView
        style={styles.scrollArea}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => fetchRequests(true, false)}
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
            onSyncNow={() => fetchRequests(true, false)}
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
              if (notif.targetTab) {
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
            onCreateRequestPress={() => {
              if (typeof onNavigate === 'function') {
                onNavigate('RequestScreen');
              }
            }}
            renderCardProps={getCardProps}
          />
        )}
      </ScrollView>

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
        onOpenDirectMessage={handleOpenDirectMessage}
        activeChatPeer={activeChatPeer}
        activeChatPostContext={activeChatPostContext}
        activeThreadMessages={activeThreadMessages}
        dmInput={dmInput}
        sendingDm={sendingDm}
        onChangeDmInput={setDmInput}
        onSendDirectMessage={handleSendDirectMessage}
        onCloseChat={() => setActiveChatPeer(null)}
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
                  size={23}
                  color={isActive ? '#C62828' : '#888888'}
                />
                {item.name === 'Notifications' && unreadNotifCount > 0 && (
                  <View style={styles.navDotBadge} />
                )}
              </View>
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
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#EEEEEE',
  },
  searchBox: {
    flex: 1,
    height: 42,
    backgroundColor: '#F3F4F6',
    borderRadius: 10,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: '#222222',
  },
  notifBtn: {
    width: 42,
    height: 42,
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
  notifBadgeCount: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: 'bold',
  },
  scrollArea: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 90,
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
  navIconWrap: {
    position: 'relative',
  },
  navDotBadge: {
    position: 'absolute',
    top: -2,
    right: -4,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#C62828',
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