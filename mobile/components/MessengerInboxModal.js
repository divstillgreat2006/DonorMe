import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  Modal,
  TouchableOpacity,
  TextInput,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Pressable,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export default function MessengerInboxModal({
  visible,
  currentUserId,
  currentUserName,
  currentUserRole = 'Member',
  contacts = [],
  messages = [],
  initialPeer = null,
  initialPostContext = null,
  onSendMessage,
  onMarkThreadRead,
  onClose,
}) {
  const [selectedPeer, setSelectedPeer] = useState(initialPeer || null);
  const [threadPostContext, setThreadPostContext] = useState(
    initialPostContext || null
  );
  const [searchContact, setSearchContact] = useState('');
  const [draftText, setDraftText] = useState('');
  const [sending, setSending] = useState(false);
  const scrollRef = useRef(null);

  useEffect(() => {
    if (visible) {
      setSelectedPeer(initialPeer || null);
      setThreadPostContext(initialPostContext || null);
      setSearchContact('');
      setDraftText('');
    }
  }, [visible, initialPeer, initialPostContext]);

  const myId = String(currentUserId || 'me').trim();

  const conversations = useMemo(() => {
    const map = new Map();

    const ensureEntry = (peerId, fallbackInfo = {}) => {
      const cleanId = String(peerId || '').trim();
      if (!cleanId || cleanId.toLowerCase() === myId.toLowerCase()) return null;

      if (!map.has(cleanId)) {
        const matchedContact = (Array.isArray(contacts) ? contacts : []).find(
          (c) =>
            String(c?.id || '').trim().toLowerCase() === cleanId.toLowerCase() ||
            (c?.email &&
              c.email !== 'Not provided' &&
              String(c.email).trim().toLowerCase() === cleanId.toLowerCase())
        );

        map.set(cleanId, {
          peerId: cleanId,
          fullName:
            matchedContact?.fullName || fallbackInfo?.fullName || cleanId,
          role:
            matchedContact?.role || fallbackInfo?.role || 'Community Member',
          bloodType:
            matchedContact?.bloodType ||
            fallbackInfo?.bloodType ||
            'Not specified',
          lastMessage: 'Start a conversation',
          lastTime: '',
          lastTimestamp: 0,
          unreadCount: 0,
        });
      }
      return map.get(cleanId);
    };

    (Array.isArray(contacts) ? contacts : []).forEach((c) => {
      if (c?.id) ensureEntry(String(c.id), c);
    });

    (Array.isArray(messages) ? messages : []).forEach((msg) => {
      const senderId = String(msg?.senderId || '').trim();
      const recipientId = String(msg?.recipientId || '').trim();
      const isIncoming =
        recipientId.toLowerCase() === myId.toLowerCase() &&
        senderId.toLowerCase() !== myId.toLowerCase();
      const isOutgoing =
        senderId.toLowerCase() === myId.toLowerCase() &&
        recipientId.toLowerCase() !== myId.toLowerCase();

      if (!isIncoming && !isOutgoing) return;

      const peerId = isIncoming ? senderId : recipientId;
      const entry = ensureEntry(peerId, {
        fullName: isIncoming
          ? msg?.senderName || peerId
          : msg?.recipientName || peerId,
        role: isIncoming ? msg?.senderRole || 'Member' : 'Member',
      });
      if (!entry) return;

      const text = String(msg?.text || msg?.message || '');
      const time = String(msg?.time || '');
      const ts = Number(msg?.timestamp || 0);

      if (ts >= entry.lastTimestamp) {
        entry.lastTimestamp = ts;
        entry.lastMessage = text || entry.lastMessage;
        entry.lastTime = time || entry.lastTime;
      }
      if (isIncoming && !msg?.read) {
        entry.unreadCount += 1;
      }
    });

    return Array.from(map.values()).sort((a, b) => {
      if (b.unreadCount !== a.unreadCount) return b.unreadCount - a.unreadCount;
      if (b.lastTimestamp !== a.lastTimestamp) {
        return b.lastTimestamp - a.lastTimestamp;
      }
      return a.fullName.localeCompare(b.fullName);
    });
  }, [contacts, messages, myId]);

  const filteredConversations = useMemo(() => {
    const q = searchContact.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((conv) =>
      [conv.fullName, conv.role, conv.bloodType, conv.lastMessage]
        .filter(Boolean)
        .some((field) => String(field).toLowerCase().includes(q))
    );
  }, [conversations, searchContact]);

  const activeConversation = useMemo(() => {
    if (!selectedPeer) return null;
    const peerId = String(selectedPeer.id || selectedPeer.peerId || '').trim();
    const found = conversations.find(
      (c) => String(c.peerId).toLowerCase() === peerId.toLowerCase()
    );

    const threadMsgs = (Array.isArray(messages) ? messages : []).filter(
      (msg) => {
        const s = String(msg?.senderId || '').trim().toLowerCase();
        const r = String(msg?.recipientId || '').trim().toLowerCase();
        const p = peerId.toLowerCase();
        return (
          (s === myId.toLowerCase() && r === p) ||
          (s === p && r === myId.toLowerCase())
        );
      }
    );

    return {
      peerId,
      fullName: found?.fullName || selectedPeer.fullName || 'User',
      role: found?.role || selectedPeer.role || 'Community Member',
      bloodType: found?.bloodType || selectedPeer.bloodType || 'Not specified',
      messages: threadMsgs,
    };
  }, [selectedPeer, conversations, messages, myId]);

  useEffect(() => {
    if (activeConversation?.peerId && onMarkThreadRead) {
      onMarkThreadRead(activeConversation.peerId);
    }
  }, [activeConversation?.peerId, onMarkThreadRead]);

  useEffect(() => {
    if (scrollRef.current) {
      setTimeout(() => {
        scrollRef.current?.scrollToEnd?.({ animated: true });
      }, 80);
    }
  }, [activeConversation?.messages?.length, selectedPeer]);

  const handleOpenPeerThread = (conv) => {
    setSelectedPeer({
      id: conv.peerId,
      fullName: conv.fullName,
      role: conv.role,
      bloodType: conv.bloodType,
    });
    if (onMarkThreadRead) {
      onMarkThreadRead(conv.peerId);
    }
  };

  const handleSend = async () => {
    const trimmed = draftText.trim();
    if (!trimmed || !activeConversation || sending) return;

    setSending(true);
    setDraftText('');
    try {
      if (onSendMessage) {
        await onSendMessage({
          recipientId: activeConversation.peerId,
          recipientName: activeConversation.fullName,
          senderId: myId,
          senderName: currentUserName,
          senderRole: currentUserRole,
          text: trimmed,
          postContext: threadPostContext,
        });
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <Pressable style={styles.backdrop} onPress={onClose} />

        <View style={styles.sheet}>
          {!activeConversation ? (
            <>
              <View style={styles.header}>
                <View style={styles.headerTitleRow}>
                  <View style={styles.headerIconBadge}>
                    <Ionicons name="chatbubbles" size={18} color="#C62828" />
                  </View>
                  <View>
                    <Text style={styles.headerTitle}>Messages</Text>
                    <Text style={styles.headerSubtitle}>
                      Donor & Requester synced inbox
                    </Text>
                  </View>
                </View>

                <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
                  <Ionicons name="close" size={22} color="#333333" />
                </TouchableOpacity>
              </View>

              <View style={styles.searchWrap}>
                <Ionicons name="search-outline" size={16} color="#777777" />
                <TextInput
                  style={styles.searchInput}
                  placeholder="Search donor or requester..."
                  placeholderTextColor="#999999"
                  value={searchContact}
                  onChangeText={setSearchContact}
                />
                {searchContact.length > 0 && (
                  <TouchableOpacity onPress={() => setSearchContact('')}>
                    <Ionicons name="close-circle" size={16} color="#999999" />
                  </TouchableOpacity>
                )}
              </View>

              <ScrollView
                style={styles.listArea}
                contentContainerStyle={styles.listContent}
                showsVerticalScrollIndicator={false}
              >
                {filteredConversations.length === 0 ? (
                  <View style={styles.emptyBox}>
                    <Ionicons
                      name="chatbubble-ellipses-outline"
                      size={32}
                      color="#999999"
                    />
                    <Text style={styles.emptyTitle}>No conversations yet</Text>
                    <Text style={styles.emptyDesc}>
                      Tap Message on a post or profile to start chatting.
                    </Text>
                  </View>
                ) : (
                  filteredConversations.map((conv) => (
                    <TouchableOpacity
                      key={conv.peerId}
                      style={[
                        styles.threadRow,
                        conv.unreadCount > 0 && styles.unreadThreadRow,
                      ]}
                      activeOpacity={0.75}
                      onPress={() => handleOpenPeerThread(conv)}
                    >
                      <View style={styles.avatarCircle}>
                        <Ionicons name="person" size={18} color="#C62828" />
                      </View>

                      <View style={styles.threadMiddle}>
                        <View style={styles.threadTopLine}>
                          <Text style={styles.threadName} numberOfLines={1}>
                            {conv.fullName}
                          </Text>
                          {Boolean(conv.lastTime) && (
                            <Text style={styles.threadTime}>{conv.lastTime}</Text>
                          )}
                        </View>

                        <View style={styles.metaLine}>
                          <View style={styles.roleTag}>
                            <Text style={styles.roleTagText}>{conv.role}</Text>
                          </View>
                          {conv.bloodType !== 'Not specified' && (
                            <View style={styles.bloodTag}>
                              <Text style={styles.bloodTagText}>
                                {conv.bloodType}
                              </Text>
                            </View>
                          )}
                        </View>

                        <Text
                          style={[
                            styles.threadPreview,
                            conv.unreadCount > 0 && styles.unreadPreviewText,
                          ]}
                          numberOfLines={1}
                        >
                          {conv.lastMessage}
                        </Text>
                      </View>

                      {conv.unreadCount > 0 && (
                        <View style={styles.unreadPill}>
                          <Text style={styles.unreadPillText}>
                            {conv.unreadCount}
                          </Text>
                        </View>
                      )}
                    </TouchableOpacity>
                  ))
                )}
              </ScrollView>
            </>
          ) : (
            <>
              <View style={styles.chatHeader}>
                <TouchableOpacity
                  style={styles.backBtn}
                  onPress={() => {
                    setSelectedPeer(null);
                    setThreadPostContext(null);
                  }}
                >
                  <Ionicons name="arrow-back" size={20} color="#222222" />
                </TouchableOpacity>

                <View style={styles.chatAvatar}>
                  <Ionicons name="person" size={16} color="#C62828" />
                </View>

                <View style={{ flex: 1 }}>
                  <Text style={styles.chatPeerName} numberOfLines={1}>
                    {activeConversation.fullName}
                  </Text>
                  <Text style={styles.chatPeerMeta} numberOfLines={1}>
                    {activeConversation.role}
                    {activeConversation.bloodType !== 'Not specified'
                      ? ` • ${activeConversation.bloodType}`
                      : ''}
                  </Text>
                </View>

                <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
                  <Ionicons name="close" size={22} color="#333333" />
                </TouchableOpacity>
              </View>

              {threadPostContext && (
                <View style={styles.contextBanner}>
                  <Ionicons name="water" size={14} color="#C62828" />
                  <Text style={styles.contextBannerText} numberOfLines={1}>
                    Request: {threadPostContext.patientName} (
                    {threadPostContext.bloodType}) •{' '}
                    {threadPostContext.hospitalName}
                  </Text>
                </View>
              )}

              <ScrollView
                ref={scrollRef}
                style={styles.messagesArea}
                contentContainerStyle={styles.messagesContent}
                showsVerticalScrollIndicator={false}
              >
                {activeConversation.messages.length === 0 ? (
                  <View style={styles.emptyChatBox}>
                    <Text style={styles.emptyChatTitle}>
                      Say hi to {activeConversation.fullName}
                    </Text>
                    <Text style={styles.emptyChatDesc}>
                      Messages sync across donor and requester accounts.
                    </Text>
                  </View>
                ) : (
                  activeConversation.messages.map((m, i) => {
                    const isMine =
                      String(m?.senderId || '').trim().toLowerCase() ===
                      myId.toLowerCase();
                    return (
                      <View
                        key={String(m?.clientMsgId || m?.id || m?._id || `msg-${i}`)}
                        style={[
                          styles.bubble,
                          isMine ? styles.myBubble : styles.theirBubble,
                        ]}
                      >
                        <Text
                          style={[
                            styles.bubbleText,
                            isMine
                              ? styles.myBubbleText
                              : styles.theirBubbleText,
                          ]}
                        >
                          {m?.text || m?.message || ''}
                        </Text>
                        <Text
                          style={[
                            styles.bubbleTime,
                            isMine
                              ? styles.myBubbleTime
                              : styles.theirBubbleTime,
                          ]}
                        >
                          {m?.time || ''}
                        </Text>
                      </View>
                    );
                  })
                )}
              </ScrollView>

              <View style={styles.composerRow}>
                <TextInput
                  style={styles.composerInput}
                  placeholder={`Message ${activeConversation.fullName}...`}
                  placeholderTextColor="#999999"
                  value={draftText}
                  onChangeText={setDraftText}
                  onSubmitEditing={handleSend}
                  returnKeyType="send"
                />
                <TouchableOpacity
                  style={[
                    styles.sendBtn,
                    (!draftText.trim() || sending) && styles.sendBtnDisabled,
                  ]}
                  disabled={!draftText.trim() || sending}
                  onPress={handleSend}
                >
                  <Ionicons name="send" size={16} color="#FFFFFF" />
                </TouchableOpacity>
              </View>
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    height: '84%',
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#EEEEEE',
  },
  headerTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  headerIconBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FCE4E4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 17, fontWeight: 'bold', color: '#222222' },
  headerSubtitle: { fontSize: 11, color: '#777777' },
  closeBtn: { padding: 4 },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F3F4F6',
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 8,
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 38,
  },
  searchInput: { flex: 1, fontSize: 13, color: '#222222' },
  listArea: { flex: 1 },
  listContent: { padding: 16, gap: 10 },
  emptyBox: { alignItems: 'center', paddingVertical: 40, gap: 6 },
  emptyTitle: { fontSize: 15, fontWeight: 'bold', color: '#333333' },
  emptyDesc: {
    fontSize: 12,
    color: '#777777',
    textAlign: 'center',
    paddingHorizontal: 20,
  },
  threadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#EEEEEE',
    borderRadius: 12,
    padding: 12,
  },
  unreadThreadRow: { borderColor: '#C62828', backgroundColor: '#FFF8F8' },
  avatarCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#FCE4E4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  threadMiddle: { flex: 1, gap: 4 },
  threadTopLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  threadName: { fontSize: 14, fontWeight: 'bold', color: '#222222', flex: 1 },
  threadTime: { fontSize: 10, color: '#888888' },
  metaLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  roleTag: {
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
  },
  roleTagText: { fontSize: 10, fontWeight: '700', color: '#444444' },
  bloodTag: {
    backgroundColor: '#FCE4E4',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
  },
  bloodTagText: { fontSize: 10, fontWeight: '700', color: '#C62828' },
  threadPreview: { fontSize: 12, color: '#666666' },
  unreadPreviewText: { color: '#222222', fontWeight: '700' },
  unreadPill: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#C62828',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
  },
  unreadPillText: { color: '#FFFFFF', fontSize: 10, fontWeight: 'bold' },
  chatHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#EEEEEE',
    backgroundColor: '#FFFFFF',
  },
  backBtn: { padding: 4 },
  chatAvatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FCE4E4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chatPeerName: { fontSize: 14, fontWeight: 'bold', color: '#222222' },
  chatPeerMeta: { fontSize: 11, color: '#777777' },
  contextBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFF5F5',
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: '#FDE2E2',
  },
  contextBannerText: {
    fontSize: 11,
    color: '#991B1B',
    fontWeight: '600',
    flex: 1,
  },
  messagesArea: { flex: 1, backgroundColor: '#F7F8FA' },
  messagesContent: { padding: 16, gap: 10 },
  emptyChatBox: { alignItems: 'center', paddingVertical: 48, gap: 4 },
  emptyChatTitle: { fontSize: 14, fontWeight: 'bold', color: '#333333' },
  emptyChatDesc: { fontSize: 12, color: '#777777' },
  bubble: { maxWidth: '78%', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 9 },
  myBubble: {
    alignSelf: 'flex-end',
    backgroundColor: '#C62828',
    borderBottomRightRadius: 4,
  },
  theirBubble: {
    alignSelf: 'flex-start',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderBottomLeftRadius: 4,
  },
  bubbleText: { fontSize: 13, lineHeight: 18 },
  myBubbleText: { color: '#FFFFFF' },
  theirBubbleText: { color: '#222222' },
  bubbleTime: { fontSize: 10, marginTop: 4, alignSelf: 'flex-end' },
  myBubbleTime: { color: '#FFCDD2' },
  theirBubbleTime: { color: '#888888' },
  composerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderTopWidth: 1,
    borderTopColor: '#EEEEEE',
    backgroundColor: '#FFFFFF',
  },
  composerInput: {
    flex: 1,
    height: 40,
    backgroundColor: '#F3F4F6',
    borderRadius: 20,
    paddingHorizontal: 14,
    fontSize: 13,
    color: '#222222',
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#C62828',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: { backgroundColor: '#D1D5DB' },
});