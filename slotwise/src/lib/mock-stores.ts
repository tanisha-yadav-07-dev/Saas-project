export type MockProduct = {
  id: string
  name: string
  description: string
  amount: number
}

export type MockStore = {
  slug: string
  name: string
  category: string
  city: string
  currency: 'USD' | 'GBP' | 'INR' | 'CAD'
  icon: string
  tint: string
  description: string
  products: readonly MockProduct[]
}

// Prices are in the currency's smallest unit (cents/paise).
// These are display/demo catalogue items; checkout prices are always read from this server-side list.
export const MOCK_STORES: readonly MockStore[] = [
  {
    slug: 'atelier-north', name: 'Atelier North', category: 'Design studio', city: 'Portland, OR', currency: 'USD', icon: '✳', tint: '#f2edff',
    description: 'Thoughtful branding, identity systems, and creative direction for independent businesses.',
    products: [
      { id: 'brand-audit', name: 'Brand Clarity Audit', description: 'A focused review of your brand identity with practical recommendations.', amount: 7900 },
      { id: 'logo-kit', name: 'Essential Logo Kit', description: 'A clean primary logo and supporting brand marks for your business.', amount: 14900 },
      { id: 'social-pack', name: 'Social Launch Pack', description: 'A coordinated set of editable social templates.', amount: 5900 },
    ],
  },
  {
    slug: 'bloom-and-bottle', name: 'Bloom & Bottle', category: 'Flowers & gifts', city: 'Austin, TX', currency: 'USD', icon: '✿', tint: '#fff0f3',
    description: 'Seasonal bouquets, small gifts, and flower-arranging workshops.',
    products: [
      { id: 'weekday-bouquet', name: 'Weekday Bouquet', description: 'A cheerful hand-tied seasonal flower bouquet.', amount: 4200 },
      { id: 'bud-vase-set', name: 'Bud Vase Trio', description: 'Three petite arrangements for a table or shelf.', amount: 2800 },
      { id: 'flower-workshop', name: 'Flower Workshop Pass', description: 'A place at our beginner-friendly arranging workshop.', amount: 5500 },
    ],
  },
  {
    slug: 'good-ground', name: 'Good Ground', category: 'Plant shop', city: 'Seattle, WA', currency: 'USD', icon: '❋', tint: '#edf7ee',
    description: 'Easy-care houseplants, pots, and friendly plant-care sessions.',
    products: [
      { id: 'pothos-plant', name: 'Golden Pothos', description: 'An easy-care trailing houseplant for a bright corner.', amount: 2400 },
      { id: 'ceramic-planter', name: 'Ceramic Planter', description: 'A minimal glazed planter for your favourite plant.', amount: 3200 },
      { id: 'plant-care-kit', name: 'Plant Care Kit', description: 'A simple starter kit for happy, healthy houseplants.', amount: 1800 },
    ],
  },
  {
    slug: 'morrow-coffee', name: 'Morrow Coffee', category: 'Coffee & bakery', city: 'Brooklyn, NY', currency: 'USD', icon: '☕', tint: '#f8f0e7',
    description: 'Small-batch coffee, fresh pastries, and neighbourhood tasting events.',
    products: [
      { id: 'house-beans', name: 'House Blend Beans', description: 'Freshly roasted whole-bean coffee, 12 oz.', amount: 1900 },
      { id: 'pour-over-set', name: 'Pour-over Starter Set', description: 'A considered kit for a slow morning coffee ritual.', amount: 3600 },
      { id: 'tasting-box', name: 'Coffee Tasting Box', description: 'Three small-batch coffees to explore at home.', amount: 2900 },
    ],
  },
  {
    slug: 'form-and-flow', name: 'Form & Flow', category: 'Wellness studio', city: 'London, UK', currency: 'GBP', icon: '◌', tint: '#edf2ff',
    description: 'One-to-one movement sessions, mindful classes, and recovery appointments.',
    products: [
      { id: 'movement-class', name: 'Movement Class Pass', description: 'One guided small-group movement class.', amount: 1800 },
      { id: 'stretch-session', name: 'Guided Stretch Session', description: 'A 30-minute mobility and recovery session.', amount: 3200 },
      { id: 'wellness-journal', name: 'Wellness Journal', description: 'A guided journal for mindful daily routines.', amount: 1400 },
    ],
  },
  {
    slug: 'little-loom', name: 'Little Loom', category: 'Handmade goods', city: 'Jaipur, IN', currency: 'INR', icon: '▧', tint: '#fff3e8',
    description: 'Handwoven textiles, considered home pieces, and artisan-made accessories.',
    products: [
      { id: 'woven-tote', name: 'Everyday Woven Tote', description: 'A lightweight handwoven carry-all for everyday use.', amount: 129900 },
      { id: 'table-runner', name: 'Handloom Table Runner', description: 'A textured runner woven in small batches.', amount: 189900 },
      { id: 'cotton-cushion', name: 'Cotton Cushion Cover', description: 'A soft, artisan-made accent for your home.', amount: 99900 },
    ],
  },
  {
    slug: 'the-good-edit', name: 'The Good Edit', category: 'Photography', city: 'Toronto, CA', currency: 'CAD', icon: '◈', tint: '#f1f1f4',
    description: 'Portrait sessions, product photography, and visual storytelling for makers.',
    products: [
      { id: 'portrait-mini', name: 'Portrait Mini Session', description: 'A short portrait session with a curated digital gallery.', amount: 9500 },
      { id: 'product-starter', name: 'Product Photo Starter', description: 'A set of clean product images for your online shop.', amount: 14500 },
      { id: 'creator-headshots', name: 'Creator Headshots', description: 'A relaxed headshot session for your profile and website.', amount: 12500 },
    ],
  },
]
