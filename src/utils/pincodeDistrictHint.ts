export function inferDistrictAndStateFromPincode(
  pincode?: string
): { district: string; state: string } | null {
  const pin = String(pincode || '').replace(/\D/g, '');
  if (pin.length < 3) return null;
  if (pin.startsWith('2436')) {
    return { district: 'Budaun', state: 'Uttar Pradesh' };
  }
  if (pin.startsWith('243')) {
    return { district: 'Bareilly', state: 'Uttar Pradesh' };
  }
  if (pin.startsWith('2620') || pin.startsWith('2621') || pin.startsWith('2622')) {
    return { district: 'Pilibhit', state: 'Uttar Pradesh' };
  }
  if (pin.startsWith('242')) {
    return { district: 'Shahjahanpur', state: 'Uttar Pradesh' };
  }
  if (pin.startsWith('2449')) {
    return { district: 'Rampur', state: 'Uttar Pradesh' };
  }
  if (pin.startsWith('2440') || pin.startsWith('2441')) {
    return { district: 'Moradabad', state: 'Uttar Pradesh' };
  }
  if (pin.startsWith('2631')) {
    return { district: 'Udham Singh Nagar', state: 'Uttarakhand' };
  }
  return null;
}
