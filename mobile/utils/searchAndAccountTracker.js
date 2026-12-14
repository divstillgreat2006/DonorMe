export const normalizeText = (value) =>
  String(value ?? '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

export const normalizeBloodType = (value) =>
  String(value ?? '')
    .toUpperCase()
    .replace(/\s+/g, '')
    .trim();

export const classifyAccountRole = (roleValue) => {
  const normalized = normalizeText(roleValue);
  if (normalized.includes('admin')) return 'Admin';
  if (normalized.includes('donor')) return 'Donor';
  if (normalized.includes('requester') || normalized.includes('patient')) {
    return 'Requester';
  }
  return roleValue ? String(roleValue).trim() : 'Member';
};

export const normalizeRegisteredAccount = (rawUser = {}, fallbackRole = '') => {
  const id = String(
    rawUser?._id ||
      rawUser?.id ||
      rawUser?.userId ||
      rawUser?.email ||
      `acct-${Math.random().toString(36).slice(2, 8)}`
  ).trim();

  const fullName = String(
    rawUser?.fullName ||
      rawUser?.name ||
      rawUser?.username ||
      rawUser?.requesterName ||
      rawUser?.donorName ||
      'Community Member'
  ).trim();

  const role = classifyAccountRole(
    rawUser?.role || rawUser?.userRole || rawUser?.accountType || fallbackRole
  );

  return {
    id,
    fullName,
    role,
    email: String(rawUser?.email || 'Not provided').trim(),
    phoneNumber: String(
      rawUser?.phoneNumber || rawUser?.contactNumber || rawUser?.phone || 'Not provided'
    ).trim(),
    bloodType: normalizeBloodType(rawUser?.bloodType || rawUser?.bloodGroup || '') || 'Not specified',
    location: String(rawUser?.location || rawUser?.address || rawUser?.city || '').trim(),
    createdAt: rawUser?.createdAt || rawUser?.registeredAt || null,
  };
};

/**
 * Merges registered accounts from API endpoints plus any accounts observed
 * inside requests, comments, or appointments so newly registered accounts
 * are always tracked without duplicates.
 */
export const mergeRegisteredAccounts = ({
  apiUsers = [],
  requests = [],
  commentsByPost = {},
  appointments = [],
  currentUser = null,
}) => {
  const byKey = new Map();

  const upsert = (account) => {
    if (!account) return;
    const emailKey =
      account.email && account.email !== 'Not provided'
        ? `email:${normalizeText(account.email)}`
        : '';
    const idKey = account.id ? `id:${normalizeText(account.id)}` : '';
    const nameRoleKey = `nr:${normalizeText(account.fullName)}|${normalizeText(account.role)}`;

    const existingKey =
      (emailKey && byKey.has(emailKey) && emailKey) ||
      (idKey && byKey.has(idKey) && idKey) ||
      (byKey.has(nameRoleKey) && nameRoleKey) ||
      emailKey ||
      idKey ||
      nameRoleKey;

    const prev = byKey.get(existingKey);
    const merged = {
      ...(prev || {}),
      ...account,
      fullName:
        account.fullName && account.fullName !== 'Community Member'
          ? account.fullName
          : prev?.fullName || 'Community Member',
      email:
        account.email && account.email !== 'Not provided'
          ? account.email
          : prev?.email || 'Not provided',
      phoneNumber:
        account.phoneNumber && account.phoneNumber !== 'Not provided'
          ? account.phoneNumber
          : prev?.phoneNumber || 'Not provided',
      bloodType:
        account.bloodType && account.bloodType !== 'Not specified'
          ? account.bloodType
          : prev?.bloodType || 'Not specified',
      location: account.location || prev?.location || '',
    };

    byKey.set(existingKey, merged);
  };

  if (currentUser) {
    upsert(normalizeRegisteredAccount(currentUser));
  }

  (Array.isArray(apiUsers) ? apiUsers : []).forEach((u) => {
    upsert(normalizeRegisteredAccount(u));
  });

  (Array.isArray(requests) ? requests : []).forEach((reqItem) => {
    if (reqItem?.requester && typeof reqItem.requester === 'object') {
      upsert(
        normalizeRegisteredAccount(
          {
            ...reqItem.requester,
            contactNumber: reqItem.requester.phoneNumber || reqItem.contactNumber,
            location: reqItem.requester.location || reqItem.location,
          },
          'Requester'
        )
      );
    } else if (reqItem?.requesterName || reqItem?.requesterId || reqItem?.requester) {
      upsert(
        normalizeRegisteredAccount(
          {
            id: reqItem?.requesterId || reqItem?.requester,
            fullName: reqItem?.requesterName || reqItem?.patientName,
            role: reqItem?.requesterRole || 'Requester',
            email: reqItem?.requesterEmail,
            phoneNumber: reqItem?.contactNumber,
            bloodType: reqItem?.bloodType,
            location: reqItem?.location,
          },
          'Requester'
        )
      );
    }

    const postComments = [
      ...(Array.isArray(reqItem?.comments) ? reqItem.comments : []),
      ...(Array.isArray(commentsByPost?.[String(reqItem?._id || reqItem?.id || '')])
        ? commentsByPost[String(reqItem?._id || reqItem?.id || '')]
        : []),
    ];

    postComments.forEach((cmt) => {
      upsert(
        normalizeRegisteredAccount(
          {
            id: cmt?.authorId || cmt?.userId,
            fullName: cmt?.authorName || cmt?.userName,
            role: cmt?.authorRole,
            email: cmt?.email,
            phoneNumber: cmt?.phoneNumber,
            bloodType: cmt?.bloodType,
          },
          cmt?.authorRole || 'Member'
        )
      );
    });
  });

  (Array.isArray(appointments) ? appointments : []).forEach((appt) => {
    if (appt?.donor && typeof appt.donor === 'object') {
      upsert(normalizeRegisteredAccount(appt.donor, 'Donor'));
    } else if (appt?.donorName || appt?.donorId) {
      upsert(
        normalizeRegisteredAccount(
          {
            id: appt?.donorId,
            fullName: appt?.donorName,
            role: 'Donor',
            bloodType: appt?.donorBloodType || appt?.bloodType,
          },
          'Donor'
        )
      );
    }
  });

  return Array.from(byKey.values());
};

/**
 * Matches a post/request against a search query flexibly:
 * - Case-insensitive across every word in the query (e.g., "B+ urgent west metro")
 * - Matches blood type regardless of case or spaces ("b+", "B+", "o -", "AB+")
 * - Matches post description / notes / reason / details, patient, hospital,
 *   location, urgency, status, and registered requester/donor account details.
 */
export const matchesFlexibleRequestSearch = (
  item,
  rawQuery,
  registeredAccounts = []
) => {
  const cleanedQuery = normalizeText(rawQuery);
  if (!cleanedQuery) return true;

  const tokens = cleanedQuery.split(' ').filter(Boolean);
  const compactQuery = cleanedQuery.replace(/\s+/g, '');

  const ownerObj =
    item?.requester && typeof item.requester === 'object' ? item.requester : null;
  const ownerId = normalizeText(
    ownerObj?._id || ownerObj?.id || item?.requester || item?.requesterId || ''
  );
  const ownerName = normalizeText(
    ownerObj?.fullName || item?.requesterName || item?.patientName || ''
  );

  const matchedAccount = registeredAccounts.find((acct) => {
    const acctId = normalizeText(acct.id);
    const acctName = normalizeText(acct.fullName);
    return (ownerId && acctId === ownerId) || (ownerName && acctName === ownerName);
  });

  const descriptionFields = [
    item?.description,
    item?.details,
    item?.notes,
    item?.reason,
    item?.message,
    item?.medicalCondition,
    item?.remarks,
  ]
    .filter(Boolean)
    .join(' ');

  const searchableText = normalizeText(
    [
      item?.patientName,
      item?.hospitalName,
      item?.bloodType,
      item?.bloodGroup,
      item?.location,
      item?.address,
      item?.urgency,
      item?.status,
      item?.contactNumber,
      item?.unitsNeeded ? `${item.unitsNeeded} units` : '',
      descriptionFields,
      ownerName,
      item?.requesterEmail,
      matchedAccount?.fullName,
      matchedAccount?.email,
      matchedAccount?.role,
      matchedAccount?.bloodType,
      matchedAccount?.location,
    ]
      .filter(Boolean)
      .join(' ')
  );

  const compactSearchable = searchableText.replace(/\s+/g, '');

  return tokens.every((token) => {
    const compactToken = token.replace(/\s+/g, '');
    return (
      searchableText.includes(token) ||
      (compactToken.length > 0 && compactSearchable.includes(compactToken)) ||
      (compactQuery.length > 0 && compactSearchable.includes(compactQuery))
    );
  });
};

export const matchesFlexibleAccountSearch = (account, rawQuery) => {
  const cleanedQuery = normalizeText(rawQuery);
  if (!cleanedQuery) return true;

  const tokens = cleanedQuery.split(' ').filter(Boolean);
  const searchable = normalizeText(
    [
      account?.fullName,
      account?.role,
      account?.email,
      account?.phoneNumber,
      account?.bloodType,
      account?.location,
    ]
      .filter(Boolean)
      .join(' ')
  );
  const compactSearchable = searchable.replace(/\s+/g, '');

  return tokens.every((token) => {
    const compactToken = token.replace(/\s+/g, '');
    return (
      searchable.includes(token) ||
      (compactToken.length > 0 && compactSearchable.includes(compactToken))
    );
  });
};