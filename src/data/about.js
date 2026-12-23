// Career timeline and current-stack data, shared by the world panels and About.jsx.
import { currentStack } from './currentStack';
import ciitLogo from '../assets/images/ciit-logo.png';
import pnriLogo from '../assets/images/pnri-logo.png';
import lakbayLogo from '../assets/images/lakbay-logo.png';
import etalaLogo from '../assets/images/e-tala logo.jpg';
import blogsharkLogo from '../assets/images/blogshark-logo.png';
import innsightLogo from '../assets/images/innsight.png';
import megacatLogo from '../assets/images/megacat-logo.jpg';
import foxblossomLogo from '../assets/images/foxblossom-logo.jpg';
import pitakaLogo from '../assets/images/pitaka-logo.png';
// Import Current Stack icons
import { ReactComponent as JavascriptIcon } from '../assets/icons/javascript.svg';
import { ReactComponent as PhpIcon } from '../assets/icons/php.svg';
import { ReactComponent as ShopifyIcon } from '../assets/icons/shopify.svg';
import { ReactComponent as PageFlyIcon } from '../assets/icons/pagefly.svg';
import { ReactComponent as WordPressIcon } from '../assets/icons/wordpress.svg';
import { ReactComponent as ElementorIcon } from '../assets/icons/elementor.svg';
import { ReactComponent as LiquidIcon } from '../assets/icons/liquid.svg';
// Small WebP logos shown in the world's About panel; the originals stay for other pages.
import foxblossomThumb from '../assets/images/thumbs/logo-foxblossom.webp';
import megacatThumb from '../assets/images/thumbs/logo-megacat.webp';
import pitakaThumb from '../assets/images/thumbs/logo-pitaka.webp';
import lakbayThumb from '../assets/images/thumbs/logo-lakbay.webp';
import etalaThumb from '../assets/images/thumbs/logo-e-tala.webp';
import blogsharkThumb from '../assets/images/thumbs/logo-blogshark.webp';
import innsightThumb from '../assets/images/thumbs/logo-innsight.webp';
import pnriThumb from '../assets/images/thumbs/logo-pnri.webp';
import ciitThumb from '../assets/images/thumbs/logo-ciit.webp';

export const WORK_ENTRIES = [
  {
    id: 'foxblossom',
    badge: 'FB',
    logo: foxblossomLogo,
    thumb: foxblossomThumb,
    org: 'Foxblossom',
    role: 'Web Developer',
    date: 'Present',
    bullets: [
      'Build and maintain responsive web experiences, UI improvements, and reliable storefront workflows alongside my role at Mega Cat Studios.',
      'Collaborate across design and engineering to ship clean, maintainable frontend and CMS updates.'
    ],
    tags: ['Web Development', 'Frontend', 'E-Commerce']
  },
  {
    id: 'megacat',
    badge: 'MCS',
    logo: megacatLogo,
    thumb: megacatThumb,
    org: 'Mega Cat Studios',
    role: 'Web Developer (Full-time)',
    date: 'Apr 2026 - Present',
    bullets: [
      'Transitioned to a full-time role on September 21, 2026.',
      'Manage and maintain Shopify storefronts with a focus on technical performance and user experience.',
      'Execute technical SEO work, including alt text audits and collection page title optimization.'
    ],
    tags: ['Web Development', 'Shopify', 'Technical SEO']
  },
  {
    id: 'pitaka',
    badge: 'PT',
    logo: pitakaLogo,
    thumb: pitakaThumb,
    org: 'Pitaka',
    role: 'Lead Developer',
    date: 'Mar 2026 - Present',
    bullets: [
      'Designed and launched a personal finance and budget tracker tailored for the Philippine market.',
      'Ported the web application to mobile platforms while keeping feature parity for on-the-go expense tracking.'
    ],
    tags: ['Project', 'Finance', 'Web', 'Mobile']
  },
  {
    id: 'lakbay',
    badge: 'LK',
    logo: lakbayLogo,
    thumb: lakbayThumb,
    org: 'Lakbay: Scenic Route Navigation',
    role: 'Technical Lead',
    date: 'Oct 2025 - Feb 2026',
    bullets: [
      'Developed a route generation system based on traveler preferences and historical data.',
      'Architected backend logic for real-time route adjustments and complex user profile management.'
    ],
    tags: ['Project', 'Mobile', 'Backend', 'Thesis']
  },
  {
    id: 'e-tala',
    badge: 'ET',
    logo: etalaLogo,
    thumb: etalaThumb,
    org: 'E-TALA: Inventory Management System',
    role: 'Technical Lead',
    date: 'Oct 2025 - Nov 2025',
    bullets: [
      'Led development of a mobile inventory platform for small businesses.',
      'Implemented secure auth, realtime stock updates, and automated alerts.'
    ],
    tags: ['Project', 'Kotlin', 'Firebase']
  },
  {
    id: 'blogshark',
    badge: 'BS',
    logo: blogsharkLogo,
    thumb: blogsharkThumb,
    org: 'BlogShark: Blogging Website',
    role: 'Technical Lead',
    date: 'May 2025 - Aug 2025',
    bullets: [
      'Designed a schema for multimedia content, categories, and tags to organize unstructured data.',
      'Architected role-based layouts and permissions for secure, organized data distribution.'
    ],
    tags: ['Project', 'Laravel', 'SQLite', 'Featured']
  },
  {
    id: 'innsight',
    badge: 'IN',
    logo: innsightLogo,
    thumb: innsightThumb,
    org: 'InnSight: AI Virtual Assistant',
    role: 'Technical Lead',
    date: 'Sep 2024 - Nov 2024',
    bullets: [
      'Engineered a dual-input system for real-time voice-to-text transcription and text-based querying.',
      'Implemented machine learning models to analyze sentiment and intent in customer inquiry datasets.'
    ],
    tags: ['Project', 'Inabel Awards 2026: IoT Innovation', 'AI']
  },
  {
    id: 'pnri',
    badge: 'PN',
    logo: pnriLogo,
    thumb: pnriThumb,
    org: 'Philippine Nuclear Research Institute (PNRI)',
    role: 'Work Immersion Intern',
    date: 'Feb 2020',
    bullets: [
      'Encoded 1,000+ newspaper records into the institutional database in a 40-hour window.'
    ],
    tags: ['Internship']
  }
];

export const EDUCATION_ENTRIES = [
  {
    id: 'ciit',
    badge: 'CI',
    logo: ciitLogo,
    thumb: ciitThumb,
    org: 'CIIT College of Arts and Technology',
    role: 'Bachelor of Science in Computer Science',
    date: 'Expected Oct 2027',
    bullets: [
      'Specialization in Web and Mobile Development.',
      'Focus areas: full-stack web architecture, responsive interfaces, and practical product delivery.'
    ],
    tags: ['Computer Science', 'Web', 'Full-Stack']
  }
];

const stackIcons = { Shopify: <ShopifyIcon />, PageFly: <PageFlyIcon />, WordPress: <WordPressIcon />, Elementor: <ElementorIcon />, PHP: <PhpIcon />, JavaScript: <JavascriptIcon />, Liquid: <LiquidIcon /> };
export const CURRENT_STACK = currentStack.map(name => ({ name, icon: stackIcons[name] }));
