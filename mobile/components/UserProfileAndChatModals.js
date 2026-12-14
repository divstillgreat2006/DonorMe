import React from 'react';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Modal,
  Pressable,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export default function UserProfileAndChatModals({
  currentUserId = '',
  menuRequest,
  actionLoading = false,
  onCloseMenu,
  onEditRequest,
  onUpdateStatus,
  onDeleteRequest,
  profileModalUser,
  profileModalPostContext,
  onCloseProfile,
  onOpenDirectMessage,
  onOpenPeerProfileFromChat,
  activeChatPeer,
  activeChatPostContext,
  activeThreadMessages = [],
  dmInput = '',
  sendingDm = false,
  onChangeDmInput,
  onSendDirectMessage,
  onCloseChat,
}) {
  const isViewingOwnProfile =
    Boolean(currentUserId) &&
    Boolean(profileModalUser?.id) &&
    String(currentUserId) === String(profileModalUser.id);

  return (
    <>
      {/* Three-Dot Post Action Sheet Modal */}
      <Modal
        visible={!!menuRequest}
        transparent
        animationType="fade"
        onRequestClose={onCloseMenu}
      >
        <Pressable style={styles.modalOverlay} onPress={onCloseMenu}>
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            {menuRequest && (
              <>
                <View style={styles.modalHeader}>
                  <View>
                    <Text style={styles.modalTitle}>
                      {menuRequest.patientName || 'Blood Request'}
                    </Text>
                    <Text style={styles.modalSubtitle}>
                      {menuRequest.bloodType || 'O+'} •{' '}
                      {menuRequest.unitsNeeded || 1} unit/s
                    </Text>
                  </View>
                  <TouchableOpacity onPress={onCloseMenu}>
                    <Ionicons name="close" size={22} color="#666666" />
                  </TouchableOpacity>
                </View>

                <TouchableOpacity
                  style={styles.menuActionRow}
                  disabled={actionLoading}
                  onPress={() => onEditRequest?.(menuRequest)}
                >
                  <Ionicons name="create-outline" size={20} color="#222222" />
                  <Text style={styles.menuActionText}>Edit Post Details</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.menuActionRow}
                  disabled={actionLoading}
                  onPress={() => onUpdateStatus?.(menuRequest, 'Active')}
                >
                  <Ionicons
                    name="checkmark-circle-outline"
                    size={20}
                    color="#2E7D32"
                  />
                  <Text style={[styles.menuActionText, { color: '#2E7D32' }]}>
                    Set Status: Active
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.menuActionRow}
                  disabled={actionLoading}
                  onPress={() => onUpdateStatus?.(menuRequest, 'Pending')}
                >
                  <Ionicons name="time-outline" size={20} color="#EF6C00" />
                  <Text style={[styles.menuActionText, { color: '#EF6C00' }]}>
                    Set Status: Pending
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.menuActionRow}
                  disabled={actionLoading}
                  onPress={() => onUpdateStatus?.(menuRequest, 'Fulfilled')}
                >
                  <Ionicons name="ribbon-outline" size={20} color="#1565C0" />
                  <Text style={[styles.menuActionText, { color: '#1565C0' }]}>
                    Set Status: Fulfilled
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.menuActionRow}
                  disabled={actionLoading}
                  onPress={() => onUpdateStatus?.(menuRequest, 'Cancelled')}
                >
                  <Ionicons
                    name="close-circle-outline"
                    size={20}
                    color="#C62828"
                  />
                  <Text style={[styles.menuActionText, { color: '#C62828' }]}>
                    Set Status: Cancelled
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.menuActionRow, styles.menuDeleteRow]}
                  disabled={actionLoading}
                  onPress={() => onDeleteRequest?.(menuRequest)}
                >
                  <Ionicons name="trash-outline" size={20} color="#C62828" />
                  <Text
                    style={[
                      styles.menuActionText,
                      { color: '#C62828', fontWeight: 'bold' },
                    ]}
                  >
                    Delete Post
                  </Text>
                </TouchableOpacity>
              </>
            )}
          </Pressable>
        </Pressable>
      </Modal>

      {/* Universal Read-Only User Profile Modal (All Roles) */}
      <Modal
        visible={!!profileModalUser}
        transparent
        animationType="fade"
        onRequestClose={onCloseProfile}
      >
        <Pressable style={styles.modalOverlay} onPress={onCloseProfile}>
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            {profileModalUser && (
              <>
                <View style={styles.modalHeader}>
                  <View style={styles.userModalHeaderLeft}>
                    <View style={styles.userModalAvatar}>
                      <Ionicons name="person" size={24} color="#C62828" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.modalTitle}>
                        {profileModalUser.fullName}
                      </Text>
                      <View style={styles.profileRoleBadge}>
                        <Text style={styles.profileRoleBadgeText}>
                          {profileModalUser.role || 'Community Member'}
                        </Text>
                      </View>
                    </View>
                  </View>
                  <TouchableOpacity onPress={onCloseProfile}>
                    <Ionicons name="close" size={22} color="#666666" />
                  </TouchableOpacity>
                </View>

                <View style={styles.userModalRow}>
                  <Text style={styles.userModalLabel}>Blood Type</Text>
                  <Text style={styles.userModalBloodValue}>
                    {profileModalUser.bloodType || 'Not specified'}
                  </Text>
                </View>

                <View style={styles.userModalRow}>
                  <Text style={styles.userModalLabel}>Contact Number</Text>
                  <Text style={styles.userModalValue}>
                    {profileModalUser.phoneNumber || 'Not provided'}
                  </Text>
                </View>

                <View style={styles.userModalRow}>
                  <Text style={styles.userModalLabel}>Email</Text>
                  <Text style={styles.userModalValue}>
                    {profileModalUser.email || 'Not provided'}
                  </Text>
                </View>

                {!isViewingOwnProfile &&
                  typeof onOpenDirectMessage === 'function' && (
                    <TouchableOpacity
                      style={styles.dmPrimaryBtn}
                      onPress={() =>
                        onOpenDirectMessage(
                          profileModalUser,
                          profileModalPostContext
                        )
                      }
                    >
                      <Ionicons
                        name="chatbubble-ellipses"
                        size={18}
                        color="#FFFFFF"
                      />
                      <Text style={styles.dmPrimaryBtnText}>
                        Direct Message {profileModalUser.fullName}
                      </Text>
                    </TouchableOpacity>
                  )}

                <TouchableOpacity
                  style={styles.closeProfileBtn}
                  onPress={onCloseProfile}
                >
                  <Text style={styles.closeProfileBtnText}>Close</Text>
                </TouchableOpacity>
              </>
            )}
          </Pressable>
        </Pressable>
      </Modal>

      {/* Messenger-Style Direct Message Modal */}
      <Modal
        visible={!!activeChatPeer}
        transparent
        animationType="slide"
        onRequestClose={onCloseChat}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.chatModalOverlay}
        >
          <View style={styles.chatContainer}>
            {activeChatPeer && (
              <>
                <View style={styles.chatHeader}>
                  <TouchableOpacity
                    style={styles.chatHeaderLeft}
                    activeOpacity={0.75}
                    onPress={() => {
                      if (typeof onOpenPeerProfileFromChat === 'function') {
                        onOpenPeerProfileFromChat(
                          activeChatPeer,
                          activeChatPostContext
                        );
                      }
                    }}
                  >
                    <View style={styles.chatAvatar}>
                      <Ionicons name="person" size={20} color="#C62828" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.chatPeerName}>
                        {activeChatPeer.fullName}
                      </Text>
                      <Text style={styles.chatPeerSub}>
                        {activeChatPostContext
                          ? `Post: ${activeChatPostContext.patientName} (${activeChatPostContext.bloodType})`
                          : `${activeChatPeer.role || 'Member'} • Tap to view profile`}
                      </Text>
                    </View>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={onCloseChat}
                    style={styles.chatCloseBtn}
                  >
                    <Ionicons name="close" size={22} color="#333333" />
                  </TouchableOpacity>
                </View>

                <ScrollView
                  style={styles.chatMessagesArea}
                  contentContainerStyle={styles.chatMessagesContent}
                  showsVerticalScrollIndicator={false}
                >
                  {activeThreadMessages.map((msg) => (
                    <View
                      key={msg.id}
                      style={[
                        styles.chatBubbleRow,
                        msg.isMine
                          ? styles.chatBubbleRowMine
                          : styles.chatBubbleRowPeer,
                      ]}
                    >
                      <View
                        style={[
                          styles.chatBubble,
                          msg.isMine
                            ? styles.chatBubbleMine
                            : styles.chatBubblePeer,
                        ]}
                      >
                        <Text
                          style={[
                            styles.chatBubbleText,
                            msg.isMine
                              ? styles.chatBubbleTextMine
                              : styles.chatBubbleTextPeer,
                          ]}
                        >
                          {msg.text}
                        </Text>
                        <Text
                          style={[
                            styles.chatTimeText,
                            msg.isMine
                              ? styles.chatTimeTextMine
                              : styles.chatTimeTextPeer,
                          ]}
                        >
                          {msg.time}
                        </Text>
                      </View>
                    </View>
                  ))}
                </ScrollView>

                <View style={styles.chatInputBar}>
                  <TextInput
                    style={styles.chatTextInput}
                    placeholder={`Message ${activeChatPeer.fullName}...`}
                    placeholderTextColor="#9CA3AF"
                    value={dmInput}
                    onChangeText={onChangeDmInput}
                    onSubmitEditing={onSendDirectMessage}
                  />
                  <TouchableOpacity
                    style={styles.chatSendBtn}
                    disabled={sendingDm || !dmInput.trim()}
                    onPress={onSendDirectMessage}
                  >
                    <Ionicons name="send" size={18} color="#FFFFFF" />
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: 'bold',
    color: '#222222',
  },
  modalSubtitle: {
    fontSize: 12,
    color: '#666666',
    marginTop: 2,
  },
  profileRoleBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#FCE4E4',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    marginTop: 4,
  },
  profileRoleBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#C62828',
    textTransform: 'capitalize',
  },
  menuActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F8FAFC',
  },
  menuActionText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#222222',
  },
  menuDeleteRow: {
    borderBottomWidth: 0,
    marginTop: 4,
  },
  userModalHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  userModalAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FCE4E4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  userModalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  userModalLabel: {
    fontSize: 13,
    color: '#64748B',
  },
  userModalValue: {
    fontSize: 13,
    fontWeight: '600',
    color: '#1E293B',
  },
  userModalBloodValue: {
    fontSize: 13,
    fontWeight: '700',
    color: '#C62828',
  },
  dmPrimaryBtn: {
    marginTop: 14,
    backgroundColor: '#1565C0',
    borderRadius: 10,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  dmPrimaryBtnText: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 14,
  },
  closeProfileBtn: {
    marginTop: 8,
    backgroundColor: '#F3F4F6',
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  closeProfileBtnText: {
    color: '#374151',
    fontWeight: '600',
    fontSize: 13,
  },
  chatModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  chatContainer: {
    height: '78%',
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    overflow: 'hidden',
  },
  chatHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
  },
  chatHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  chatAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FCE4E4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chatPeerName: {
    fontSize: 15,
    fontWeight: 'bold',
    color: '#111827',
  },
  chatPeerSub: {
    fontSize: 11,
    color: '#6B7280',
  },
  chatCloseBtn: {
    padding: 4,
  },
  chatMessagesArea: {
    flex: 1,
    backgroundColor: '#F3F4F6',
  },
  chatMessagesContent: {
    padding: 14,
    gap: 10,
  },
  chatBubbleRow: {
    flexDirection: 'row',
  },
  chatBubbleRowMine: {
    justifyContent: 'flex-end',
  },
  chatBubbleRowPeer: {
    justifyContent: 'flex-start',
  },
  chatBubble: {
    maxWidth: '78%',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 3,
  },
  chatBubbleMine: {
    backgroundColor: '#1565C0',
    borderBottomRightRadius: 4,
  },
  chatBubblePeer: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderBottomLeftRadius: 4,
  },
  chatBubbleText: {
    fontSize: 13,
    lineHeight: 18,
  },
  chatBubbleTextMine: {
    color: '#FFFFFF',
  },
  chatBubbleTextPeer: {
    color: '#1F2937',
  },
  chatTimeText: {
    fontSize: 10,
    alignSelf: 'flex-end',
  },
  chatTimeTextMine: {
    color: '#DBEAFE',
  },
  chatTimeTextPeer: {
    color: '#9CA3AF',
  },
  chatInputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
  },
  chatTextInput: {
    flex: 1,
    height: 42,
    backgroundColor: '#F3F4F6',
    borderRadius: 21,
    paddingHorizontal: 14,
    fontSize: 13,
    color: '#111827',
  },
  chatSendBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#1565C0',
    alignItems: 'center',
    justifyContent: 'center',
  },
});