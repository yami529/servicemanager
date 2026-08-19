import { RegistrationStatus, RegistrationSource, MobileUserContext } from '@prisma/client';

export interface ThirdPartyRegistrationRequest {
  service: 'REGISTRATION';
  service_action: 'MOBILE_BANKING_REGISTRATION' | 'WALLET_REGISTRATION';
  phone_number: string;
  customer_number?: string;
  email_address?: string;
  first_name?: string;
  last_name?: string;
  profile_name?: string;
  profile_type?: string;
  company?: string;
  branch_code?: string;
  account_officer?: string;
  inputter?: string;
  authoriser?: string;
  created_by?: string;
  authorised_by?: string;
  user_id?: string;
  password?: string;
  // Wallet-specific fields
  id_number?: string;
  id_image?: string;
  // Device info
  device_id?: string;
  device_name?: string;
  device_model?: string;
  device_os?: string;
}

export interface RequestedRegistrationCreate {
  sourceIp: string;
  requestBody: ThirdPartyRegistrationRequest;
  source?: RegistrationSource;
  context?: MobileUserContext;
  phoneNumber: string;
  customerNumber?: string; // Now optional for wallet
  emailAddress?: string;
  firstName?: string;
  lastName?: string;
  profileType?: string;
  company?: string;
  branchCode?: string;
  createdBy?: string;
  authorisedBy?: string;
  // Wallet fields
  password?: string;
  idNumber?: string;
  idImage?: string;
  // Device info
  deviceId?: string;
  deviceName?: string;
  deviceModel?: string;
  deviceOs?: string;
}

export interface RequestedRegistrationUpdate {
  status?: RegistrationStatus;
  processedAt?: Date;
  mobileUserId?: number;
  errorMessage?: string;
  retryCount?: number;
  lastRetryAt?: Date;
  processedBy?: number;
  notes?: string;
}

export interface RequestedRegistrationWithRelations {
  id: number;
  sourceIp: string;
  requestBody: any;
  source: RegistrationSource;
  context: MobileUserContext;
  phoneNumber: string;
  customerNumber: string | null;
  emailAddress: string | null;
  firstName: string | null;
  lastName: string | null;
  profileType: string | null;
  company: string | null;
  branchCode: string | null;
  password: string | null;
  idNumber: string | null;
  idImage: string | null;
  deviceId: string | null;
  deviceName: string | null;
  deviceModel: string | null;
  deviceOs: string | null;
  status: RegistrationStatus;
  processedAt: Date | null;
  mobileUserId: number | null;
  errorMessage: string | null;
  retryCount: number;
  lastRetryAt: Date | null;
  processedBy: number | null;
  notes: string | null;
  createdBy: string | null;
  authorisedBy: string | null;
  createdAt: Date;
  updatedAt: Date;
  mobileUser?: {
    id: number;
    username: string | null;
    phoneNumber: string | null;
    customerNumber: string | null;
  } | null;
  processedByUser?: {
    id: number;
    email: string;
    name: string | null;
  } | null;
}

export interface RegistrationFilters {
  status?: RegistrationStatus;
  source?: RegistrationSource;
  context?: MobileUserContext;
  customerNumber?: string;
  phoneNumber?: string;
  sourceIp?: string;
  fromDate?: Date;
  toDate?: Date;
}

export type RequestedRegistration = RequestedRegistrationWithRelations;
