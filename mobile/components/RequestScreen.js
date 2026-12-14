import React from 'react';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export const getStatusBadgeStyle = (status) => {
  const normalized = (status || 'Active').trim().toLowerCase();
  if (normalized === 'active') {
    return {
      container: { backgroundColor: '#E8F5E9', borderColor: '#A5D6A7' },
      dot: { backgroundColor: '#2E7D32' },
      text: { color: '#2E7D32' },
      label: 'Active',
    };
  }
  if (normalized === 'fulfilled' || normalized === 'completed') {
    return {
      container: { backgroundColor: '#E3F2FD', borderColor: '#90CAF9' },
      dot: { backgroundColor: '#1565C0' },
      text: { color: '#1565C0' },
      label: 'Fulfilled',
    };
  }
  if (normalized === 'pending') {
    return {
      container: { backgroundColor: '#FFF8E1', borderColor: '#FFE082' },
      dot: { backgroundColor: '#EF6C00' },
      text: { color: '#EF6C00' },
      label: 'Pending',
    };
  }
  return {
    container: { backgroundColor: '#FFEBEE', borderColor: '#EF9A9A' },
    dot: { backgroundColor: '#C62828' },
    text: { color: '#C62828' },
    label: status || 'Cancelled',
  };
};

const getPostAuthorName = (item, author) => {
  const reqObj =
    item?.requester && typeof item.requester === 'object' ? item.requester : {};
  return (
    reqObj.fullName ||
    reqObj.name ||
    reqObj.username ||
    item?.requesterName ||
    item?.authorName ||
    item?.userName ||
    item?.createdByName ||
    author?.fullName ||
    'User'
  );
};

