import { databases, ID, DATABASE_ID, COLLECTIONS } from './appwrite';
import { Query } from 'appwrite';
import { generateRandomCode } from './utils';

export const ReferralStatus = {
  PENDING: 'pending',
  COMPLETED: 'completed',
} as const;

export type ReferralType = {
  $id: string;
  referrerId: string;
  refereeId?: string;
  referralCode: string;
  status: typeof ReferralStatus[keyof typeof ReferralStatus];
  referralDate: string;
  completedAt?: string;
};

export const referralService = {
  async generateInitialCode(userId: string): Promise<string> {
    return this.createReferralCode(userId);
  },

  async createReferralCode(userId: string): Promise<string> {
    const existing = await this.getReferralsByUser(userId);

    const existingCode = existing.find(
      (referral) => referral.referralCode
    );

    if (existingCode) {
      return existingCode.referralCode;
    }

    let code = generateRandomCode(8);
    let attempts = 0;

    while (attempts < 5) {
      const response = await databases.listDocuments(
        DATABASE_ID,
        COLLECTIONS.REFERRALS,
        [Query.equal('referralCode', code)]
      );

      if (response.documents.length === 0) {
        break;
      }

      code = generateRandomCode(8);
      attempts += 1;
    }

    // Create initial referral code document
    await databases.createDocument(
      DATABASE_ID,
      COLLECTIONS.REFERRALS,
      ID.unique(),
      {
        referrerId: userId,
        referralCode: code,
        status: ReferralStatus.PENDING,
        referralDate: new Date().toISOString(),
      }
    );

    return code;
  },

  async getReferralsByUser(userId: string): Promise<ReferralType[]> {
    const response = await databases.listDocuments(
      DATABASE_ID,
      COLLECTIONS.REFERRALS,
      [Query.equal('referrerId', userId)]
    );

    return response.documents as unknown as ReferralType[];
  },

  async getReferralDetails(): Promise<any[]> {
    const response = await databases.listDocuments(
      DATABASE_ID,
      COLLECTIONS.REFERRALS,
      [Query.orderDesc('referralDate')]
    );

    const userIds = new Set<string>();

    response.documents.forEach((doc: any) => {
      if (doc.referrerId) {
        userIds.add(doc.referrerId);
      }

      if (doc.refereeId) {
        userIds.add(doc.refereeId);
      }
    });

    const userDetails = new Map<string, any>();

    for (const userId of userIds) {
      try {
        const userResponse = await databases.listDocuments(
          DATABASE_ID,
          COLLECTIONS.USERS,
          [Query.equal('userId', userId)]
        );

        if (userResponse.documents.length > 0) {
          userDetails.set(userId, userResponse.documents[0]);
        }
      } catch (error) {
        console.error(`Failed to fetch user ${userId}:`, error);
      }
    }

    return response.documents.map((doc: any) => ({
      ...doc,
      referrer: userDetails.get(doc.referrerId),
      referee: doc.refereeId
        ? userDetails.get(doc.refereeId)
        : null,
    }));
  },

  async completeReferral(
    referralCode: string,
    refereeId: string
  ): Promise<void> {
    const normalizedCode = referralCode.trim();

    const response = await databases.listDocuments(
      DATABASE_ID,
      COLLECTIONS.REFERRALS,
      [Query.equal('referralCode', normalizedCode)]
    );

    if (response.documents.length === 0) {
      throw new Error('Invalid or expired referral code');
    }

    const referralCodeOwner =
      response.documents[0] as unknown as ReferralType;

    // Prevent self-referral
    if (referralCodeOwner.referrerId === refereeId) {
      throw new Error('You cannot use your own referral code');
    }

    // Prevent duplicate referrals
    const duplicateResponse = await databases.listDocuments(
      DATABASE_ID,
      COLLECTIONS.REFERRALS,
      [
        Query.equal(
          'referrerId',
          referralCodeOwner.referrerId
        ),
        Query.equal('refereeId', refereeId),
      ]
    );

    if (duplicateResponse.documents.length > 0) {
      return;
    }

    // Create completed referral
    await databases.createDocument(
      DATABASE_ID,
      COLLECTIONS.REFERRALS,
      ID.unique(),
      {
        referrerId: referralCodeOwner.referrerId,
        refereeId: refereeId,
        referralCode: normalizedCode,
        status: ReferralStatus.COMPLETED,
        referralDate: new Date().toISOString(),
        completedAt: new Date().toISOString(),
      }
    );
  },

  async getUserReferralStats(
    userId: string
  ): Promise<{ total: number; completed: number }> {
    const response = await databases.listDocuments(
      DATABASE_ID,
      COLLECTIONS.REFERRALS,
      [Query.equal('referrerId', userId)]
    );

    const actualReferrals = response.documents.filter(
      (doc: any) => Boolean(doc.refereeId)
    );

    const total = actualReferrals.length;

    const completed = response.documents.filter(
      (doc: any) =>
        doc.status === ReferralStatus.COMPLETED &&
        Boolean(doc.refereeId)
    ).length;

    return {
      total,
      completed,
    };
  },
};