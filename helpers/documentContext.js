/**
 * Canonical document context identifiers and Unicode-safe keyword matching.
 * Shared across local heuristics, Gemini prompt instructions, and API responses.
 */

const CANONICAL_CONTEXTS = [
    'travel_ticket',
    'flight_itinerary',
    'resume_profile',
    'financial_billing',
    'legal_contract',
    'technical_spec',
    'academic_paper',
    'general',
];

const LEGACY_CONTEXT_MAP = {
    travel: 'travel_ticket',
    resume: 'resume_profile',
    financial: 'financial_billing',
    legal: 'legal_contract',
    technical: 'technical_spec',
    academic: 'academic_paper',
};

const CONTEXT_LABELS = {
    travel_ticket: 'Travel & Tickets',
    flight_itinerary: 'Flight & Travel',
    resume_profile: 'Candidate Profile',
    financial_billing: 'Financial Overview',
    legal_contract: 'Legal & Terms',
    technical_spec: 'Technical Specs',
    academic_paper: 'Academic Summary',
    general: 'General Document',
};

const normalizeDocumentContext = (value) => {
    const key = String(value || '').trim().toLowerCase();
    if (!key) return 'general';
    if (CANONICAL_CONTEXTS.includes(key)) return key;
    if (LEGACY_CONTEXT_MAP[key]) return LEGACY_CONTEXT_MAP[key];
    return 'general';
};

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Matches any phrase using Unicode letter/number boundaries so Cyrillic keywords
 * work reliably (JavaScript \b only treats ASCII \w as word characters).
 */
const hasUnicodeKeyword = (text, keywords) => {
    const sample = String(text || '');
    if (!sample || !Array.isArray(keywords) || keywords.length === 0) return false;
    const body = keywords.map(escapeRegex).join('|');
    const regex = new RegExp(
        `(?:^|[^\\p{L}\\p{N}_])(?:${body})(?=$|[^\\p{L}\\p{N}_])`,
        'iu'
    );
    return regex.test(sample);
};

module.exports = {
    CANONICAL_CONTEXTS,
    LEGACY_CONTEXT_MAP,
    CONTEXT_LABELS,
    normalizeDocumentContext,
    hasUnicodeKeyword,
};
