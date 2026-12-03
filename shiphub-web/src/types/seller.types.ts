export interface Seller {
  id: string;
  seller_id?: string;
  name: string;
  email: string;
}

export interface PickupAddress {
  id: string;
  pickUpAdressId: string;
  seller_id: string;
  label: string;
  city: string;
  address: string;
  pincode: string;
}
