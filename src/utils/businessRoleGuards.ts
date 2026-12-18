import { Distributor, DistributorProduct, Shop, UserRole } from '../types/opm';

export interface AuthenticLocationInput {
  villageLocality?: string;
  town?: string;
  city?: string;
  tehsil?: string;
  district?: string;
  state?: string;
  pincode?: string;
  country?: string;
}

/**
 * Approved & active retailer check.
 * Customers, Distributors, and public discovery must NEVER see unverified, rejected,
 * out-of-stock/inactive, deactivated, or suspended retailer storefronts.
 */
export function isApprovedActiveRetailer(shop?: Partial<Shop> | null): boolean {
  if (!shop || !shop.id) return false;
  const approved =
    (shop.verified === true || shop.kycStatus === 'verified') &&
    shop.kycStatus !== 'rejected';
  const active =
    shop.inStock !== false &&
    shop.accountStatus !== 'suspended' &&
    shop.accountStatus !== 'deactivated';
  return approved && active;
}

/**
 * Approved & active distributor check.
 * Distributors only unlock directory access and B2B retailer visibility when approved & active.
 */
export function isApprovedActiveDistributor(dist?: Partial<Distributor> | null): boolean {
  if (!dist || !dist.id) return false;
  const approved =
    (dist.verified === true || dist.kycStatus === 'verified') &&
    dist.kycStatus !== 'rejected';
  const active =
    dist.active !== false &&
    dist.accountStatus !== 'suspended' &&
    dist.accountStatus !== 'deactivated';
  return approved && active;
}

export function filterApprovedActiveRetailers(shops: Shop[]): Shop[] {
  return shops.filter((shop) => isApprovedActiveRetailer(shop));
}

export function filterPermittedDistributorsForRetailer(
  distributors: Distributor[],
  viewerRole: UserRole | 'guest' = 'retailer'
): Distributor[] {
  if (viewerRole === 'customer' || viewerRole === 'guest') {
    return [];
  }
  return distributors.filter((dist) => isApprovedActiveDistributor(dist));
}

/**
 * Role-based Business Image Separation helpers:
 * - Retailer images belong strictly to approved/active Retailer profiles & storefronts.
 * - Distributor images belong strictly to Distributor profiles & permitted Retailer B2B views.
 */
export function getRetailerShopImage(
  shop?: Partial<Shop> | null,
  options?: { allowUnapprovedOwnerView?: boolean }
): string {
  if (!shop) return '';
  if (!options?.allowUnapprovedOwnerView && !isApprovedActiveRetailer(shop)) {
    return '';
  }
  return (shop.shopPhoto || shop.ownerPhoto || '').trim();
}

export function getRetailerOwnerImage(
  shop?: Partial<Shop> | null,
  options?: { allowUnapprovedOwnerView?: boolean }
): string {
  if (!shop) return '';
  if (!options?.allowUnapprovedOwnerView && !isApprovedActiveRetailer(shop)) {
    return '';
  }
  return (shop.ownerPhoto || '').trim();
}

export function getDistributorBusinessImage(
  dist?: Partial<Distributor> | null,
  viewerRole: UserRole | 'guest' = 'retailer',
  options?: { allowUnapprovedOwnerView?: boolean }
): string {
  if (!dist || viewerRole === 'customer' || viewerRole === 'guest') {
    return '';
  }
  if (!options?.allowUnapprovedOwnerView && !isApprovedActiveDistributor(dist)) {
    return '';
  }
  return (dist.photoUrl || '').trim();
}

export function getDistributorProductImage(
  product?: Partial<DistributorProduct> | null,
  viewerRole: UserRole | 'guest' = 'retailer'
): string {
  if (!product || viewerRole === 'customer' || viewerRole === 'guest') {
    return '';
  }
  return (product.photoUrl || '').trim();
}

function cleanToken(val?: string): string {
  return String(val ?? '').trim();
}

function equalsIgnoreCase(a?: string, b?: string): boolean {
  return cleanToken(a).toLowerCase() === cleanToken(b).toLowerCase();
}

/**
 * Formats authentic local place hierarchy WITHOUT replacing a smaller town/village
 * (e.g. Fatehganj) with a nearby city/district name (e.g. Bareilly).
 */
export function getAuthenticLocalPlaceName(loc: AuthenticLocationInput): string {
  const village = cleanToken(loc.villageLocality);
  const town = cleanToken(loc.town);
  const city = cleanToken(loc.city);
  const tehsil = cleanToken(loc.tehsil);
  const district = cleanToken(loc.district);

  if (village && town && !equalsIgnoreCase(village, town)) {
    return `${village}, ${town}`;
  }
  return village || town || city || tehsil || district || '';
}

export function formatAuthenticLocationLabel(
  loc: AuthenticLocationInput,
  options?: { includeCountry?: boolean; includePincode?: boolean }
): string {
  const localPrimary = cleanToken(loc.villageLocality) || cleanToken(loc.town) || cleanToken(loc.city);
  const secondaryTown =
    cleanToken(loc.town) && !equalsIgnoreCase(loc.town, localPrimary)
      ? cleanToken(loc.town)
      : cleanToken(loc.city) && !equalsIgnoreCase(loc.city, localPrimary)
        ? cleanToken(loc.city)
        : '';
  const tehsil =
    cleanToken(loc.tehsil) &&
    !equalsIgnoreCase(loc.tehsil, localPrimary) &&
    !equalsIgnoreCase(loc.tehsil, secondaryTown)
      ? cleanToken(loc.tehsil)
      : '';
  const district =
    cleanToken(loc.district) &&
    !equalsIgnoreCase(loc.district, localPrimary) &&
    !equalsIgnoreCase(loc.district, secondaryTown) &&
    !equalsIgnoreCase(loc.district, tehsil)
      ? cleanToken(loc.district)
      : '';
  const state = cleanToken(loc.state);
  const country = options?.includeCountry ? cleanToken(loc.country) : '';

  const parts = [localPrimary, secondaryTown, tehsil, district, state, country].filter(Boolean);
  const base = parts.join(', ');
  const pin = options?.includePincode ? cleanToken(loc.pincode) : '';
  if (pin) {
    return base ? `${base} - ${pin}` : pin;
  }
  return base;
}
