export interface WhatsAppTemplate {
  id: string;
  label: string;
  subject: string;
  buildMessage: (ctx: {
    contactName: string;
    companyName: string;
    myCompany: string;
    requirement?: string | null;
  }) => string;
}

export function formatWhatsAppDigits(rawPhone?: string | null): string {
  const digits = (rawPhone || '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  return digits;
}

export function buildWhatsAppUrl(rawPhone: string | null | undefined, message: string): string {
  const digits = formatWhatsAppDigits(rawPhone);
  if (!digits) return '';
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export const WHATSAPP_FOLLOWUP_TEMPLATES: WhatsAppTemplate[] = [
  {
    id: 'interested_check',
    label: 'Are you interested?',
    subject: 'WhatsApp: Interest Check',
    buildMessage: ({ contactName, myCompany, requirement }) => {
      const req = requirement ? ` regarding ${requirement}` : '';
      return `Hello ${contactName}, this is from ${myCompany}. Following up on our conversation${req}. Could you please let us know if you are interested in moving forward or if you have any questions? Looking forward to your reply!`;
    },
  },
  {
    id: 'demo_invite',
    label: 'Schedule Demo',
    subject: 'WhatsApp: Demo Follow-up',
    buildMessage: ({ contactName, myCompany, requirement }) => {
      const req = requirement ? ` (${requirement})` : '';
      return `Hello ${contactName}, greetings from ${myCompany}! Would you like us to arrange a quick 15-minute live demo${req}? Please share a convenient time today or tomorrow.`;
    },
  },
  {
    id: 'quotation_followup',
    label: 'Quotation Check',
    subject: 'WhatsApp: Quotation Follow-up',
    buildMessage: ({ contactName, myCompany }) =>
      `Hello ${contactName}, checking in from ${myCompany} regarding the quotation we shared with you. Please let us know if you need any customizations or would like us to activate your setup.`,
  },
  {
    id: 'gentle_checkin',
    label: 'Friendly Follow-up',
    subject: 'WhatsApp: Friendly Check-in',
    buildMessage: ({ contactName, myCompany, requirement }) => {
      const req = requirement ? ` for ${requirement}` : '';
      return `Hi ${contactName}, hope you're doing well! Just a quick check-in from ${myCompany}${req}. Whenever you're ready to discuss next steps, feel free to reply here or call us anytime.`;
    },
  },
  {
    id: 'close_or_not',
    label: 'Yes / Not Interested?',
    subject: 'WhatsApp: Status Confirmation',
    buildMessage: ({ contactName, myCompany }) =>
      `Hello ${contactName}, thank you for connecting with ${myCompany} earlier. Should we keep this requirement active for you, or are you not looking for it right now? Please reply "Interested" or "Not now" so we can update our records accordingly. Thank you!`,
  },
  {
    id: 'payment_reminder',
    label: 'Payment Reminder',
    subject: 'WhatsApp: Payment Follow-up',
    buildMessage: ({ contactName, companyName, myCompany }) =>
      `Hello ${contactName}, friendly reminder from ${myCompany} regarding the pending payment for ${companyName}. Please let us know once completed or if you need our UPI QR / invoice copy.`,
  },
];

