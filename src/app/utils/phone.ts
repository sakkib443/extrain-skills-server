// Bangladeshi mobile numbers, as people type them: Bangla digits, spaces, dashes, +88
export const normalizeBdPhone = (value: unknown): string => {
  const digits = String(value ?? '')
    .replace(/[০-৯]/g, d => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))
    .replace(/\D/g, '')
    .replace(/^88(?=01)/, '');
  return /^01[3-9]\d{8}$/.test(digits) ? digits : '';
};

// The users collection needs a unique email, so someone who signs up with only a phone number gets
// this stand-in. It can never receive mail; realEmail hides it wherever an address is used.
const NO_EMAIL = '@no-email.invalid';
export const standInEmail = (phone: string): string => `${phone}${NO_EMAIL}`;
export const realEmail = (email?: string): string => (email && !email.endsWith(NO_EMAIL) ? email : '');

// Every way the same number may already be saved on a user
export const phoneVariants = (phone: string): string[] => [phone, `88${phone}`, `+88${phone}`];
