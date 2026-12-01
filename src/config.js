// Single source for survey wording. Change wording here and in the brief together.

export const STEPS = [
  'intro', 'q1', 'q2', 'q3', 'q4', 'budget', 'brands', 'reveal',
  'q5', 'q7', 'q8', 'q9', 'q11', 'q12', 'q10', 'thanks',
];

export const TOTAL_QUESTIONS = 13;

export const PROGRESS = {
  intro: 0,
  q1: 1,
  q2: 2,
  q3: 3,
  q4: 4,
  budget: 5,
  brands: 6,
  reveal: 6,
  q5: 7,
  q7: 8,
  q8: 9,
  q9: 10,
  q11: 11,
  q12: 12,
  q10: 13,
  thanks: 13,
};

export const QUESTION_LABELS = {
  q1: 'Question 1',
  q2: 'Question 2',
  q3: 'Question 3',
  q4: 'Question 4',
  budget: 'Question 5',
  brands: 'Question 6',
  q5: 'Question 7',
  q7: 'Question 8',
  q8: 'Question 9',
  q9: 'Question 10',
  q11: 'Question 11',
  q12: 'Question 12',
  q10: 'Question 13',
};

export const Q1_OPTIONS = [
  { id: 'Petrol bike under 150cc', cls: 'under150', geared: true },
  { id: 'Petrol 150-200cc', cls: '150-200', geared: true },
  { id: 'Petrol 200-350cc', cls: '200-350', geared: true },
  { id: 'Petrol 350cc+', cls: '350plus', geared: true },
  { id: 'Scooter', cls: '150-200', geared: false },
  { id: 'Electric motorcycle', cls: '150-200', geared: false },
  { id: 'Electric scooter', cls: '150-200', geared: false },
  { id: 'Nothing yet', cls: '150-200', geared: false },
];

export const CLASS_LABELS = {
  under150: 'Petrol under 150cc',
  '150-200': 'Petrol 150-200cc',
  '200-350': 'Petrol 200-350cc',
  '350plus': 'Petrol 350cc+',
};

export const CITIES = ['Bengaluru', 'Pune', 'Hyderabad', 'Mumbai', 'Chennai', 'Kochi', 'Delhi NCR', 'Somewhere else'];

export const Q4_OPTIONS = [
  'Price', 'Range', 'Charging', 'Battery cost later', 'Resale', 'Service', 'Safety',
  "Don't trust the brands", "Doesn't feel like a real bike", 'No sound',
];
export const Q4_LAST = "Nothing, I'd buy one today";

export const BUDGET_OPTIONS = [
  'Under Rs 1.5 lakh',
  'Rs 1.5–2.5 lakh',
  'Rs 2.5–4 lakh',
  'Rs 4–8 lakh',
  'Over Rs 8 lakh',
];

export const BRAND_TRAP = 'Kovak';
export const BRAND_OPTIONS = [
  'Ultraviolette',
  'Raptee',
  'Matter',
  'Royal Enfield Flying Flea',
  'Ola Electric',
  'Revolt',
  'Oben',
  'Tork',
  'Zero',
  BRAND_TRAP,
];
export const BRAND_OTHER = 'Other';
export const BRAND_NONE = 'None of these';

export const Q7_OPTIONS = [
  { id: 'this', label: 'This bike: the feel of petrol, the punch of electric' },
  { id: 'petrol', label: 'A petrol bike: the sound, the smell, the clutch' },
  { id: 'electric', label: 'A regular electric bike: smooth, twist and go' },
];
export const Q7_LAST = { id: 'none', label: 'None of these' };
export const Q7B_OPTIONS = [
  { id: 'this', label: 'This bike' },
  { id: 'electric', label: 'A regular electric bike' },
  { id: 'neither', label: 'Neither' },
];

export const Q8_OPTIONS = [
  'Clutch and gears always on',
  'One switch for everything',
  'Separate switches for clutch and gears',
  'Twist and go, I just like knowing I can',
];

export const Q12_OPTIONS = [
  '8-year battery warranty',
  'Buyback at 50% after 3 years',
  'Service centre within 10 km',
  'Doorstep service',
  'A week-long test ride',
  'Refundable booking deposit',
  'Verdict from a reviewer I trust',
  'Backing from a big two-wheeler maker',
  'Independent battery-safety certificate',
  'Feedback from owners',
];

export const Q10_OPTIONS = [
  'Nothing',
  'Keep me posted',
  'Book me a test ride',
  'Reserve one, Rs 1,000 refundable',
  'Reserve one, Rs 5,000 refundable',
];
export const CONSENT_TEXT = 'Only for updates, test rides and reservations. Delete on request.';

// Placeholders until confirmed. Editable in admin.
export const DEFAULT_SETTINGS = {
  quota: 300,
  paused: false,
  q9Steps: [0, 7500, 15000, 30000, 50000],
  values: {
    under150: { P: 170000, A: 20, B: 10000, C: 10 },
    '150-200': { P: 240000, A: 24, B: 14000, C: 12 },
    '200-350': { P: 300000, A: 30, B: 20000, C: 15 },
    '350plus': { P: 400000, A: 40, B: 32000, C: 18 },
  },
};
