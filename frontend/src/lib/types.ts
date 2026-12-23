export type Paginated<T> = { count: number; next: string | null; previous: string | null; results: T[] };

export type User = {
  id: number;
  phone: string;
  full_name: string;
  photo: string | null;
  is_landlord: boolean;
  is_tenant: boolean;
  phone_verified: boolean;
  phone_verified_at?: string | null;
  language?: "bn" | "en";
  is_staff?: boolean;
};

export type Area = { id: number; parent: number | null; level: string; name_bn: string; name_en: string; has_children: boolean };
export type AreaPathItem = { id: number; level: string; name_bn: string; name_en: string };

export type Building = {
  id: number;
  area: number;
  area_path: AreaPathItem[];
  name: string;
  address: string;
  latitude: string | null;
  longitude: string | null;
  total_floors: number;
  has_lift: boolean;
  has_guard: boolean;
  has_generator: boolean;
  has_parking: boolean;
  flat_count: number;
};

export type Flat = {
  id: number;
  building: number;
  building_name: string;
  flat_no: string;
  floor: number;
  size_sqft: number | null;
  bedrooms: number;
  bathrooms: number;
  balconies: number;
  has_drawing: boolean;
  has_dining: boolean;
  gas_type: string;
  current_tenancy: { id: number; tenant_name: string; status: string; start_date: string } | null;
  open_listing: { id: number; status: string; title: string } | null;
};

export type ListingImage = { id: number; image: string; caption: string; sort_order: number };

export type Listing = {
  id: number;
  title: string;
  rent: string;
  advance: string;
  available_from: string;
  tenant_type: string;
  status: string;
  cover: string | null;
  flat: Omit<Flat, "building" | "building_name" | "current_tenancy" | "open_listing">;
  building: Omit<Building, "area" | "flat_count">;
  avg_rating: number | null;
  review_count: number;
  is_saved: boolean;
  is_owner: boolean;
  created_at: string;
};

export type ListingReview = {
  id: number;
  rating: number;
  comment: string;
  reply: string;
  author_name: string;
  leave_reason: string;
  stayed_from: string;
  stayed_to: string | null;
  created_at: string;
};

export type ListingDetail = Listing & {
  description: string;
  images: ListingImage[];
  landlord: User | null; // null when logged out
  reviews: ListingReview[];
  my_request: { id: number; status: string } | null;
  conversation_id: number | null;
};

export type Message = {
  id: number;
  conversation: number;
  sender: number;
  body: string;
  image: string | null;
  read_at: string | null;
  created_at: string;
};

export type Conversation = {
  id: number;
  listing: number;
  listing_title: string;
  listing_status: string;
  tenant: number;
  other_party: User;
  am_landlord: boolean;
  last_message: { body: string; has_image: boolean; sender: number; created_at: string } | null;
  unread_count: number;
  updated_at: string;
};

export type RentRequest = {
  id: number;
  listing: number;
  listing_title: string;
  listing_rent: string;
  tenant: User;
  landlord: User;
  am_landlord: boolean;
  message: string;
  move_in_date: string | null;
  status: string;
  decided_at: string | null;
  tenancy_id: number | null;
  created_at: string;
};

export type Tenancy = {
  id: number;
  flat: number;
  flat_no: string;
  floor: number;
  building_name: string;
  address: string;
  tenant: User;
  landlord: User;
  am_landlord: boolean;
  monthly_rent: string;
  advance_paid: string;
  start_date: string;
  end_date: string | null;
  status: string;
  leave_reason: string;
  is_active: boolean | null;
  form_status: string | null;
  documents_summary: Record<string, string>;
  my_review_id: number | null;
};

export type Member = { id?: number; kind: string; name: string; age: number | null; relation: string; occupation: string; phone: string };

export type TenantForm = {
  id?: number;
  father_name: string;
  birth_date: string | null;
  marital_status: string;
  permanent_address: string;
  occupation: string;
  workplace_address: string;
  religion: string;
  education: string;
  nid: string;
  passport: string;
  emergency_name: string;
  emergency_relation: string;
  emergency_phone: string;
  previous_landlord: string;
  previous_landlord_phone: string;
  previous_address: string;
  previous_leave_reason: string;
  members: Member[];
  status?: string;
  approved_at?: string | null;
};

export type TenantDocument = {
  id: number;
  kind: string;
  is_hard_copy: boolean;
  has_file: boolean;
  file_name: string;
  status: string;
  note: string;
  approved_at: string | null;
  created_at: string;
};

export type RecurringCharge = { id: number; tenancy: number; bill_type: string; amount: string };

export type Payment = {
  id: number;
  bill: number;
  amount: string;
  method: string;
  transaction_id: string;
  status: string;
  paid_at: string;
  confirmed_at: string | null;
};

export type Bill = {
  id: number;
  tenancy: number;
  tenant_name: string;
  flat_label: string;
  am_landlord: boolean;
  bill_type: string;
  month: string;
  label: string;
  amount: string;
  due_date: string;
  status: string;
  meter_photo: string | null;
  paid_amount: string;
  payments: Payment[];
};

export type BillSummary = {
  month: string;
  rows: {
    tenancy: number;
    tenant_name: string;
    tenant_phone: string;
    flat: string;
    billed: string;
    paid: string;
    due: string;
    pending_confirmation: number;
    bills: { id: number; bill_type: string; amount: string; paid: string; status: string }[];
  }[];
  totals: { billed: string; paid: string; due: string; pending_confirmation: number };
};

export type Review = {
  id: number;
  tenancy: number;
  author: User;
  target: "property" | "tenant";
  rating: number;
  comment: string;
  reply: string;
  is_hidden: boolean;
  flat_label: string;
  leave_reason: string;
  can_reply: boolean;
  created_at: string;
};

export type Notification = { id: number; kind: string; data: Record<string, string | number>; read_at: string | null; created_at: string };
