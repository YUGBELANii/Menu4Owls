export type Product = {
  id: string;
  name: string;
  price: number;
  category: string | null;
  image_url: string | null;
  description: string | null;
  available: boolean;
  created_at?: string;
};

export type Category = {
  id: string;
  name: string;
  slug?: string | null;
  sort_order?: number | null;
};

export type CartItem = {
  id: string;
  name: string;
  price: number;
  qty: number;
  image_url?: string | null;
};

export type FulfillmentType = "delivery" | "takeout";

export type StoreStatus = {
  is_open: boolean;
  is_late: boolean;
  message: string;
};

export type Banner = {
  id: string;
  title: string;
  content: string;
  image_url: string | null;
  destination_url: string | null;
  is_featured: boolean;
  placement: "hero" | "slider";
  theme: "gold" | "blood" | "dark" | "vyapione";
  display_order: number;
  visible: boolean;
  starts_at: string | null;
  ends_at: string | null;
  created_at?: string;
};

export type Order = {
  id: string;
  order_token?: string | null;
  items: any;
  subtotal: number;
  discount: number;
  delivery_fee: number;
  total: number;
  status: string;
  fulfillment_type?: "delivery" | "takeout";
  customer_name?: string | null;
  customer_phone?: string | null;
  source?: string | null;
  created_at: string;
  policy_accepted?: boolean;
};
