export type SeatState = 'available' | 'held' | 'funded';
export type AllocationMode = 'direct' | 'shared';

export interface Seat { id: string; number: number; state: SeatState }
export interface TableView {
  id: string; code: string; number: number; capacity: number; closed: boolean; seats: Seat[];
}
export interface SiteView {
  id: string; slug: string; name: string; district: string; city: string; closed: boolean;
  photoUrl: string | null;
}
export interface DayView { id: string; date: string; label: string }
export interface SiteDayView {
  id: string; siteId: string; dayId: string; closesAt: string; open: boolean;
  available: number; unitPriceHalalas: number;
}
export interface CampaignView {
  slug: string; orgName: string; campaignName: string; productName: string; logoUrl: string | null;
  mode: AllocationMode; currency: string; mealPriceHalalas: number; defaultCapacity: number;
  isDemo: boolean; live: boolean; notLiveReasons: string[]; holdMinutes: number;
  sharedGoal: number; sharedFunded: number; sharedHeld: number;
  license: string | null; contact: string | null; privacyUrl: string | null; refundUrl: string | null;
  sites: SiteView[]; days: DayView[]; siteDays: SiteDayView[];
}
export interface Availability {
  siteDayId: string; siteId: string; dayId: string; open: boolean; closesAt: string;
  unitPriceHalalas: number; tables: TableView[]; asOf: string;
}
export interface PublicTable {
  code: string; number: number; capacity: number; funded: number; held: number; remaining: number;
  siteDayId: string; siteName: string; city: string; siteSlug: string; date: string; dayLabel: string;
  complete: boolean; open: boolean; campaignSlug: string; unitPriceHalalas: number;
}
export interface OrderLine { tableNumber: number; tableCode: string; seats: number[]; capacity: number; funded: number }
export type OrderStatus =
  | 'held' | 'pending_payment' | 'paid' | 'failed' | 'cancelled' | 'expired' | 'review' | 'refunded';
export interface FieldStage { stage: 'prepared' | 'distributed'; meals: number; recordedAt: string; siteName: string }
export interface OrderView {
  ref: string; status: OrderStatus; mode: AllocationMode; isDemo: boolean; campaignSlug: string;
  mealCount: number; unitPriceHalalas: number; totalHalalas: number; currency: string;
  holdExpiresAt: string | null; createdAt: string; paidAt: string | null;
  siteName: string | null; city: string | null; date: string | null; dayLabel: string | null;
  lines: OrderLine[]; field: FieldStage[]; checkoutUrl: string | null; canRetry: boolean;
  officialReceiptUrl: string | null; orgName: string; campaignName: string; logoUrl: string | null;
}
export interface Quote {
  mealCount: number; unitPriceHalalas: number; totalHalalas: number; currency: string;
  priceChanged: boolean; unavailableSeatIds: string[];
  tables: { tableNumber: number; tableCode: string; meals: number; completes: boolean }[];
}
export interface Alternative {
  siteDayId: string; siteName: string; date: string; dayLabel: string;
  mealCount: number; unitPriceHalalas: number; totalHalalas: number;
}
export type Utm = Partial<Record<'utm_source' | 'utm_medium' | 'utm_campaign' | 'utm_content', string>>;
export interface HoldRequest {
  campaign?: string; siteDayId?: string; seatIds?: string[]; meals?: number;
  expectedUnitPriceHalalas: number; idempotencyKey: string; utm?: Utm;
}
export interface HoldResponse { token: string; followUrl: string; order: OrderView }
export interface ApiErrorBody {
  error: { code: string; message: string; unavailableSeatIds?: string[]; alternative?: Alternative | null; unitPriceHalalas?: number };
}
