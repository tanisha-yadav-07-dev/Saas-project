// Demo directory data: 7 fictional profiles per category. Not connected to any booking account.
export const CATEGORIES = [
  { id: 'doctors', label: 'Doctors', prefix: 'doc' },
  { id: 'fitness', label: 'Fitness Coaches', prefix: 'fit' },
  { id: 'coaches', label: 'Coaches', prefix: 'coa' },
  { id: 'consultants', label: 'Consultants', prefix: 'con' },
] as const

export type CatId = (typeof CATEGORIES)[number]['id']
export type Profile = { id: string; cat: CatId; name: string; specialty: string; city: string; price: number; rating: number; emoji: string; bio: string; bg: string }
type Row = [name: string, specialty: string, city: string, price: number, rating: number, emoji: string, bio: string]

const BG = ['#efe9f8', '#f2eee7', '#e8efeb']
const build = (cat: CatId, rows: Row[]): Profile[] => {
  const prefix = CATEGORIES.find((c) => c.id === cat)!.prefix
  return rows.map(([name, specialty, city, price, rating, emoji, bio], i) => ({ id: `${prefix}-${i + 1}`, cat, name, specialty, city, price, rating, emoji, bio, bg: BG[i % 3] }))
}

export const PROFILES: Profile[] = [
  ...build('doctors', [
    ['Dr. Anaya Mehta', 'Family medicine', 'Mumbai, India', 900, 4.9, '👩‍⚕️', 'A fictional primary-care profile focused on preventive health, clear explanations and helping patients plan their next steps.'],
    ['Dr. Rohan Kapoor', 'Dermatology', 'Delhi, India', 1100, 4.8, '🧑‍⚕️', 'A sample dermatology profile for demonstrating discovery and appointment booking in the product.'],
    ['Dr. Isha Rao', 'Pediatrics', 'Bengaluru, India', 1000, 4.9, '👩‍⚕️', 'A fictional pediatrics profile with practical guidance for parents and growing children.'],
    ['Dr. Vikram Sen', 'Cardiology', 'Pune, India', 1500, 4.7, '🧑‍⚕️', 'Demo profile for a cardiology specialist. All details are fictional and for interface preview only.'],
    ['Dr. Mira Joshi', 'Nutrition & metabolism', 'Jaipur, India', 800, 4.8, '👩‍⚕️', 'A sample physician profile for health and lifestyle consultation discovery.'],
    ['Dr. Arman Khan', 'Orthopedics', 'Hyderabad, India', 1200, 4.6, '🧑‍⚕️', 'A fictional orthopedics profile for injury and recovery consultation discovery.'],
    ['Dr. Neha Gupta', 'Psychiatry', 'Chennai, India', 1300, 4.8, '👩‍⚕️', 'A sample psychiatry profile for demonstrating calm, structured first consultations.'],
  ]),
  ...build('fitness', [
    ['Kabir Malhotra', 'Strength & conditioning', 'Mumbai, India', 700, 4.9, '🏋️', 'A fictional strength coach profile focused on progressive training and clean technique.'],
    ['Tara Nair', 'Yoga & mobility', 'Kochi, India', 600, 4.8, '🧘‍♀️', 'A sample yoga profile for demonstrating gentle, mobility-first sessions.'],
    ['Devansh Rao', 'Running & endurance', 'Bengaluru, India', 650, 4.7, '🏃', 'A fictional running coach profile for 5K to half-marathon planning.'],
    ['Simran Kaur', 'HIIT & fat loss', 'Chandigarh, India', 550, 4.8, '🏃‍♀️', 'Demo profile for a high-intensity training coach. Details are fictional.'],
    ['Aarav Bhatt', 'Calisthenics', 'Ahmedabad, India', 500, 4.6, '🤸', 'A sample calisthenics profile built around bodyweight skills and progressions.'],
    ['Pooja Iyer', 'Pilates & posture', 'Chennai, India', 750, 4.9, '🧘', 'A fictional Pilates profile focused on core strength and everyday posture.'],
    ['Rahul Verma', 'Boxing fitness', 'Delhi, India', 600, 4.7, '🥊', 'A sample boxing-fitness profile for demonstrating group and one-to-one sessions.'],
  ]),
  ...build('coaches', [
    ['Ananya Desai', 'Career transition', 'Pune, India', 1200, 4.8, '🎯', 'A fictional career coach profile for people changing roles or industries.'],
    ['Sameer Khanna', 'Leadership coaching', 'Gurugram, India', 2000, 4.9, '🧭', 'A sample leadership profile for new managers and growing teams.'],
    ['Ritika Menon', 'Interview preparation', 'Bengaluru, India', 900, 4.7, '🎤', 'A fictional interview coach profile with mock rounds and structured feedback.'],
    ['Farhan Ali', 'Public speaking', 'Hyderabad, India', 1000, 4.8, '🗣️', 'A sample speaking coach profile for talks, pitches and presentations.'],
    ['Meera Pillai', 'Life & habit coaching', 'Thiruvananthapuram, India', 800, 4.6, '🌱', 'A fictional habit coach profile for building routines that last.'],
    ['Karan Shah', 'Study & exam strategy', 'Surat, India', 600, 4.7, '📚', 'A sample study coach profile for planning revision and managing exam stress.'],
    ['Naina Bose', 'Mindfulness coaching', 'Kolkata, India', 700, 4.9, '🪷', 'A fictional mindfulness profile for calm focus and everyday balance.'],
  ]),
  ...build('consultants', [
    ['Aditya Rao', 'Product strategy', 'Bengaluru, India', 3000, 4.8, '💼', 'A fictional product strategy profile for early-stage teams shaping a roadmap.'],
    ['Shreya Kulkarni', 'Marketing & growth', 'Mumbai, India', 2500, 4.7, '📈', 'A sample growth consultant profile for positioning and acquisition planning.'],
    ['Nikhil Jain', 'Financial planning', 'Indore, India', 2000, 4.9, '🧮', 'A fictional financial planning profile for personal and small-business goals.'],
    ['Zoya Sheikh', 'Legal & compliance', 'Delhi, India', 3500, 4.8, '⚖️', 'A sample compliance profile for demonstrating contract and policy reviews.'],
    ['Harsh Vardhan', 'Operations', 'Ahmedabad, India', 2200, 4.6, '⚙️', 'A fictional operations consultant profile for streamlining day-to-day workflows.'],
    ['Lavanya Reddy', 'HR & hiring', 'Hyderabad, India', 1800, 4.7, '🤝', 'A sample HR profile for hiring plans, onboarding and team culture.'],
    ['Imran Pathan', 'Startup finance', 'Pune, India', 2800, 4.8, '🏦', 'A fictional startup finance profile for budgets, runway and fundraising prep.'],
  ]),
]

export const getProfile = (id: string) => PROFILES.find((p) => p.id === id)
export const catLabel = (c: CatId) => CATEGORIES.find((x) => x.id === c)!.label
export const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`
