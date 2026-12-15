// Bangladeshi mobile numbers, as people type them: Bangla digits, spaces, dashes, +88
export const normalizeBdPhone = (value: unknown): string => {
  const digits = String(value ?? '')
    .replace(/[০-৯]/g, d => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))
    .replace(/\D/g, '')
    .replace(/^88(?=01)/, '');
  return /^01[3-9]\d{8}$/.test(digits) ? digits : '';
};

// Every way the same number may already be saved on a user
export const phoneVariants = (phone: string): string[] => [phone, `88${phone}`, `+88${phone}`];
