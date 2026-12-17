export const categories = [
  "Audio",
  "Displays",
  "Accessories",
  "Storage",
  "Cameras",
  "Networking",
] as const;
export type Product = {
  id: number;
  name: string;
  category: (typeof categories)[number];
  location: string;
  stock: number;
  cents: number;
};
export type Movement = {
  id: number;
  product: number;
  name: string;
  delta: number;
  balance: number;
  note: string;
  created: string;
};
export type Summary = {
  products: number;
  units: number;
  value: number;
  low: number;
  empty: number;
};
export const limits = [25, 100, 1000, 10000];
export const lowStock = 10;
export const maxStock = 1000000;
