const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const IBAN_RE = /\b[A-Z]{2}\d{2}[A-Z0-9]{10,30}\b/g;
const PHONE_RE = /(?<![A-Za-z0-9])\+?\d[\d \t().-]{7,18}\d(?![A-Za-z0-9])/g;
const DATE_RE = /^(?:\d{4}[-./]\d{2}[-./]\d{2}|\d{2}[-./]\d{2}[-./]\d{4})$/;

exports.redactSensitiveText = (text = "") =>
  String(text)
    .replace(EMAIL_RE, "[REDACTED_EMAIL]")
    .replace(IBAN_RE, "[REDACTED_IBAN]")
    .replace(PHONE_RE, (match) => {
      const trimmed = match.trim();
      if (DATE_RE.test(trimmed)) return match;
      const digits = trimmed.replace(/\D/g, "");
      if (digits.length < 9 || digits.length > 15) return match;
      return "[REDACTED_PHONE]";
    });
