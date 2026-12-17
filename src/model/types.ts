export type Priority = 'Most wanted' | 'Nice to have' | 'Surprise me';
export type GiftStatus = 'Not started' | 'Shopping' | 'Purchased' | 'Sent';
export type ExchangeStatus = 'OPEN' | 'DRAWN' | 'COMPLETED' | 'CANCELLED';

export interface Wish {
  id: string;
  name: string;
  price: number;
  url: string;
  priority: Priority;
  image?: string;
}

export interface PublicParticipant {
  id: string;
  name: string;
  city: string;
  joined: boolean;
  wishlistReady: boolean;
  giftStatus: GiftStatus;
  assignmentVersion?: number;
}

export interface Exchange {
  id: string;
  name: string;
  description: string;
  budget: number;
  currency: string;
  date: string;
  deadline: string;
  code: string;
  role: 'organiser' | 'participant';
  status: ExchangeStatus;
  version: number;
  drawn: boolean;
  participants: PublicParticipant[];
  restrictions?: [string, string][];
  myParticipant: PublicParticipant | null;
}

export interface WishlistData {
  items: Wish[];
  delivery: string;
  city: string;
}

export type AssignmentResponse =
  | { state: 'pending' }
  | {
      state: 'ready';
      assignmentVersion: number;
      recipient: {
        id: string;
        name: string;
        city: string;
        wishes: Wish[];
        delivery: string;
      };
      budget: number;
      currency: string;
      giftStatus: GiftStatus;
    };

export interface RecoveryPreview {
  affected: number;
  participants: number;
  version: number;
}

export interface CreateExchangeInput {
  name: string;
  description: string;
  budget: number;
  currency: string;
  date: string;
  deadline: string;
  participate: boolean;
  participantName: string;
  city: string;
}

export interface DemoUser {
  sub: string;
  name: string;
  email: string;
  city?: string;
}

export interface ExchangeService {
  list(): Promise<Exchange[]>;
  get(id: string): Promise<Exchange>;
  create(input: CreateExchangeInput): Promise<Exchange>;
  join(id: string, input: { name: string; city: string }): Promise<Exchange>;
  getWishlist(id: string): Promise<WishlistData>;
  saveWishlist(id: string, data: WishlistData): Promise<WishlistData>;
  saveRestrictions(id: string, pairs: [string, string][]): Promise<Exchange>;
  runDraw(id: string): Promise<{ drawn: boolean; participantCount: number; version: number }>;
  getMyAssignment(id: string): Promise<AssignmentResponse>;
  updateGiftStatus(id: string, status: GiftStatus, assignmentVersion: number): Promise<{ giftStatus: GiftStatus }>;
  previewRecovery(id: string, participantId: string): Promise<RecoveryPreview>;
  confirmDropout(id: string, participantId: string, version?: number): Promise<{ affected?: number; participants?: number; removed?: boolean; version?: number }>;
}

export interface AuthService {
  getCurrentUser(): DemoUser | null;
  getAccessToken(): Promise<string>;
  signIn(email: string, password: string): Promise<DemoUser>;
  signUp(name: string, email: string, password: string, city?: string): Promise<DemoUser>;
  signOut(): void;
}
