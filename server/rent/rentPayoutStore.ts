import crypto from 'node:crypto';
import type {
  PayoutAccount,
  Property,
  RentTransaction,
  UserRole,
} from '../../src/types/domain';

const DEMO_LABEL = 'DEMO DATA';

export function roleCanManageRent(role: UserRole): boolean {
  return role === 'landlord' || role === 'property_manager' || role === 'admin';
}

export function computeRentReceiptHash(payload: {
  id: string;
  propertyId: string;
  direction: string;
  billingPeriod: string;
  amountPaid: number;
  utrReference?: string;
  paidAt?: string;
}): string {
  const canonical = JSON.stringify({
    id: payload.id,
    propertyId: payload.propertyId,
    direction: payload.direction,
    billingPeriod: payload.billingPeriod,
    amountPaid: payload.amountPaid,
    utrReference: payload.utrReference || '',
    paidAt: payload.paidAt || '',
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

export function buildSeededDemoPayoutAccounts(properties: Property[]): PayoutAccount[] {
  const prop1 = properties.find((p) => p.id === 'PROP-001');
  const prop2 = properties.find((p) => p.id === 'PROP-002');
  const prop3 = properties.find((p) => p.id === 'PROP-003');

  const p1Participants = prop1?.participantIds || [
    'demo_lld_ananya',
    'demo_mgr_rahul',
    'demo_tnt_arjun',
  ];
  const p2Participants = prop2?.participantIds || [
    'demo_lld_ananya',
    'demo_mgr_rahul',
    'demo_tnt_priya',
  ];
  const p3Participants = prop3?.participantIds || [
    'demo_lld_ananya',
    'demo_mgr_rahul',
  ];

  const seeded: PayoutAccount[] = [
    {
      id: 'PAY-OWNER-P1',
      userId: 'demo_lld_ananya',
      propertyId: 'PROP-001',
      ownerId: 'demo_lld_ananya',
      participantIds: p1Participants,
      role: 'landlord',
      accountHolderName: 'Ananya Mehta',
      upiId: 'ananya.mehta@okaxis.demo',
      bankName: 'HDFC Bank',
      accountNumberMasked: 'XXXX XXXX 4821',
      accountLast4: '4821',
      ifscCode: 'HDFC0001245',
      accountType: 'savings',
      preferredMethod: 'upi',
      verified: true,
      isDemo: true,
      demoLabel: DEMO_LABEL,
      createdAt: '2026-10-01T10:00:00+05:30',
      updatedAt: '2026-10-01T10:00:00+05:30',
    },
    {
      id: 'PAY-TENANT-P1',
      userId: 'demo_tnt_arjun',
      propertyId: 'PROP-001',
      ownerId: 'demo_lld_ananya',
      participantIds: p1Participants,
      role: 'tenant',
      accountHolderName: 'Arjun Verma',
      upiId: 'arjun.verma@okicici.demo',
      bankName: 'ICICI Bank',
      accountNumberMasked: 'XXXX XXXX 3904',
      accountLast4: '3904',
      ifscCode: 'ICIC0000412',
      accountType: 'savings',
      preferredMethod: 'upi',
      verified: true,
      isDemo: true,
      demoLabel: DEMO_LABEL,
      createdAt: '2026-10-01T10:15:00+05:30',
      updatedAt: '2026-10-01T10:15:00+05:30',
    },
    {
      id: 'PAY-OWNER-P2',
      userId: 'demo_lld_ananya',
      propertyId: 'PROP-002',
      ownerId: 'demo_lld_ananya',
      participantIds: p2Participants,
      role: 'landlord',
      accountHolderName: 'Ananya Mehta',
      upiId: 'ananya.mehta@okaxis.demo',
      bankName: 'HDFC Bank',
      accountNumberMasked: 'XXXX XXXX 4821',
      accountLast4: '4821',
      ifscCode: 'HDFC0001245',
      accountType: 'savings',
      preferredMethod: 'upi',
      verified: true,
      isDemo: true,
      demoLabel: DEMO_LABEL,
      createdAt: '2026-09-15T10:00:00+05:30',
      updatedAt: '2026-09-15T10:00:00+05:30',
    },
    {
      id: 'PAY-TENANT-P2',
      userId: 'demo_tnt_priya',
      propertyId: 'PROP-002',
      ownerId: 'demo_lld_ananya',
      participantIds: p2Participants,
      role: 'tenant',
      accountHolderName: 'Priya Kapoor',
      upiId: 'priya.kapoor@oksbi.demo',
      bankName: 'State Bank of India',
      accountNumberMasked: 'XXXX XXXX 6158',
      accountLast4: '6158',
      ifscCode: 'SBIN0004109',
      accountType: 'savings',
      preferredMethod: 'bank_transfer',
      verified: true,
      isDemo: true,
      demoLabel: DEMO_LABEL,
      createdAt: '2026-09-15T10:20:00+05:30',
      updatedAt: '2026-09-15T10:20:00+05:30',
    },
    {
      id: 'PAY-MGR-P3',
      userId: 'demo_mgr_rahul',
      propertyId: 'PROP-003',
      ownerId: 'demo_lld_ananya',
      participantIds: p3Participants,
      role: 'property_manager',
      accountHolderName: 'Rahul Sharma (Escrow Ops)',
      upiId: 'rahul.ops@okhdfc.demo',
      bankName: 'Axis Bank',
      accountNumberMasked: 'XXXX XXXX 7712',
      accountLast4: '7712',
      ifscCode: 'UTIB0000198',
      accountType: 'current',
      preferredMethod: 'bank_transfer',
      verified: true,
      isDemo: true,
      demoLabel: DEMO_LABEL,
      createdAt: '2026-10-10T11:00:00+05:30',
      updatedAt: '2026-10-10T11:00:00+05:30',
    },
  ];

  return seeded;
}

export function buildSeededDemoRentTransactions(properties: Property[]): RentTransaction[] {
  const prop1 = properties.find((p) => p.id === 'PROP-001');
  const prop2 = properties.find((p) => p.id === 'PROP-002');
  const p1Participants = prop1?.participantIds || [
    'demo_lld_ananya',
    'demo_mgr_rahul',
    'demo_tnt_arjun',
  ];
  const p2Participants = prop2?.participantIds || [
    'demo_lld_ananya',
    'demo_mgr_rahul',
    'demo_tnt_priya',
  ];

  const tx1PaidAt = '2026-11-03T11:18:00+05:30';
  const tx3PaidAt = '2026-12-08T16:40:00+05:30';
  const tx5PaidAt = '2026-11-22T14:05:00+05:30';

  const items: RentTransaction[] = [
    {
      id: 'RENT-001',
      propertyId: 'PROP-001',
      ownerId: 'demo_lld_ananya',
      participantIds: p1Participants,
      direction: 'tenant_to_owner',
      category: 'monthly_rent',
      billingPeriod: 'Nov 2026',
      payerUid: 'demo_tnt_arjun',
      payerName: 'Arjun Verma',
      payeeUid: 'demo_lld_ananya',
      payeeName: 'Ananya Mehta',
      currency: 'INR',
      amountDue: 42000,
      amountPaid: 42000,
      lateFee: 0,
      status: 'verified',
      paymentMethod: 'upi',
      targetUpiId: 'ananya.mehta@okaxis.demo',
      targetBankMasked: 'XXXX XXXX 4821',
      targetIfsc: 'HDFC0001245',
      utrReference: 'UPI630894112098',
      receiptHash: computeRentReceiptHash({
        id: 'RENT-001',
        propertyId: 'PROP-001',
        direction: 'tenant_to_owner',
        billingPeriod: 'Nov 2026',
        amountPaid: 42000,
        utrReference: 'UPI630894112098',
        paidAt: tx1PaidAt,
      }),
      dueDate: '2026-11-05',
      paidAt: tx1PaidAt,
      verifiedByUid: 'demo_lld_ananya',
      verifiedByName: 'Ananya Mehta',
      verifiedAt: '2026-11-03T12:02:00+05:30',
      notes: 'DEMO DATA: November rent settled on time via UPI with verified owner receipt.',
      isDemo: true,
      demoLabel: DEMO_LABEL,
      createdAt: '2026-11-01T09:00:00+05:30',
      updatedAt: '2026-11-03T12:02:00+05:30',
    },
    {
      id: 'RENT-002',
      propertyId: 'PROP-001',
      ownerId: 'demo_lld_ananya',
      participantIds: p1Participants,
      direction: 'tenant_to_owner',
      category: 'monthly_rent',
      billingPeriod: 'Dec 2026',
      payerUid: 'demo_tnt_arjun',
      payerName: 'Arjun Verma',
      payeeUid: 'demo_lld_ananya',
      payeeName: 'Ananya Mehta',
      currency: 'INR',
      amountDue: 42000,
      amountPaid: 0,
      lateFee: 0,
      status: 'due',
      targetUpiId: 'ananya.mehta@okaxis.demo',
      targetBankMasked: 'XXXX XXXX 4821',
      targetIfsc: 'HDFC0001245',
      dueDate: '2026-12-05',
      notes: 'DEMO DATA: December monthly rent demand ready for UPI or bank transfer.',
      isDemo: true,
      demoLabel: DEMO_LABEL,
      createdAt: '2026-12-01T09:00:00+05:30',
      updatedAt: '2026-12-01T09:00:00+05:30',
    },
    {
      id: 'RENT-003',
      propertyId: 'PROP-001',
      ownerId: 'demo_lld_ananya',
      participantIds: p1Participants,
      direction: 'owner_to_tenant',
      category: 'repair_reimbursement',
      billingPeriod: 'Dec 2026',
      payerUid: 'demo_lld_ananya',
      payerName: 'Ananya Mehta',
      payeeUid: 'demo_tnt_arjun',
      payeeName: 'Arjun Verma',
      currency: 'INR',
      amountDue: 3850,
      amountPaid: 3850,
      lateFee: 0,
      status: 'payment_submitted',
      paymentMethod: 'upi',
      targetUpiId: 'arjun.verma@okicici.demo',
      targetBankMasked: 'XXXX XXXX 3904',
      targetIfsc: 'ICIC0000412',
      utrReference: 'UPI634209887412',
      receiptHash: computeRentReceiptHash({
        id: 'RENT-003',
        propertyId: 'PROP-001',
        direction: 'owner_to_tenant',
        billingPeriod: 'Dec 2026',
        amountPaid: 3850,
        utrReference: 'UPI634209887412',
        paidAt: tx3PaidAt,
      }),
      paidAt: tx3PaidAt,
      notes: 'DEMO DATA: Owner returned plumbing valve repair expense directly to tenant UPI — awaiting tenant acknowledgement.',
      isDemo: true,
      demoLabel: DEMO_LABEL,
      createdAt: tx3PaidAt,
      updatedAt: tx3PaidAt,
    },
    {
      id: 'RENT-004',
      propertyId: 'PROP-002',
      ownerId: 'demo_lld_ananya',
      participantIds: p2Participants,
      direction: 'tenant_to_owner',
      category: 'monthly_rent',
      billingPeriod: 'Dec 2026',
      payerUid: 'demo_tnt_priya',
      payerName: 'Priya Kapoor',
      payeeUid: 'demo_lld_ananya',
      payeeName: 'Ananya Mehta',
      currency: 'INR',
      amountDue: 34000,
      amountPaid: 0,
      lateFee: 500,
      status: 'overdue',
      targetUpiId: 'ananya.mehta@okaxis.demo',
      targetBankMasked: 'XXXX XXXX 4821',
      targetIfsc: 'HDFC0001245',
      dueDate: '2026-12-05',
      notes: 'DEMO DATA: Overdue monthly rent for Skyline Heights (includes grace period reminder).',
      isDemo: true,
      demoLabel: DEMO_LABEL,
      createdAt: '2026-12-01T09:00:00+05:30',
      updatedAt: '2026-12-10T09:00:00+05:30',
    },
    {
      id: 'RENT-005',
      propertyId: 'PROP-002',
      ownerId: 'demo_lld_ananya',
      participantIds: p2Participants,
      direction: 'owner_to_tenant',
      category: 'advance_return',
      billingPeriod: 'Nov 2026',
      payerUid: 'demo_lld_ananya',
      payerName: 'Ananya Mehta',
      payeeUid: 'demo_tnt_priya',
      payeeName: 'Priya Kapoor',
      currency: 'INR',
      amountDue: 6500,
      amountPaid: 6500,
      lateFee: 0,
      status: 'returned',
      paymentMethod: 'imps_neft',
      targetUpiId: 'priya.kapoor@oksbi.demo',
      targetBankMasked: 'XXXX XXXX 6158',
      targetIfsc: 'SBIN0004109',
      utrReference: 'IMPS20261122998412',
      receiptHash: computeRentReceiptHash({
        id: 'RENT-005',
        propertyId: 'PROP-002',
        direction: 'owner_to_tenant',
        billingPeriod: 'Nov 2026',
        amountPaid: 6500,
        utrReference: 'IMPS20261122998412',
        paidAt: tx5PaidAt,
      }),
      paidAt: tx5PaidAt,
      verifiedByUid: 'demo_tnt_priya',
      verifiedByName: 'Priya Kapoor',
      verifiedAt: '2026-11-22T15:10:00+05:30',
      notes: 'DEMO DATA: Excess society maintenance advance refunded to tenant SBI bank account and acknowledged.',
      isDemo: true,
      demoLabel: DEMO_LABEL,
      createdAt: tx5PaidAt,
      updatedAt: '2026-11-22T15:10:00+05:30',
    },
  ];

  return items;
}