export default function RequestPostCard({
  item,
  reqId,
  author,
  comments = [],
  isCommentOpen = false,
  draftValue = '',
  postingComment = false,
  showMenuButton = true,
  onDonatePress,
  onToggleComments,
  onChangeCommentDraft,
  onSubmitComment,
  onOpenPostAuthorProfile,
  onOpenCommenterProfile,
  onOpenDirectMessage,
  onOpenPostMenu,
}) {
  const badge = getStatusBadgeStyle(item.status);
  const displayAuthorName = getPostAuthorName(item, author);
  const normalizedAuthor = {
    ...author,
    fullName: displayAuthorName,
  };

  return (
    <View style={styles.itemCard}>
      {/* Top Row: User Name + Profile Icon/Chip / Three-Dots */}
      <View style={styles.cardHeaderRow}>
        <TouchableOpacity
          style={styles.authorTouchable}
          activeOpacity={0.75}
          onPress={() => onOpenPostAuthorProfile(item)}
        >
          <View style={styles.authorAvatar}>
            <Ionicons name="person" size={15} color="#C62828" />
          </View>
          <View style={styles.authorInfo}>
            <View style={styles.authorNameRow}>
              <Text style={styles.authorName} numberOfLines={1}>
                {displayAuthorName}
              </Text>
              {author?.role ? (
                <View style={styles.rolePill}>
                  <Text style={styles.rolePillText}>{author.role}</Text>
                </View>
              ) : null}
            </View>
          </View>
        </TouchableOpacity>

        <View style={styles.headerRightActions}>
          <TouchableOpacity
            style={styles.viewProfileChip}
            activeOpacity={0.75}
            onPress={() => onOpenPostAuthorProfile(item)}
          >
            <Ionicons name="person-circle-outline" size={14} color="#C62828" />
            <Text style={styles.viewProfileChipText}>Profile</Text>
          </TouchableOpacity>

          {showMenuButton && typeof onOpenPostMenu === 'function' && (
            <TouchableOpacity
              style={styles.threeDotsBtn}
              activeOpacity={0.7}
              onPress={() => onOpenPostMenu(item)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="ellipsis-vertical" size={18} color="#555555" />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Patient & Status Header */}
      <View style={styles.patientRow}>
        <Text style={styles.itemTitle}>{item.patientName || 'Blood Request'}</Text>
        <View style={[styles.statusBadge, badge.container]}>
          <View style={[styles.statusDot, badge.dot]} />
          <Text style={[styles.statusTagText, badge.text]}>{badge.label}</Text>
        </View>
      </View>

      {/* Organized Post Details Container */}
      <View style={styles.detailsContainer}>
        <View style={styles.detailGridRow}>
          <View style={styles.detailBox}>
            <Text style={styles.detailBoxLabel}>Blood Type</Text>
            <Text style={styles.detailBoxValueHighlight}>
              {item.bloodType || 'O+'}
            </Text>
          </View>
          <View style={styles.detailBox}>
            <Text style={styles.detailBoxLabel}>Units Needed</Text>
            <Text style={styles.detailBoxValue}>
              {item.unitsNeeded || 1} unit/s
            </Text>
          </View>
          <View style={styles.detailBox}>
            <Text style={styles.detailBoxLabel}>Urgency</Text>
            <Text style={styles.detailBoxValue}>
              {item.urgency || 'Urgent'}
            </Text>
          </View>
        </View>

        <View style={styles.detailLine}>
          <Ionicons name="business-outline" size={15} color="#64748B" />
          <Text style={styles.detailLineLabel}>Hospital:</Text>
          <Text style={styles.detailLineValue} numberOfLines={2}>
            {item.hospitalName || 'Not specified'}
          </Text>
        </View>

        <View style={styles.detailLine}>
          <Ionicons name="location-outline" size={15} color="#64748B" />
          <Text style={styles.detailLineLabel}>Location:</Text>
          <Text style={styles.detailLineValue} numberOfLines={2}>
            {item.location || 'Not specified'}
          </Text>
        </View>

        {item.contactNumber ? (
          <View style={styles.detailLine}>
            <Ionicons name="call-outline" size={15} color="#64748B" />
            <Text style={styles.detailLineLabel}>Contact:</Text>
            <Text style={styles.detailLineValue}>{item.contactNumber}</Text>
          </View>
        ) : null}

        {item.notes ? (
          <View style={styles.detailLine}>
            <Ionicons name="document-text-outline" size={15} color="#64748B" />
            <Text style={styles.detailLineLabel}>Notes:</Text>
            <Text style={styles.detailLineValue}>{item.notes}</Text>
          </View>
        ) : null}
      </View>

      {/* Post Action Bar: Comments Toggle + Quick DM + Optional Donate Now */}
      <View style={styles.postActionBar}>
        <TouchableOpacity
          style={styles.postActionBtn}
          onPress={() => onToggleComments(reqId)}
        >
          <Ionicons
            name={isCommentOpen ? 'chatbubble' : 'chatbubble-outline'}
            size={16}
            color="#C62828"
          />
          <Text style={styles.postActionText}>
            Comments ({comments.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.postActionBtn}
          onPress={() =>
            onOpenDirectMessage(normalizedAuthor, {
              postId: reqId,
              patientName: item.patientName || 'Blood Request',
              bloodType: item.bloodType || 'O+',
              hospitalName: item.hospitalName || 'Hospital',
            })
          }
        >
          <Ionicons name="paper-plane-outline" size={16} color="#1565C0" />
          <Text style={[styles.postActionText, { color: '#1565C0' }]}>
            Message
          </Text>
        </TouchableOpacity>

        {typeof onDonatePress === 'function' && (
          <TouchableOpacity
            style={styles.donateActionBtn}
            onPress={() => onDonatePress(item)}
          >
            <Ionicons name="heart" size={15} color="#FFFFFF" />
            <Text style={styles.donateActionText}>Donate</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Real-Time Comment Section */}
      {isCommentOpen && (
        <View style={styles.commentSectionBox}>
          <View style={styles.commentHeaderRow}>
            <Text style={styles.commentSectionTitle}>Live Comments</Text>
            <View style={styles.livePill}>
              <View style={styles.liveDot} />
              <Text style={styles.livePillText}>Real-time</Text>
            </View>
          </View>

          {comments.length === 0 ? (
            <Text style={styles.noCommentsText}>
              No comments yet. Start the conversation below.
            </Text>
          ) : (
            <View style={styles.commentList}>
              {comments.map((cmt) => (
                <View key={cmt.id} style={styles.commentBubble}>
                  <View style={styles.commentTopLine}>
                    <TouchableOpacity
                      style={styles.commentAuthorTouchable}
                      onPress={() => onOpenCommenterProfile(cmt, item)}
                    >
                      <Text style={styles.commentAuthorLink}>
                        {cmt.authorName}
                      </Text>
                      <Text style={styles.commentViewProfileTag}>
                        • View Profile
                      </Text>
                    </TouchableOpacity>
                    <Text style={styles.commentTime}>{cmt.time}</Text>
                  </View>
                  <Text style={styles.commentBody}>{cmt.text}</Text>
                </View>
              ))}
            </View>
          )}

          <View style={styles.commentInputRow}>
            <TextInput
              style={styles.commentInput}
              placeholder="Write a comment on this request..."
              placeholderTextColor="#9CA3AF"
              value={draftValue}
              onChangeText={(txt) => onChangeCommentDraft(reqId, txt)}
              onSubmitEditing={() => onSubmitComment(item)}
            />
            <TouchableOpacity
              style={styles.commentSendBtn}
              disabled={postingComment || !draftValue.trim()}
              onPress={() => onSubmitComment(item)}
            >
              {postingComment ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Ionicons name="send" size={16} color="#FFFFFF" />
              )}
            </TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  itemCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 14,
    marginBottom: 12,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 10,
    marginBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
    gap: 8,
  },
  authorTouchable: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    flex: 1,
  },
  authorAvatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FCE4E4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  authorInfo: {
    flex: 1,
  },
  authorNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  authorName: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1E293B',
    flexShrink: 1,
  },
  rolePill: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  rolePillText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#475569',
    textTransform: 'capitalize',
  },
  headerRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  viewProfileChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#FFF5F5',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  viewProfileChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#C62828',
  },
  threeDotsBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  patientRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  itemTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#111827',
    flex: 1,
  },
  detailsContainer: {
    backgroundColor: '#F9FAFB',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#EEF2F6',
    padding: 10,
    gap: 8,
  },
  detailGridRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 2,
  },
  detailBox: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    paddingVertical: 7,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  detailBoxLabel: {
    fontSize: 10,
    color: '#6B7280',
    marginBottom: 2,
  },
  detailBoxValueHighlight: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#C62828',
  },
  detailBoxValue: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1F2937',
  },
  detailLine: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  detailLineLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },
  detailLineValue: {
    flex: 1,
    fontSize: 12,
    color: '#1E293B',
  },
  postActionBar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
    marginTop: 10,
    paddingTop: 8,
    gap: 8,
  },
  postActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#F9FAFB',
  },
  postActionText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#C62828',
  },
  donateActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: '#C62828',
  },
  donateActionText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  commentSectionBox: {
    marginTop: 10,
    backgroundColor: '#F9FAFB',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 10,
    gap: 8,
  },
  commentHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  commentSectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1F2937',
  },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#E8F5E9',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 20,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#2E7D32',
  },
  livePillText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#2E7D32',
  },
  noCommentsText: {
    fontSize: 12,
    color: '#6B7280',
    fontStyle: 'italic',
  },
  commentList: {
    gap: 6,
  },
  commentBubble: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 8,
    gap: 3,
  },
  commentTopLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 6,
  },
  commentAuthorTouchable: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 1,
  },
  commentAuthorLink: {
    fontSize: 12,
    fontWeight: '700',
    color: '#C62828',
  },
  commentViewProfileTag: {
    fontSize: 10,
    fontWeight: '600',
    color: '#64748B',
  },
  commentTime: {
    fontSize: 10,
    color: '#9CA3AF',
  },
  commentBody: {
    fontSize: 12,
    color: '#1F2937',
    lineHeight: 17,
  },
  commentInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  commentInput: {
    flex: 1,
    height: 38,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 8,
    paddingHorizontal: 10,
    fontSize: 12,
    color: '#111827',
  },
  commentSendBtn: {
    width: 38,
    height: 38,
    borderRadius: 8,
    backgroundColor: '#C62828',
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
    borderWidth: 1,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  statusTagText: {
    fontSize: 11,
    fontWeight: 'bold',
  },
});