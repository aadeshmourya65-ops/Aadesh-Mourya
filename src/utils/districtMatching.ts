import { Distributor, Shop, UserDirectoryRecord, WholesaleOrderItem } from '../types/opm';
import {
  CategorySubcategoryDefinition,
  detectMatchingSubcategoriesInText,
  findCategoryDefinition,
  resolveAllMatchingCategoryIdsFromText,
  resolveCategoryIdFromShopType,
  SHOP_CATEGORIES,
} from './shopCategories';
import { computeWholesaleOrderGstSummary } from './gstCalculator';
import { inferDistrictAndStateFromPincode } from './pincodeDistrictHint';

export { inferDistrictAndStateFromPincode };

const STATE_ALIASES: Record<string, string> = {
  up: 'uttar pradesh',
  'u p': 'uttar pradesh',
  'u p india': 'uttar pradesh',
  'up india': 'uttar pradesh',
  'uttar pradesh': 'uttar pradesh',
  'uttar pradesh up': 'uttar pradesh',
  'uttar pardesh': 'uttar pradesh',
  'utter pradesh': 'uttar pradesh',
  'utter pardesh': 'uttar pradesh',
  uttarpradesh: 'uttar pradesh',
  'उत्तर प्रदेश': 'uttar pradesh',
  'उत्तरप्रदेश': 'uttar pradesh',
  'यूपी': 'uttar pradesh',
  'यू पी': 'uttar pradesh',
  uk: 'uttarakhand',
  uttaranchal: 'uttarakhand',
  uttarakhand: 'uttarakhand',
  uttrakhand: 'uttarakhand',
  'उत्तराखंड': 'uttarakhand',
  'उत्तराखण्ड': 'uttarakhand',
  'उत्तरांचल': 'uttarakhand',
  mp: 'madhya pradesh',
  'm p': 'madhya pradesh',
  'madhya pradesh': 'madhya pradesh',
  'madhya pardesh': 'madhya pradesh',
  'मध्य प्रदेश': 'madhya pradesh',
  'मध्यप्रदेश': 'madhya pradesh',
  mh: 'maharashtra',
  maharashtra: 'maharashtra',
  maharastra: 'maharashtra',
  'महाराष्ट्र': 'maharashtra',
  rj: 'rajasthan',
  rajasthan: 'rajasthan',
  rajsthan: 'rajasthan',
  rajashthan: 'rajasthan',
  'राजस्थान': 'rajasthan',
  br: 'bihar',
  bihar: 'bihar',
  'बिहार': 'bihar',
  gj: 'gujarat',
  gujarat: 'gujarat',
  'गुजरात': 'gujarat',
  pb: 'punjab',
  punjab: 'punjab',
  'पंजाब': 'punjab',
  hr: 'haryana',
  haryana: 'haryana',
  'हरियाणा': 'haryana',
  dl: 'delhi',
  'new delhi': 'delhi',
  nct: 'delhi',
  'nct of delhi': 'delhi',
  delhi: 'delhi',
  'दिल्ली': 'delhi',
  'नई दिल्ली': 'delhi',
  wb: 'west bengal',
  'west bengal': 'west bengal',
  westbengal: 'west bengal',
  'पश्चिम बंगाल': 'west bengal',
  jh: 'jharkhand',
  jharkhand: 'jharkhand',
  'झारखंड': 'jharkhand',
  'झारखण्ड': 'jharkhand',
  cg: 'chhattisgarh',
  chhattisgarh: 'chhattisgarh',
  chattisgarh: 'chhattisgarh',
  chhatisgarh: 'chhattisgarh',
  'छत्तीसगढ़': 'chhattisgarh',
  or: 'odisha',
  odisha: 'odisha',
  orissa: 'odisha',
  orisa: 'odisha',
  'ओडिशा': 'odisha',
  'उड़ीसा': 'odisha',
  ap: 'andhra pradesh',
  'andhra pradesh': 'andhra pradesh',
  'आंध्र प्रदेश': 'andhra pradesh',
  ts: 'telangana',
  tg: 'telangana',
  telangana: 'telangana',
  'तेलंगाना': 'telangana',
  ka: 'karnataka',
  karnataka: 'karnataka',
  'कर्नाटक': 'karnataka',
  kl: 'kerala',
  kerala: 'kerala',
  'केरल': 'kerala',
  tn: 'tamil nadu',
  'tamil nadu': 'tamil nadu',
  'तमिलनाडु': 'tamil nadu',
  hp: 'himachal pradesh',
  'himachal pradesh': 'himachal pradesh',
  'हिमाचल प्रदेश': 'himachal pradesh',
  jk: 'jammu and kashmir',
  'jammu & kashmir': 'jammu and kashmir',
  'jammu and kashmir': 'jammu and kashmir',
  'जम्मू और कश्मीर': 'jammu and kashmir',
  as: 'assam',
  assam: 'assam',
  'असम': 'assam',
  ga: 'goa',
  goa: 'goa',
  'गोवा': 'goa',
  ch: 'chandigarh',
  chandigarh: 'chandigarh',
  'चंडीगढ़': 'chandigarh',
  ar: 'arunachal pradesh',
  'arunachal pradesh': 'arunachal pradesh',
  'अरुणाचल प्रदेश': 'arunachal pradesh',
  mn: 'manipur',
  manipur: 'manipur',
  'मणिपुर': 'manipur',
  ml: 'meghalaya',
  meghalaya: 'meghalaya',
  'मेघालय': 'meghalaya',
  mz: 'mizoram',
  mizoram: 'mizoram',
  'मिजोरम': 'mizoram',
  nl: 'nagaland',
  nagaland: 'nagaland',
  'नागालैंड': 'nagaland',
  sk: 'sikkim',
  sikkim: 'sikkim',
  'सिक्किम': 'sikkim',
  tr: 'tripura',
  tripura: 'tripura',
  'त्रिपुरा': 'tripura',
  py: 'puducherry',
  puducherry: 'puducherry',
  'पुदुचेरी': 'puducherry',
  la: 'ladakh',
  ladakh: 'ladakh',
  'लद्दाख': 'ladakh',
  lakshadweep: 'lakshadweep',
  'लक्षद्वीप': 'lakshadweep',
  'andaman and nicobar islands': 'andaman and nicobar islands',
  'अंडमान और निकोबार द्वीप समूह': 'andaman and nicobar islands',
  'dadra and nagar haveli and daman and diu': 'dadra and nagar haveli and daman and diu',
  'दादरा और नगर हवेली और दमन और दीव': 'dadra and nagar haveli and daman and diu',
};

const DISTRICT_ALIASES: Record<string, string> = {
  // Bareilly city, tehsils, blocks, Hindi & spelling variations -> bareilly
  bareilly: 'bareilly',
  'bareilly sadar': 'bareilly',
  'bareilly city': 'bareilly',
  bareli: 'bareilly',
  barelly: 'bareilly',
  bareily: 'bareilly',
  bareilley: 'bareilly',
  barely: 'bareilly',
  'बरेली': 'bareilly',
  'बरेली सदर': 'bareilly',
  'बरेली शहर': 'bareilly',
  'बरैली': 'bareilly',
  fatehganj: 'bareilly',
  'fatehganj west': 'bareilly',
  'fatehganj east': 'bareilly',
  'fatehgunj west': 'bareilly',
  'फतेहगंज': 'bareilly',
  'फतेहगंज वेस्ट': 'bareilly',
  'फतेहगंज ईस्ट': 'bareilly',
  aonla: 'bareilly',
  'आंवला': 'bareilly',
  'आँवला': 'bareilly',
  baheri: 'bareilly',
  'बहेड़ी': 'bareilly',
  'बहेरी': 'bareilly',
  faridpur: 'bareilly',
  'फरीदपुर': 'bareilly',
  nawabganj: 'bareilly',
  'नवाबगंज': 'bareilly',
  meerganj: 'bareilly',
  'मीरगंज': 'bareilly',
  bhitaura: 'bareilly',
  'भितौरा': 'bareilly',
  bhojipura: 'bareilly',
  'भोजीपुरा': 'bareilly',
  izzatnagar: 'bareilly',
  izatnagar: 'bareilly',
  izyatnagar: 'bareilly',
  'इज्जतनगर': 'bareilly',
  'cb ganj': 'bareilly',
  'clutterbuck ganj': 'bareilly',
  'subhash nagar bareilly': 'bareilly',
  shishgarh: 'bareilly',
  'शीशगढ़': 'bareilly',
  bisharatganj: 'bareilly',
  sirauli: 'bareilly',
  rithora: 'bareilly',
  richha: 'bareilly',
  deoranian: 'bareilly',
  hafizganj: 'bareilly',
  shahi: 'bareilly',
  'civil lines bareilly': 'bareilly',
  'rajendra nagar bareilly': 'bareilly',
  'dd puram': 'bareilly',
  'sanjay nagar bareilly': 'bareilly',
  'ekta nagar': 'bareilly',
  'model town bareilly': 'bareilly',
  'bareilly cantt': 'bareilly',
  'karamchari nagar': 'bareilly',
  mirganj: 'bareilly',
  'fatehganj paschimi': 'bareilly',
  'fatehganj purvi': 'bareilly',
  shergarh: 'bareilly',
  kyara: 'bareilly',
  'ramnagar bareilly': 'bareilly',
  'pilibhit bypass': 'bareilly',
  'pilibhit bypass road': 'bareilly',
  'pilibhit road bareilly': 'bareilly',
  'सिविल लाइंस बरेली': 'bareilly',
  'राजेंद्र नगर बरेली': 'bareilly',
  'डीडी पुरम': 'bareilly',
  'बरेली कैंट': 'bareilly',
  'फतेहगंज पश्चिमी': 'bareilly',
  'फतेहगंज पूर्वी': 'bareilly',
  'शेरगढ़': 'bareilly',

  // Pilibhit city, tehsils, blocks, Hindi & spelling variations -> pilibhit
  pilibhit: 'pilibhit',
  pilibheet: 'pilibhit',
  pileebhit: 'pilibhit',
  pileebheet: 'pilibhit',
  'पीलीभीत': 'pilibhit',
  'पिलीभीत': 'pilibhit',
  'पीलीभीत सदर': 'pilibhit',
  bisalpur: 'pilibhit',
  'बीसलपुर': 'pilibhit',
  puranpur: 'pilibhit',
  'पूरनपुर': 'pilibhit',
  amaria: 'pilibhit',
  amariya: 'pilibhit',
  'अमरिया': 'pilibhit',
  barkhera: 'pilibhit',
  'बरखेड़ा': 'pilibhit',
  kalinagar: 'pilibhit',
  'कलीनगर': 'pilibhit',

  // Budaun -> budaun
  budaun: 'budaun',
  badaun: 'budaun',
  badayun: 'budaun',
  badaon: 'budaun',
  'बदायूँ': 'budaun',
  'बदायूं': 'budaun',
  'बदायू': 'budaun',
  'बदाऊं': 'budaun',
  sahaswan: 'budaun',
  'सहसवान': 'budaun',
  dataganj: 'budaun',
  'दातागंज': 'budaun',
  bisauli: 'budaun',
  'बिसौली': 'budaun',
  ujhani: 'budaun',
  'उझानी': 'budaun',
  bilsi: 'budaun',
  'बिल्सी': 'budaun',

  // Shahjahanpur -> shahjahanpur
  shahjahanpur: 'shahjahanpur',
  'shahjahan pur': 'shahjahanpur',
  'शाहजहाँपुर': 'shahjahanpur',
  'शाहजहांपुर': 'shahjahanpur',
  'शाहजहानपुर': 'shahjahanpur',
  tilhar: 'shahjahanpur',
  'तिलहर': 'shahjahanpur',
  jalalabad: 'shahjahanpur',
  'जलालाबाद': 'shahjahanpur',
  powayan: 'shahjahanpur',
  puwayan: 'shahjahanpur',
  'पुवायाँ': 'shahjahanpur',
  'पुवायां': 'shahjahanpur',

  // Rampur -> rampur
  rampur: 'rampur',
  'रामपुर': 'rampur',
  bilaspur: 'rampur',
  'बिलासपुर': 'rampur',
  milak: 'rampur',
  'मिलक': 'rampur',
  suar: 'rampur',
  'स्वार': 'rampur',
  shahabad: 'rampur',
  'शाहबाद': 'rampur',

  // Moradabad -> moradabad
  moradabad: 'moradabad',
  muradabad: 'moradabad',
  'मुरादाबाद': 'moradabad',
  thakurdwara: 'moradabad',
  'ठाकुरद्वारा': 'moradabad',
  bilari: 'moradabad',
  'बिलारी': 'moradabad',
  kanth: 'moradabad',
  'कांठ': 'moradabad',

  // Udham Singh Nagar -> udham singh nagar
  'udham singh nagar': 'udham singh nagar',
  'u s nagar': 'udham singh nagar',
  'us nagar': 'udham singh nagar',
  'उधम सिंह नगर': 'udham singh nagar',
  'ऊधम सिंह नगर': 'udham singh nagar',
  rudrapur: 'udham singh nagar',
  'रुद्रपुर': 'udham singh nagar',
  khatima: 'udham singh nagar',
  'खटीमा': 'udham singh nagar',
  sitarganj: 'udham singh nagar',
  'सितारगंज': 'udham singh nagar',
  kashipur: 'udham singh nagar',
  'काशीपुर': 'udham singh nagar',
  kichha: 'udham singh nagar',
  'किच्छा': 'udham singh nagar',
  bazpur: 'udham singh nagar',
  'बाजपुर': 'udham singh nagar',

  // Nainital -> nainital
  nainital: 'nainital',
  'नैनीताल': 'nainital',
  haldwani: 'nainital',
  'हल्द्वानी': 'nainital',

  // Neighboring & Major Indian Districts (English + Hindi)
  'lakhimpur kheri': 'lakhimpur kheri',
  lakhimpur: 'lakhimpur kheri',
  kheri: 'lakhimpur kheri',
  'लखीमपुर खीरी': 'lakhimpur kheri',
  'लखीमपुर': 'lakhimpur kheri',
  sambhal: 'sambhal',
  'संभल': 'sambhal',
  'सम्भल': 'sambhal',
  amroha: 'amroha',
  'अमरोहा': 'amroha',
  kasganj: 'kasganj',
  'कासगंज': 'kasganj',
  hardoi: 'hardoi',
  'हरदोई': 'hardoi',
  lucknow: 'lucknow',
  'लखनऊ': 'lucknow',
  kanpur: 'kanpur',
  'कानपुर': 'kanpur',
  'kanpur nagar': 'kanpur nagar',
  'कानपुर नगर': 'kanpur nagar',
  agra: 'agra',
  'आगरा': 'agra',
  meerut: 'meerut',
  'मेरठ': 'meerut',
  ghaziabad: 'ghaziabad',
  'गाजियाबाद': 'ghaziabad',
  'ग़ाज़ियाबाद': 'ghaziabad',
  noida: 'gautam buddha nagar',
  'gautam buddha nagar': 'gautam buddha nagar',
  'गौतम बुद्ध नगर': 'gautam buddha nagar',
  'नोएडा': 'gautam buddha nagar',
  varanasi: 'varanasi',
  'वाराणसी': 'varanasi',
  banaras: 'varanasi',
  'बनारस': 'varanasi',
  prayagraj: 'prayagraj',
  allahabad: 'prayagraj',
  'प्रयागराज': 'prayagraj',
  gorakhpur: 'gorakhpur',
  'गोरखपुर': 'gorakhpur',
  aligarh: 'aligarh',
  'अलीगढ़': 'aligarh',
  mathura: 'mathura',
  'मथुरा': 'mathura',
  jhansi: 'jhansi',
  'झाँसी': 'jhansi',
  'झांसी': 'jhansi',
  ayodhya: 'ayodhya',
  faizabad: 'ayodhya',
  'अयोध्या': 'ayodhya',
  sitapur: 'sitapur',
  'सीतापुर': 'sitapur',
  bijnor: 'bijnor',
  'बिजनौर': 'bijnor',
  saharanpur: 'saharanpur',
  'सहारनपुर': 'saharanpur',
  muzaffarnagar: 'muzaffarnagar',
  'मुजफ्फरनगर': 'muzaffarnagar',
  dehradun: 'dehradun',
  'देहरादून': 'dehradun',
  haridwar: 'haridwar',
  'हरिद्वार': 'haridwar',
  delhi: 'delhi',
  'new delhi': 'delhi',
  'दिल्ली': 'delhi',
  'नई दिल्ली': 'delhi',
  jaipur: 'jaipur',
  'जयपुर': 'jaipur',
  patna: 'patna',
  'पटना': 'patna',
  bhopal: 'bhopal',
  'भोपाल': 'bhopal',
  indore: 'indore',
  'इंदौर': 'indore',
  mumbai: 'mumbai',
  'मुंबई': 'mumbai',
  pune: 'pune',
  'पुणे': 'pune',
  ahmedabad: 'ahmedabad',
  'अहमदाबाद': 'ahmedabad',
  surat: 'surat',
  'सूरत': 'surat',
  chandigarh: 'chandigarh',
  'चंडीगढ़': 'chandigarh',
  ludhiana: 'ludhiana',
  'लुधियाना': 'ludhiana',
  gurugram: 'gurugram',
  gurgaon: 'gurugram',
  'गुरुग्राम': 'gurugram',
  faridabad: 'faridabad',
  'फरीदाबाद': 'faridabad',
};

const KNOWN_DISTRICT_STATE_MAP: Record<string, string> = {
  bareilly: 'Uttar Pradesh',
  pilibhit: 'Uttar Pradesh',
  budaun: 'Uttar Pradesh',
  shahjahanpur: 'Uttar Pradesh',
  rampur: 'Uttar Pradesh',
  moradabad: 'Uttar Pradesh',
  'lakhimpur kheri': 'Uttar Pradesh',
  sambhal: 'Uttar Pradesh',
  amroha: 'Uttar Pradesh',
  kasganj: 'Uttar Pradesh',
  hardoi: 'Uttar Pradesh',
  lucknow: 'Uttar Pradesh',
  kanpur: 'Uttar Pradesh',
  'kanpur nagar': 'Uttar Pradesh',
  agra: 'Uttar Pradesh',
  meerut: 'Uttar Pradesh',
  ghaziabad: 'Uttar Pradesh',
  'gautam buddha nagar': 'Uttar Pradesh',
  varanasi: 'Uttar Pradesh',
  prayagraj: 'Uttar Pradesh',
  gorakhpur: 'Uttar Pradesh',
  aligarh: 'Uttar Pradesh',
  mathura: 'Uttar Pradesh',
  jhansi: 'Uttar Pradesh',
  ayodhya: 'Uttar Pradesh',
  sitapur: 'Uttar Pradesh',
  bijnor: 'Uttar Pradesh',
  saharanpur: 'Uttar Pradesh',
  muzaffarnagar: 'Uttar Pradesh',
  'udham singh nagar': 'Uttarakhand',
  nainital: 'Uttarakhand',
  dehradun: 'Uttarakhand',
  haridwar: 'Uttarakhand',
  delhi: 'Delhi',
  jaipur: 'Rajasthan',
  patna: 'Bihar',
  bhopal: 'Madhya Pradesh',
  indore: 'Madhya Pradesh',
  mumbai: 'Maharashtra',
  pune: 'Maharashtra',
  ahmedabad: 'Gujarat',
  surat: 'Gujarat',
  chandigarh: 'Chandigarh',
  ludhiana: 'Punjab',
  gurugram: 'Haryana',
  faridabad: 'Haryana',
};

const AMBIGUOUS_DISTRICT_NAMES = new Set([
  'bilaspur',
  'hamirpur',
  'pratapgarh',
  'aurangabad',
  'balrampur',
  'bijapur',
]);

const NEARBY_DISTRICTS_MAP: Record<string, string[]> = {
  bareilly: ['pilibhit', 'budaun', 'shahjahanpur', 'rampur', 'udham singh nagar', 'moradabad'],
  pilibhit: ['bareilly', 'shahjahanpur', 'udham singh nagar', 'lakhimpur kheri'],
  budaun: ['bareilly', 'shahjahanpur', 'rampur', 'moradabad', 'sambhal', 'kasganj'],
  shahjahanpur: ['bareilly', 'pilibhit', 'budaun', 'hardoi', 'lakhimpur kheri'],
  rampur: ['bareilly', 'moradabad', 'budaun', 'udham singh nagar'],
  moradabad: ['rampur', 'bareilly', 'budaun', 'amroha', 'sambhal', 'udham singh nagar'],
  'udham singh nagar': ['bareilly', 'pilibhit', 'rampur', 'nainital', 'moradabad'],
  nainital: ['udham singh nagar', 'bareilly', 'rampur', 'almora'],
};

const DEVANAGARI_VOWELS: Record<string, string> = {
  अ: 'a', आ: 'a', इ: 'i', ई: 'i', उ: 'u', ऊ: 'u', ऋ: 'ri',
  ए: 'e', ऐ: 'ai', ओ: 'o', औ: 'au',
};

const DEVANAGARI_MATRAS: Record<string, string> = {
  'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'ृ': 'ri',
  'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au',
};

const DEVANAGARI_CONSONANTS: Record<string, string> = {
  क: 'k', ख: 'kh', ग: 'g', घ: 'gh', ङ: 'ng',
  च: 'ch', छ: 'chh', ज: 'j', झ: 'jh', ञ: 'ny',
  ट: 't', ठ: 'th', ड: 'd', ढ: 'dh', ण: 'n',
  त: 't', थ: 'th', द: 'd', ध: 'dh', न: 'n',
  प: 'p', फ: 'ph', ब: 'b', भ: 'bh', म: 'm',
  य: 'y', र: 'r', ल: 'l', व: 'v',
  श: 'sh', ष: 'sh', स: 's', ह: 'h',
  क़: 'q', ख़: 'kh', ग़: 'gh', ज़: 'z', ड़: 'r', ढ़: 'rh', फ़: 'f',
};

function transliterateDevanagariToLatin(input: string): string {
  if (!/[\u0900-\u097F]/.test(input)) return input;
  const words = input.split(/\s+/);
  const outWords: string[] = [];

  for (const word of words) {
    let out = '';
    const chars = Array.from(word);
    for (let i = 0; i < chars.length; i += 1) {
      const ch = chars[i];
      const next = chars[i + 1];

      if (DEVANAGARI_VOWELS[ch]) {
        out += DEVANAGARI_VOWELS[ch];
        continue;
      }

      const cons = DEVANAGARI_CONSONANTS[ch];
      if (cons) {
        out += cons;
        if (next === '्') {
          i += 1;
        } else if (next && DEVANAGARI_MATRAS[next]) {
          out += DEVANAGARI_MATRAS[next];
          i += 1;
        } else if (next === 'ं' || next === 'ँ') {
          out += 'an';
          i += 1;
        } else if (i < chars.length - 1) {
          out += 'a';
        }
        continue;
      }

      if (ch === 'ं' || ch === 'ँ') {
        out += 'n';
        continue;
      }
      if (ch === 'ः') {
        out += 'h';
        continue;
      }
      if (ch === '़' || ch === '्') continue;
      if (DEVANAGARI_MATRAS[ch]) {
        out += DEVANAGARI_MATRAS[ch];
        continue;
      }
      out += ch;
    }
    if (out) outWords.push(out);
  }

  return outWords.join(' ').trim();
}

function cleanLocationToken(value?: string): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[\u2013\u2014().,/_-]+/g, ' ')
    .replace(/\b(district|distt|dist|division|subdistrict|sub-district|taluka|tehsil|state|india)\b/gi, ' ')
    .replace(/(?:^|\s)(जिला|ज़िला|जनपद|तहसील|राज्य|भारत|मण्डल|मंडल)(?=\s|$)/g, ' ')
    .replace(/\b[1-9]\d{5}\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const KNOWN_CANONICAL_STATES = new Set<string>(Object.values(STATE_ALIASES));

export function normalizeStateName(value?: string): string {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  const cleaned = cleanLocationToken(raw);
  if (!cleaned) return '';
  if (STATE_ALIASES[cleaned]) return STATE_ALIASES[cleaned];

  const withoutParens = cleanLocationToken(raw.replace(/\([^)]*\)/g, ' '));
  if (withoutParens && STATE_ALIASES[withoutParens]) {
    return STATE_ALIASES[withoutParens];
  }

  if (/[\u0900-\u097F]/.test(cleaned)) {
    const translit = transliterateDevanagariToLatin(cleaned);
    if (STATE_ALIASES[translit]) return STATE_ALIASES[translit];
    return translit || cleaned;
  }
  return withoutParens || cleaned;
}

const SORTED_DISTRICT_ALIAS_ENTRIES = Object.entries(DISTRICT_ALIASES).sort(
  (a, b) => b[0].length - a[0].length
);

function escapeRegexLiteral(val: string): string {
  return val.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchDistrictTokenOrAlias(cleanedToken: string): string | null {
  if (!cleanedToken) return null;
  if (DISTRICT_ALIASES[cleanedToken]) return DISTRICT_ALIASES[cleanedToken];

  if (/[\u0900-\u097F]/.test(cleanedToken)) {
    const translit = transliterateDevanagariToLatin(cleanedToken);
    if (translit && DISTRICT_ALIASES[translit]) {
      return DISTRICT_ALIASES[translit];
    }
  }
  return null;
}

export function normalizeDistrictName(value?: string): string {
  const raw = String(value ?? '').trim();
  if (!raw) return '';

  const cleaned = cleanLocationToken(raw);
  if (!cleaned) return '';

  const directMatch = matchDistrictTokenOrAlias(cleaned);
  if (directMatch) return directMatch;

  // Check comma-separated address segments right-to-left (skipping pure state names)
  // so "Bareilly Road, Pilibhit" -> pilibhit and "Pilibhit Bypass, Bareilly" -> bareilly.
  const commaParts = raw
    .split(',')
    .map((p) => cleanLocationToken(p))
    .filter((p) => Boolean(p) && !STATE_ALIASES[p]);

  for (let i = commaParts.length - 1; i >= 0; i -= 1) {
    const segMatch = matchDistrictTokenOrAlias(commaParts[i]);
    if (segMatch) return segMatch;
  }

  // Whole-token boundary match (prefer rightmost match if multiple district tokens appear, e.g. "Bareilly Road Pilibhit")
  let bestCanonical = '';
  let bestPos = -1;
  let bestLen = -1;

  const searchForms = [cleaned];
  if (/[\u0900-\u097F]/.test(cleaned)) {
    const translit = transliterateDevanagariToLatin(cleaned);
    if (translit) searchForms.push(translit);
  }

  for (const form of searchForms) {
    for (const [alias, canonical] of SORTED_DISTRICT_ALIAS_ENTRIES) {
      if (alias.length < 4) continue;
      const re = new RegExp(`(?:^|\\s)(${escapeRegexLiteral(alias)})(?=\\s|$)`, 'g');
      let m: RegExpExecArray | null;
      while ((m = re.exec(form)) !== null) {
        const matchEnd = m.index + m[0].length;
        if (matchEnd > bestPos || (matchEnd === bestPos && alias.length > bestLen)) {
          bestPos = matchEnd;
          bestLen = alias.length;
          bestCanonical = canonical;
        }
      }
    }
  }

  if (bestCanonical) return bestCanonical;

  if (/[\u0900-\u097F]/.test(cleaned)) {
    return transliterateDevanagariToLatin(cleaned) || cleaned;
  }

  return cleaned;
}

export function inferStateForDistrict(districtName?: string): string {
  const norm = normalizeDistrictName(districtName);
  if (!norm) return '';
  return KNOWN_DISTRICT_STATE_MAP[norm] || '';
}

export function getNearbyDistrictKeys(districtOrPin?: string): string[] {
  const pin = String(districtOrPin || '').replace(/\D/g, '');
  let canonical = normalizeDistrictName(districtOrPin);
  if (!canonical && pin.length >= 3) {
    const inferred = inferDistrictAndStateFromPincode(pin);
    if (inferred) canonical = normalizeDistrictName(inferred.district);
  }
  if (!canonical) return [];
  return NEARBY_DISTRICTS_MAP[canonical] ?? [];
}

const LOCALITY_OR_ROAD_TOKEN_RE =
  /\b(road|rd|marg|bypass|chowk|crossing|chauraha|colony|sector|gali|lane|mohalla|bazar|bazaar|market|ward|nagar|puram|enclave|vihar|lines)\b/i;

function isRecognizedDistrictCanonical(rawDistrict: string, normDistrict: string): boolean {
  if (!normDistrict) return false;
  if (KNOWN_DISTRICT_STATE_MAP[normDistrict]) return true;
  const cleanedRaw = cleanLocationToken(rawDistrict);
  return Boolean(cleanedRaw && DISTRICT_ALIASES[cleanedRaw]);
}

function resolveStateFromCandidates(
  rawStateText: string,
  districtNorm: string,
  pinInferred: { district: string; state: string } | null
): { stateDisplay: string; stateNormalized: string } {
  const trimmed = rawStateText.trim();
  const normRaw = normalizeStateName(trimmed);
  const inferredDistState = inferStateForDistrict(districtNorm);

  if (normRaw && KNOWN_CANONICAL_STATES.has(normRaw)) {
    return {
      stateDisplay: trimmed,
      stateNormalized: normRaw,
    };
  }
  if (inferredDistState) {
    return {
      stateDisplay: inferredDistState,
      stateNormalized: normalizeStateName(inferredDistState),
    };
  }
  if (pinInferred?.state) {
    return {
      stateDisplay: pinInferred.state,
      stateNormalized: normalizeStateName(pinInferred.state),
    };
  }
  return {
    stateDisplay: trimmed,
    stateNormalized: normRaw,
  };
}

/**
 * Extracts normalized state & district for a Shop without mutating legacy documents.
 * Uses shop.district -> owner user's district -> parsed address segment -> pincode prefix -> city fallback.
 * If shop.district holds an unrecognized neighborhood or street name (e.g. "Civil Lines" or "Pilibhit Road"),
 * falls back to address/pincode/city before keeping the raw token.
 */
export function resolveShopDistrictAndState(
  shop: Pick<Shop, 'district' | 'city' | 'state' | 'address' | 'ownerUid'> & {
    pincode?: string;
  },
  ownerUser?: Pick<UserDirectoryRecord, 'district' | 'state'> | null
): {
  districtDisplay: string;
  districtNormalized: string;
  stateDisplay: string;
  stateNormalized: string;
} {
  const pinInferred = inferDistrictAndStateFromPincode(shop.pincode);
  const rawStateText = (shop.state || ownerUser?.state || '').trim();

  const explicitDistrict = (shop.district || ownerUser?.district || '').trim();
  if (explicitDistrict) {
    const explicitNorm = normalizeDistrictName(explicitDistrict);
    const cleanedExplicit = cleanLocationToken(explicitDistrict);
    const exactAliasHit = Boolean(cleanedExplicit && DISTRICT_ALIASES[cleanedExplicit]);
    const looksLikeStreetOrLocality =
      LOCALITY_OR_ROAD_TOKEN_RE.test(explicitDistrict) && !exactAliasHit;
    const isKnownCanonical = isRecognizedDistrictCanonical(explicitDistrict, explicitNorm);

    if (isKnownCanonical && !looksLikeStreetOrLocality) {
      const display =
        pinInferred && explicitNorm === normalizeDistrictName(pinInferred.district)
          ? pinInferred.district
          : explicitDistrict;
      const stateResolved = resolveStateFromCandidates(rawStateText, explicitNorm, pinInferred);
      return {
        districtDisplay: display,
        districtNormalized: explicitNorm,
        ...stateResolved,
      };
    }

    // Fallback when shop.district contains an unrecognized colony/locality or street name (e.g. "Civil Lines", "Pilibhit Road")
    const cityCandidate = (shop.city || '').trim();
    const cityCandidateNorm = normalizeDistrictName(cityCandidate);
    if (cityCandidate && isRecognizedDistrictCanonical(cityCandidate, cityCandidateNorm)) {
      const display =
        pinInferred && cityCandidateNorm === normalizeDistrictName(pinInferred.district)
          ? pinInferred.district
          : cityCandidate;
      const stateResolved = resolveStateFromCandidates(rawStateText, cityCandidateNorm, pinInferred);
      return {
        districtDisplay: display,
        districtNormalized: cityCandidateNorm,
        ...stateResolved,
      };
    }

    if (pinInferred) {
      const pinDistNorm = normalizeDistrictName(pinInferred.district);
      const stateResolved = resolveStateFromCandidates(rawStateText, pinDistNorm, pinInferred);
      return {
        districtDisplay: pinInferred.district,
        districtNormalized: pinDistNorm,
        ...stateResolved,
      };
    }

    const addressNorm = normalizeDistrictName(shop.address);
    if (addressNorm && KNOWN_DISTRICT_STATE_MAP[addressNorm]) {
      const stateResolved = resolveStateFromCandidates(rawStateText, addressNorm, pinInferred);
      return {
        districtDisplay: addressNorm[0].toUpperCase() + addressNorm.slice(1),
        districtNormalized: addressNorm,
        ...stateResolved,
      };
    }

    const stateResolved = resolveStateFromCandidates(rawStateText, explicitNorm, pinInferred);
    return {
      districtDisplay: explicitDistrict,
      districtNormalized: explicitNorm,
      ...stateResolved,
    };
  }

  // Fallback: inspect comma-separated segments in formatted address
  // e.g. "Civil Lines, Bareilly, Uttar Pradesh - 243001"
  const rawParts = (shop.address || '')
    .replace(/\s*[-–]\s*\d{6}\b/g, '')
    .split(',')
    .map((p) => p.replace(/\b[1-9]\d{5}\b/g, '').trim())
    .filter(Boolean);

  if (rawParts.length >= 2) {
    const rawStateNorm = normalizeStateName(rawStateText);
    const lastNormState = normalizeStateName(rawParts[rawParts.length - 1]);
    if (
      lastNormState &&
      KNOWN_CANONICAL_STATES.has(lastNormState) &&
      (!rawStateNorm || lastNormState === rawStateNorm)
    ) {
      const candidate = rawParts[rawParts.length - 2];
      const normCandidate = normalizeDistrictName(candidate);
      if (candidate && normCandidate) {
        const stateResolved = resolveStateFromCandidates(
          rawStateText || rawParts[rawParts.length - 1],
          normCandidate,
          pinInferred
        );
        return {
          districtDisplay:
            pinInferred && normCandidate === normalizeDistrictName(pinInferred.district)
              ? pinInferred.district
              : candidate,
          districtNormalized: normCandidate,
          ...stateResolved,
        };
      }
    }
  }

  if (pinInferred) {
    const pinDistNorm = normalizeDistrictName(pinInferred.district);
    const stateResolved = resolveStateFromCandidates(rawStateText, pinDistNorm, pinInferred);
    return {
      districtDisplay: pinInferred.district,
      districtNormalized: pinDistNorm,
      ...stateResolved,
    };
  }

  const cityFallback = (shop.city || '').trim();
  const cityNorm = normalizeDistrictName(cityFallback);
  const stateResolved = resolveStateFromCandidates(rawStateText, cityNorm, pinInferred);
  return {
    districtDisplay: cityFallback,
    districtNormalized: cityNorm,
    ...stateResolved,
  };
}

export function normalizeCategoryIds(categories: string[]): string[] {
  const unique = new Set<string>();
  for (const raw of categories) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) continue;
    const direct = SHOP_CATEGORIES.find(
      (c) => c.id.toLowerCase() === trimmed.toLowerCase()
    );
    unique.add(direct ? direct.id : resolveCategoryIdFromShopType(trimmed));
  }
  return Array.from(unique);
}

export function resolveCategoryLabels(categoryIds: string[]): string[] {
  return normalizeCategoryIds(categoryIds).map((id) => {
    const def = SHOP_CATEGORIES.find((c) => c.id === id);
    return def ? def.displayValue : id;
  });
}

export function doesShopMatchCategories(
  shopType: string | undefined,
  distributorCategoryIds: string[]
): boolean {
  const normalizedIds = normalizeCategoryIds(distributorCategoryIds);
  if (normalizedIds.length === 0) return false;
  const shopCatId = resolveCategoryIdFromShopType(shopType);
  return normalizedIds.includes(shopCatId);
}

export function isShopEligibleForMatching(shop: Shop): boolean {
  const isApproved =
    (shop.verified === true || shop.kycStatus === 'verified') &&
    shop.kycStatus !== 'rejected';
  return (
    isApproved &&
    shop.inStock !== false &&
    shop.accountStatus !== 'suspended' &&
    shop.accountStatus !== 'deactivated'
  );
}

export function isDistributorEligibleForMatching(dist: Distributor): boolean {
  const isApproved =
    (dist.verified === true || dist.kycStatus === 'verified') &&
    dist.kycStatus !== 'rejected';
  return (
    isApproved &&
    dist.active !== false &&
    dist.accountStatus !== 'suspended' &&
    dist.accountStatus !== 'deactivated'
  );
}

export function doesDistrictAndStateMatch(
  aState: string | undefined,
  aDistrict: string | undefined,
  bState: string | undefined,
  bDistrict: string | undefined,
  options?: {
    allowNearby?: boolean;
    aPincode?: string;
    bPincode?: string;
  }
): boolean {
  const aPin = inferDistrictAndStateFromPincode(options?.aPincode);
  const bPin = inferDistrictAndStateFromPincode(options?.bPincode);

  const normDistA = normalizeDistrictName(aDistrict || aPin?.district);
  const normDistB = normalizeDistrictName(bDistrict || bPin?.district);

  if (!normDistA || !normDistB) {
    return false;
  }

  const rawStateA = normalizeStateName(aState || aPin?.state);
  const rawStateB = normalizeStateName(bState || bPin?.state);
  const inferredStateA = normalizeStateName(inferStateForDistrict(normDistA));
  const inferredStateB = normalizeStateName(inferStateForDistrict(normDistB));

  const normStateA =
    inferredStateA && !AMBIGUOUS_DISTRICT_NAMES.has(normDistA) ? inferredStateA : rawStateA;
  const normStateB =
    inferredStateB && !AMBIGUOUS_DISTRICT_NAMES.has(normDistB) ? inferredStateB : rawStateB;

  if (normDistA === normDistB) {
    // Allow if states match OR either state wasn't filled in legacy docs
    if (!normStateA || !normStateB) return true;
    return normStateA === normStateB;
  }

  if (options?.allowNearby) {
    const nearbyA = NEARBY_DISTRICTS_MAP[normDistA] ?? [];
    if (nearbyA.includes(normDistB)) {
      return true;
    }
  }

  return false;
}

export interface MatchedRetailerShop {
  shop: Shop;
  categoryId: string;
  categoryLabel: string;
  matchedCategoryIds?: string[];
  matchedSubcategories?: CategorySubcategoryDefinition[];
  matchReason?: 'primary_category' | 'subcategory_shop_type' | 'subcategory_catalog';
  resolvedDistrict: string;
  resolvedState: string;
  isNearbyDistrict?: boolean;
  matchesDistributorCategory?: boolean;
}

export function findMatchingRetailersForDistributor(params: {
  distributor: Pick<Distributor, 'state' | 'district' | 'categories'> & {
    pincode?: string;
  };
  shops: Shop[];
  usersByUid?: Map<string, UserDirectoryRecord>;
  categoryFilterId?: string;
  includeNearbyDistricts?: boolean;
  includeAllCategories?: boolean;
}): MatchedRetailerShop[] {
  const {
    distributor,
    shops,
    usersByUid,
    categoryFilterId,
    includeNearbyDistricts = false,
    includeAllCategories = false,
  } = params;
  const distCategoryIds = normalizeCategoryIds(distributor.categories);
  if (!includeAllCategories && distCategoryIds.length === 0) return [];

  const activeCategoryScope =
    categoryFilterId && categoryFilterId !== 'all'
      ? includeAllCategories
        ? normalizeCategoryIds([categoryFilterId])
        : normalizeCategoryIds([categoryFilterId]).filter((id) =>
            distCategoryIds.includes(id)
          )
      : distCategoryIds;

  if (!includeAllCategories && activeCategoryScope.length === 0) return [];

  const distPin = inferDistrictAndStateFromPincode(distributor.pincode);
  const targetDistNorm = normalizeDistrictName(distributor.district || distPin?.district);
  if (!targetDistNorm) return [];

  const rawTargetStateNorm = normalizeStateName(distributor.state || distPin?.state);
  const inferredTargetState = normalizeStateName(inferStateForDistrict(targetDistNorm));
  const targetStateNorm =
    inferredTargetState && !AMBIGUOUS_DISTRICT_NAMES.has(targetDistNorm)
      ? inferredTargetState
      : rawTargetStateNorm;

  const nearbySet = new Set(NEARBY_DISTRICTS_MAP[targetDistNorm] ?? []);

  const matched: MatchedRetailerShop[] = [];
  for (const shop of shops) {
    if (!isShopEligibleForMatching(shop)) continue;

    const ownerUser = usersByUid?.get(shop.ownerUid) ?? null;
    const { districtDisplay, districtNormalized, stateDisplay, stateNormalized } =
      resolveShopDistrictAndState(shop, ownerUser);

    if (!districtNormalized) continue;

    const shopStateEffective =
      !AMBIGUOUS_DISTRICT_NAMES.has(districtNormalized) && inferStateForDistrict(districtNormalized)
        ? normalizeStateName(inferStateForDistrict(districtNormalized))
        : stateNormalized;

    const sameDistrict =
      districtNormalized === targetDistNorm &&
      (!shopStateEffective || !targetStateNorm || shopStateEffective === targetStateNorm);
    const nearbyDistrict = includeNearbyDistricts && nearbySet.has(districtNormalized);

    if (!sameDistrict && !nearbyDistrict) continue;

    const shopCatId = resolveCategoryIdFromShopType(shop.shopType);
    const matchesDistCategory = distCategoryIds.includes(shopCatId);
    if (!includeAllCategories && !activeCategoryScope.includes(shopCatId)) continue;
    if (
      includeAllCategories &&
      categoryFilterId &&
      categoryFilterId !== 'all' &&
      !activeCategoryScope.includes(shopCatId)
    ) {
      continue;
    }

    const catDef = findCategoryDefinition(shop.shopType);
    matched.push({
      shop,
      categoryId: shopCatId,
      categoryLabel: catDef?.displayValue || shop.shopType || shopCatId,
      resolvedDistrict: districtDisplay,
      resolvedState: stateDisplay,
      isNearbyDistrict: !sameDistrict && nearbyDistrict,
      matchesDistributorCategory: matchesDistCategory,
    });
  }

  return matched.sort((a, b) => {
    if (Boolean(a.isNearbyDistrict) !== Boolean(b.isNearbyDistrict)) {
      return a.isNearbyDistrict ? 1 : -1;
    }
    if (Boolean(a.matchesDistributorCategory) !== Boolean(b.matchesDistributorCategory)) {
      return a.matchesDistributorCategory ? -1 : 1;
    }
    return a.shop.name.localeCompare(b.shop.name);
  });
}

/**
 * Smart Category-Based District Shop Discovery (Distributor Dashboard exclusive).
 * - Matches approved & active shops across the ENTIRE selected district (no distance limit).
 * - Matches ONLY the distributor's permitted business category(ies) & related subcategories.
 * - Strictly excludes unrelated categories (e.g., grocery/clothing/medical for building material).
 */
export function findSmartCategoryRetailersForDistributor(params: {
  distributor: Pick<Distributor, 'state' | 'district' | 'categories'> & {
    pincode?: string;
  };
  shops: Shop[];
  usersByUid?: Map<string, UserDirectoryRecord>;
  selectedCategoryId?: string;
  subcategoryFilterId?: string;
}): MatchedRetailerShop[] {
  const {
    distributor,
    shops,
    usersByUid,
    selectedCategoryId,
    subcategoryFilterId,
  } = params;

  const rawCategoryIds = normalizeCategoryIds(distributor.categories || []);
  const nonOtherCategoryIds = rawCategoryIds.filter((id) => id !== 'other');
  const permittedCategoryIds =
    nonOtherCategoryIds.length > 0 ? nonOtherCategoryIds : rawCategoryIds;
  if (permittedCategoryIds.length === 0) return [];

  const activeCategoryScope =
    selectedCategoryId && selectedCategoryId !== 'all'
      ? normalizeCategoryIds([selectedCategoryId]).filter((id) =>
          permittedCategoryIds.includes(id)
        )
      : permittedCategoryIds;

  if (activeCategoryScope.length === 0) return [];

  const distPin = inferDistrictAndStateFromPincode(distributor.pincode);
  const targetDistNorm = normalizeDistrictName(distributor.district || distPin?.district);
  if (!targetDistNorm) return [];

  const rawTargetStateNorm = normalizeStateName(distributor.state || distPin?.state);
  const inferredTargetState = normalizeStateName(inferStateForDistrict(targetDistNorm));
  const targetStateNorm =
    (rawTargetStateNorm && KNOWN_CANONICAL_STATES.has(rawTargetStateNorm)
      ? rawTargetStateNorm
      : '') ||
    (!AMBIGUOUS_DISTRICT_NAMES.has(targetDistNorm) ? inferredTargetState : rawTargetStateNorm);

  const matched: MatchedRetailerShop[] = [];

  for (const shop of shops) {
    if (!isShopEligibleForMatching(shop)) continue;

    const ownerUser = usersByUid?.get(shop.ownerUid) ?? null;
    const { districtDisplay, districtNormalized, stateDisplay, stateNormalized } =
      resolveShopDistrictAndState(shop, ownerUser);

    if (!districtNormalized) continue;

    const shopStateEffective =
      (stateNormalized && KNOWN_CANONICAL_STATES.has(stateNormalized)
        ? stateNormalized
        : '') ||
      (!AMBIGUOUS_DISTRICT_NAMES.has(districtNormalized) && inferStateForDistrict(districtNormalized)
        ? normalizeStateName(inferStateForDistrict(districtNormalized))
        : stateNormalized);

    const sameDistrict =
      districtNormalized === targetDistNorm &&
      (!shopStateEffective || !targetStateNorm || shopStateEffective === targetStateNorm);

    if (!sameDistrict) continue;

    const rawShopType = (shop.shopType || '').trim();
    const primaryCatId = resolveCategoryIdFromShopType(rawShopType);
    const explicitShopTypeCats = rawShopType
      ? resolveAllMatchingCategoryIdsFromText(rawShopType)
      : ['building_material'];

    const listedMaterials = (shop.materials || []).filter((m) => m.listed !== false);
    const materialsText = listedMaterials
      .map((m) => [m.type, m.name, m.company].filter(Boolean).join(' '))
      .join(' ');
    const profileText = [rawShopType, shop.name, shop.bio].filter(Boolean).join(' ');
    const combinedText = [profileText, materialsText].filter(Boolean).join(' ');

    const isExplicitUnrelatedPrimary =
      Boolean(rawShopType) &&
      primaryCatId !== 'other' &&
      !activeCategoryScope.includes(primaryCatId) &&
      !activeCategoryScope.some((catId) => explicitShopTypeCats.includes(catId));

    if (isExplicitUnrelatedPrimary) {
      continue;
    }

    const matchedCategoryIds: string[] = [];
    const matchedSubcategoriesMap = new Map<string, CategorySubcategoryDefinition>();
    let matchReason: MatchedRetailerShop['matchReason'] = 'primary_category';

    for (const catId of activeCategoryScope) {
      const directByType =
        primaryCatId === catId || explicitShopTypeCats.includes(catId);
      const subsFromShopType = rawShopType
        ? detectMatchingSubcategoriesInText(catId, rawShopType)
        : [];
      const subsFromCombined = detectMatchingSubcategoriesInText(catId, combinedText);

      const canInferFromCustomOrOther =
        !rawShopType || primaryCatId === 'other' || directByType;

      const matchedViaSubcategory =
        subsFromShopType.length > 0 ||
        (canInferFromCustomOrOther && subsFromCombined.length > 0);

      if (directByType || matchedViaSubcategory) {
        matchedCategoryIds.push(catId);
        for (const sub of subsFromCombined) {
          matchedSubcategoriesMap.set(sub.id, sub);
        }
        if (subsFromShopType.length > 0) {
          matchReason = 'subcategory_shop_type';
        } else if (!directByType && matchedViaSubcategory) {
          matchReason = 'subcategory_catalog';
        }
      }
    }

    if (matchedCategoryIds.length === 0) continue;

    const matchedSubcategories = Array.from(matchedSubcategoriesMap.values());
    if (
      subcategoryFilterId &&
      subcategoryFilterId !== 'all' &&
      !matchedSubcategories.some((s) => s.id === subcategoryFilterId)
    ) {
      continue;
    }

    const chosenCategoryId =
      activeCategoryScope.includes(primaryCatId) && matchedCategoryIds.includes(primaryCatId)
        ? primaryCatId
        : matchedCategoryIds[0];
    const catDef = SHOP_CATEGORIES.find((c) => c.id === chosenCategoryId);

    matched.push({
      shop,
      categoryId: chosenCategoryId,
      categoryLabel: catDef?.displayValue || shop.shopType || chosenCategoryId,
      matchedCategoryIds,
      matchedSubcategories,
      matchReason,
      resolvedDistrict: districtDisplay,
      resolvedState: stateDisplay,
      isNearbyDistrict: false,
      matchesDistributorCategory: true,
    });
  }

  return matched.sort((a, b) => {
    const aSubCount = a.matchedSubcategories?.length || 0;
    const bSubCount = b.matchedSubcategories?.length || 0;
    if ((aSubCount > 0) !== (bSubCount > 0)) {
      return aSubCount > 0 ? -1 : 1;
    }
    return a.shop.name.localeCompare(b.shop.name);
  });
}

export type RetailerExclusionReason =
  | 'not_approved'
  | 'rejected'
  | 'inactive_account'
  | 'out_of_stock'
  | 'missing_location'
  | 'state_mismatch'
  | 'district_mismatch'
  | 'category_mismatch'
  | 'subcategory_filter'
  | 'search_filter';

export interface ExcludedRetailerDiagnosticItem {
  shopId: string;
  shopName: string;
  rawShopType: string;
  resolvedCategoryId: string;
  resolvedCategoryLabel: string;
  rawState: string;
  rawDistrict: string;
  rawCity: string;
  rawPincode: string;
  resolvedDistrict: string;
  resolvedState: string;
  kycStatus: Shop['kycStatus'];
  verified: boolean;
  inStock: boolean;
  accountStatus: NonNullable<Shop['accountStatus']>;
  reason: RetailerExclusionReason;
  reasonSummaryEn: string;
  reasonSummaryHi: string;
}

export interface DistributorDiscoveryDiagnostic {
  distributorState: string;
  distributorDistrict: string;
  distributorStateNormalized: string;
  distributorDistrictNormalized: string;
  permittedCategoryIds: string[];
  permittedCategoryLabels: string[];
  totalLoadedShops: number;
  matchedCount: number;
  targetDistrictApprovedOtherCategoryCount: number;
  countsByReason: Record<RetailerExclusionReason, number>;
  targetDistrictExcluded: ExcludedRetailerDiagnosticItem[];
  globalExcludedSamples: ExcludedRetailerDiagnosticItem[];
  otherCategoryApprovedInDistrict: {
    shopId: string;
    shopName: string;
    rawShopType: string;
    resolvedCategoryId: string;
    resolvedCategoryLabel: string;
    resolvedDistrict: string;
  }[];
  primaryExplanationEn: string;
  primaryExplanationHi: string;
}

/**
 * Explains exactly why registered shops in Firestore are excluded from the Distributor Dashboard results
 * (approval status, account status, out-of-stock pause, state/district mismatch, category mismatch, or UI filter).
 */
export function diagnoseDistributorRetailerExclusions(params: {
  distributor: Pick<Distributor, 'state' | 'district' | 'categories'> & {
    pincode?: string;
  };
  shops: Shop[];
  usersByUid?: Map<string, UserDirectoryRecord>;
  selectedCategoryId?: string;
  subcategoryFilterId?: string;
  searchText?: string;
}): DistributorDiscoveryDiagnostic {
  const {
    distributor,
    shops,
    usersByUid,
    selectedCategoryId,
    subcategoryFilterId,
    searchText = '',
  } = params;

  const rawCategoryIds = normalizeCategoryIds(distributor.categories || []);
  const nonOtherCategoryIds = rawCategoryIds.filter((id) => id !== 'other');
  const permittedCategoryIds =
    nonOtherCategoryIds.length > 0 ? nonOtherCategoryIds : rawCategoryIds;
  const permittedCategoryLabels = resolveCategoryLabels(permittedCategoryIds);

  const activeCategoryScope =
    selectedCategoryId && selectedCategoryId !== 'all'
      ? normalizeCategoryIds([selectedCategoryId]).filter((id) =>
          permittedCategoryIds.includes(id)
        )
      : permittedCategoryIds;

  const distPin = inferDistrictAndStateFromPincode(distributor.pincode);
  const targetDistNorm = normalizeDistrictName(distributor.district || distPin?.district);
  const rawTargetStateNorm = normalizeStateName(distributor.state || distPin?.state);
  const inferredTargetState = normalizeStateName(inferStateForDistrict(targetDistNorm));
  const targetStateNorm =
    (rawTargetStateNorm && KNOWN_CANONICAL_STATES.has(rawTargetStateNorm)
      ? rawTargetStateNorm
      : '') ||
    (!AMBIGUOUS_DISTRICT_NAMES.has(targetDistNorm) ? inferredTargetState : rawTargetStateNorm);

  const countsByReason: Record<RetailerExclusionReason, number> = {
    not_approved: 0,
    rejected: 0,
    inactive_account: 0,
    out_of_stock: 0,
    missing_location: 0,
    state_mismatch: 0,
    district_mismatch: 0,
    category_mismatch: 0,
    subcategory_filter: 0,
    search_filter: 0,
  };

  const targetDistrictExcluded: ExcludedRetailerDiagnosticItem[] = [];
  const globalExcludedSamples: ExcludedRetailerDiagnosticItem[] = [];
  const otherCategoryApprovedInDistrict: DistributorDiscoveryDiagnostic['otherCategoryApprovedInDistrict'] =
    [];

  let matchedCount = 0;
  const q = searchText.trim().toLowerCase();
  const qNormDist = q ? normalizeDistrictName(q) : '';

  for (const shop of shops) {
    const ownerUser = usersByUid?.get(shop.ownerUid) ?? null;
    const { districtDisplay, districtNormalized, stateDisplay, stateNormalized } =
      resolveShopDistrictAndState(shop, ownerUser);

    const shopStateEffective =
      (stateNormalized && KNOWN_CANONICAL_STATES.has(stateNormalized)
        ? stateNormalized
        : '') ||
      (!AMBIGUOUS_DISTRICT_NAMES.has(districtNormalized) && inferStateForDistrict(districtNormalized)
        ? normalizeStateName(inferStateForDistrict(districtNormalized))
        : stateNormalized);

    const rawShopType = (shop.shopType || '').trim();
    const primaryCatId = resolveCategoryIdFromShopType(rawShopType);
    const primaryCatDef = SHOP_CATEGORIES.find((c) => c.id === primaryCatId);
    const resolvedCategoryLabel = primaryCatDef?.displayValue || rawShopType || primaryCatId;
    const acctStatus: NonNullable<Shop['accountStatus']> = shop.accountStatus || 'active';

    const inTargetDistrict = Boolean(targetDistNorm && districtNormalized === targetDistNorm);

    const pushExcluded = (
      reason: RetailerExclusionReason,
      reasonSummaryEn: string,
      reasonSummaryHi: string
    ) => {
      countsByReason[reason] += 1;
      const entry: ExcludedRetailerDiagnosticItem = {
        shopId: shop.id,
        shopName: shop.name || shop.id,
        rawShopType: rawShopType || '(Not Set)',
        resolvedCategoryId: primaryCatId,
        resolvedCategoryLabel,
        rawState: shop.state || '',
        rawDistrict: shop.district || '',
        rawCity: shop.city || '',
        rawPincode: shop.pincode || '',
        resolvedDistrict: districtDisplay || shop.city || '(Unknown)',
        resolvedState: stateDisplay || '(Unknown)',
        kycStatus: shop.kycStatus || (shop.verified ? 'verified' : 'pending'),
        verified: Boolean(shop.verified),
        inStock: shop.inStock !== false,
        accountStatus: acctStatus,
        reason,
        reasonSummaryEn,
        reasonSummaryHi,
      };
      if (inTargetDistrict || reason === 'state_mismatch') {
        if (targetDistrictExcluded.length < 25) {
          targetDistrictExcluded.push(entry);
        }
      } else if (globalExcludedSamples.length < 15) {
        globalExcludedSamples.push(entry);
      }
    };

    if (shop.kycStatus === 'rejected') {
      pushExcluded(
        'rejected',
        `Admin KYC status is "rejected".`,
        `एडमिन KYC स्थिति "rejected" (अस्वीकृत) है।`
      );
      continue;
    }

    if (!(shop.verified === true || shop.kycStatus === 'verified')) {
      pushExcluded(
        'not_approved',
        `Admin approval pending (verified=${Boolean(shop.verified)}, kycStatus="${shop.kycStatus || 'pending'}").`,
        `एडमिन स्वीकृति लंबित है (verified=${Boolean(shop.verified)}, kycStatus="${shop.kycStatus || 'pending'}")।`
      );
      continue;
    }

    if (acctStatus === 'suspended' || acctStatus === 'deactivated') {
      pushExcluded(
        'inactive_account',
        `Account status is "${acctStatus}".`,
        `दुकान खाता स्थिति "${acctStatus}" है।`
      );
      continue;
    }

    if (shop.inStock === false) {
      pushExcluded(
        'out_of_stock',
        `Shop is marked temporarily unavailable / out of stock (inStock=false).`,
        `दुकान अस्थायी रूप से अनुपलब्ध / स्टॉक-आउट चिह्नित है (inStock=false)।`
      );
      continue;
    }

    if (!districtNormalized) {
      pushExcluded(
        'missing_location',
        `Shop has no recognizable District, City, or PIN code saved.`,
        `दुकान में मान्य जिला, शहर या पिन कोड सहेजा नहीं गया है।`
      );
      continue;
    }

    if (inTargetDistrict && shopStateEffective && targetStateNorm && shopStateEffective !== targetStateNorm) {
      pushExcluded(
        'state_mismatch',
        `State mismatch: shop has "${shop.state || stateDisplay}" while distributor has "${distributor.state}".`,
        `राज्य मेल नहीं खाया: दुकान में "${shop.state || stateDisplay}" और वितरक में "${distributor.state}" दर्ज है।`
      );
      continue;
    }

    if (!inTargetDistrict) {
      pushExcluded(
        'district_mismatch',
        `District mismatch: shop resolved to "${districtDisplay || shop.district || shop.city}" (raw district="${shop.district || ''}", city="${shop.city || ''}", PIN="${shop.pincode || ''}"), expected "${distributor.district}".`,
        `जिला मेल नहीं खाया: दुकान का जिला "${districtDisplay || shop.district || shop.city}" मिला (सहेजा गया जिला="${shop.district || ''}", शहर="${shop.city || ''}"), अपेक्षित "${distributor.district}"।`
      );
      continue;
    }

    const explicitShopTypeCats = rawShopType
      ? resolveAllMatchingCategoryIdsFromText(rawShopType)
      : ['building_material'];
    const listedMaterials = (shop.materials || []).filter((m) => m.listed !== false);
    const materialsText = listedMaterials
      .map((m) => [m.type, m.name, m.company].filter(Boolean).join(' '))
      .join(' ');
    const profileText = [rawShopType, shop.name, shop.bio].filter(Boolean).join(' ');
    const combinedText = [profileText, materialsText].filter(Boolean).join(' ');

    const isExplicitUnrelatedPrimary =
      Boolean(rawShopType) &&
      primaryCatId !== 'other' &&
      !activeCategoryScope.includes(primaryCatId) &&
      !activeCategoryScope.some((catId) => explicitShopTypeCats.includes(catId));

    const matchedCatIds: string[] = [];
    const matchedSubcategoriesMap = new Map<string, CategorySubcategoryDefinition>();
    if (!isExplicitUnrelatedPrimary) {
      for (const catId of activeCategoryScope) {
        const directByType =
          primaryCatId === catId || explicitShopTypeCats.includes(catId);
        const subsFromShopType = rawShopType
          ? detectMatchingSubcategoriesInText(catId, rawShopType)
          : [];
        const subsFromCombined = detectMatchingSubcategoriesInText(catId, combinedText);
        const canInferFromCustomOrOther =
          !rawShopType || primaryCatId === 'other' || directByType;
        const matchedViaSubcategory =
          subsFromShopType.length > 0 ||
          (canInferFromCustomOrOther && subsFromCombined.length > 0);
        if (directByType || matchedViaSubcategory) {
          matchedCatIds.push(catId);
          for (const sub of subsFromCombined) {
            matchedSubcategoriesMap.set(sub.id, sub);
          }
        }
      }
    }

    if (matchedCatIds.length === 0) {
      otherCategoryApprovedInDistrict.push({
        shopId: shop.id,
        shopName: shop.name || shop.id,
        rawShopType: rawShopType || '(Not Set)',
        resolvedCategoryId: primaryCatId,
        resolvedCategoryLabel,
        resolvedDistrict: districtDisplay,
      });
      const expectedList = permittedCategoryLabels.join(', ') || permittedCategoryIds.join(', ');
      pushExcluded(
        'category_mismatch',
        `Category mismatch: shop saved shopType="${rawShopType || '(empty)'}" (resolved: ${resolvedCategoryLabel} [${primaryCatId}]), while your distributor category is ${expectedList}.`,
        `श्रेणी मेल नहीं खाई: दुकान की श्रेणी "${rawShopType || '(खाली)'}" (${resolvedCategoryLabel}) है, जबकि आपकी चुनी गई श्रेणी ${expectedList} है।`
      );
      continue;
    }

    const matchedSubs = Array.from(matchedSubcategoriesMap.values());
    if (
      subcategoryFilterId &&
      subcategoryFilterId !== 'all' &&
      !matchedSubs.some((s) => s.id === subcategoryFilterId)
    ) {
      pushExcluded(
        'subcategory_filter',
        `Excluded by active subcategory filter ("${subcategoryFilterId}"). Switch to "All Related" to view.`,
        `सक्रिय उपश्रेणी फ़िल्टर के कारण छिपा है। देखने के लिए "सभी संबंधित" चुनें।`
      );
      continue;
    }

    if (q) {
      const catDef = findCategoryDefinition(primaryCatId);
      const keywordHit = catDef
        ? catDef.keywords.some((kw) => kw.toLowerCase().includes(q))
        : false;
      const subHit = matchedSubs.some(
        (sub) =>
          sub.nameEn.toLowerCase().includes(q) ||
          sub.nameHi.toLowerCase().includes(q) ||
          sub.keywords.some((kw) => kw.toLowerCase().includes(q))
      );
      const textHit =
        keywordHit ||
        subHit ||
        shop.name.toLowerCase().includes(q) ||
        shop.ownerName.toLowerCase().includes(q) ||
        shop.address.toLowerCase().includes(q) ||
        shop.city.toLowerCase().includes(q) ||
        (shop.pincode || '').toLowerCase().includes(q) ||
        (shop.contact || '').toLowerCase().includes(q) ||
        rawShopType.toLowerCase().includes(q) ||
        (shop.gstNumber || '').toLowerCase().includes(q) ||
        districtDisplay.toLowerCase().includes(q) ||
        (qNormDist ? normalizeDistrictName(districtDisplay) === qNormDist : false) ||
        stateDisplay.toLowerCase().includes(q) ||
        resolvedCategoryLabel.toLowerCase().includes(q);

      if (!textHit) {
        pushExcluded(
          'search_filter',
          `Excluded by search text "${searchText.trim()}". Clear the search box to show this shop.`,
          `खोज शब्द "${searchText.trim()}" के कारण छिपा है। देखने के लिए खोज बॉक्स साफ़ करें।`
        );
        continue;
      }
    }

    matchedCount += 1;
  }

  let primaryExplanationEn = '';
  let primaryExplanationHi = '';

  if (shops.length === 0) {
    primaryExplanationEn =
      'No verified active shops were returned from Firebase Firestore yet (check network sync or ensure retailer KYC is approved).';
    primaryExplanationHi =
      'फ़ायरबेस से अभी कोई स्वीकृत सक्रिय दुकान लोड नहीं हुई है (नेटवर्क सिंक या रिटेलर KYC स्वीकृति जांचें)।';
  } else if (matchedCount === 0) {
    if (countsByReason.subcategory_filter > 0) {
      primaryExplanationEn = `${countsByReason.subcategory_filter} matching shop(s) in ${distributor.district} are hidden only by the active subcategory filter.`;
      primaryExplanationHi = `${distributor.district} में ${countsByReason.subcategory_filter} संबंधित दुकानें केवल सक्रिय उपश्रेणी फ़िल्टर के कारण छिपी हैं।`;
    } else if (countsByReason.search_filter > 0) {
      primaryExplanationEn = `${countsByReason.search_filter} matching shop(s) in ${distributor.district} are hidden by your current search text.`;
      primaryExplanationHi = `${distributor.district} में ${countsByReason.search_filter} संबंधित दुकानें आपके खोज शब्द के कारण छिपी हैं।`;
    } else if (otherCategoryApprovedInDistrict.length > 0) {
      const cats = Array.from(
        new Set(otherCategoryApprovedInDistrict.map((s) => s.resolvedCategoryLabel))
      ).join(', ');
      primaryExplanationEn = `Found ${otherCategoryApprovedInDistrict.length} approved shop(s) in ${distributor.district}, excluded due to business category mismatch (registered as: ${cats}; your distributor category: ${permittedCategoryLabels.join(', ')}).`;
      primaryExplanationHi = `${distributor.district} में ${otherCategoryApprovedInDistrict.length} स्वीकृत दुकान(ें) मिलीं, लेकिन श्रेणी अलग होने से छिपाई गईं (दुकान श्रेणी: ${cats}; आपकी वितरक श्रेणी: ${permittedCategoryLabels.join(', ')})।`;
    } else if (countsByReason.out_of_stock > 0 && targetDistrictExcluded.some((e) => e.reason === 'out_of_stock')) {
      primaryExplanationEn = `Found ${targetDistrictExcluded.filter((e) => e.reason === 'out_of_stock').length} approved shop(s) in ${distributor.district} excluded because the retailer marked inStock=false (temporarily paused).`;
      primaryExplanationHi = `${distributor.district} में स्वीकृत दुकान स्टॉक-आउट / अस्थायी बंद (inStock=false) होने के कारण छिपी है।`;
    } else if (countsByReason.state_mismatch > 0) {
      primaryExplanationEn = `Found ${countsByReason.state_mismatch} shop(s) in ${distributor.district} excluded because their saved State differs from "${distributor.state}".`;
      primaryExplanationHi = `${distributor.district} में ${countsByReason.state_mismatch} दुकान राज्य मेल न खाने ("${distributor.state}") के कारण बाहर है।`;
    } else if (countsByReason.not_approved > 0 || countsByReason.rejected > 0 || countsByReason.inactive_account > 0) {
      primaryExplanationEn = `Loaded shops in ${distributor.district} are pending Admin KYC approval, rejected, or inactive.`;
      primaryExplanationHi = `${distributor.district} की दुकानें एडमिन KYC स्वीकृति लंबित, अस्वीकृत या निष्क्रिय स्थिति में हैं।`;
    } else {
      primaryExplanationEn = `Loaded ${shops.length} verified shop(s) across India, but none resolved to district "${distributor.district}" (${distributor.state || 'any state'}). Check each shop's saved District, City, and PIN code.`;
      primaryExplanationHi = `फ़ायरबेस में ${shops.length} स्वीकृत दुकानें मिलीं, लेकिन किसी का जिला "${distributor.district}" से मेल नहीं खाया। दुकान का जिला, शहर और पिन कोड जांचें।`;
    }
  } else {
    primaryExplanationEn = `Showing ${matchedCount} approved active shop(s) in ${distributor.district} matching your category.`;
    primaryExplanationHi = `${distributor.district} में आपकी श्रेणी की ${matchedCount} स्वीकृत सक्रिय दुकानें दिखाई जा रही हैं।`;
  }

  return {
    distributorState: distributor.state || '',
    distributorDistrict: distributor.district || '',
    distributorStateNormalized: targetStateNorm,
    distributorDistrictNormalized: targetDistNorm,
    permittedCategoryIds,
    permittedCategoryLabels,
    totalLoadedShops: shops.length,
    matchedCount,
    targetDistrictApprovedOtherCategoryCount: otherCategoryApprovedInDistrict.length,
    countsByReason,
    targetDistrictExcluded,
    globalExcludedSamples,
    otherCategoryApprovedInDistrict,
    primaryExplanationEn,
    primaryExplanationHi,
  };
}

export function findMatchingDistributorsForRetailer(params: {
  distributors: Distributor[];
  state: string;
  district: string;
  categoryIdOrShopType: string;
  includeAllDistrictCategories?: boolean;
  includeNearbyDistricts?: boolean;
  pincode?: string;
}): Distributor[] {
  const {
    distributors,
    state,
    district,
    categoryIdOrShopType,
    includeAllDistrictCategories = false,
    includeNearbyDistricts = false,
    pincode,
  } = params;
  const targetCatId =
    categoryIdOrShopType === 'all'
      ? 'all'
      : resolveCategoryIdFromShopType(categoryIdOrShopType);

  const pinInferred = inferDistrictAndStateFromPincode(pincode);
  const queryDistrictNorm = normalizeDistrictName(district || pinInferred?.district);
  const queryStateNorm = normalizeStateName(state || pinInferred?.state);

  return distributors
    .filter((dist) => {
      if (!isDistributorEligibleForMatching(dist)) return false;
      // When user explicitly cleared both district and state to search globally by name/PIN/category
      if (queryDistrictNorm || queryStateNorm) {
        if (
          queryDistrictNorm &&
          !doesDistrictAndStateMatch(
            dist.state,
            dist.district,
            queryStateNorm,
            queryDistrictNorm,
            {
              allowNearby: includeNearbyDistricts,
              aPincode: dist.pincode,
              bPincode: pincode,
            }
          )
        ) {
          return false;
        }
        if (!queryDistrictNorm && queryStateNorm) {
          const distState = normalizeStateName(dist.state);
          if (distState && distState !== queryStateNorm) return false;
        }
      }
      if (includeAllDistrictCategories || targetCatId === 'all') {
        return true;
      }
      const distCats = normalizeCategoryIds(dist.categories);
      return distCats.includes(targetCatId);
    })
    .sort((a, b) => {
      if (queryDistrictNorm) {
        const aExact = normalizeDistrictName(a.district) === queryDistrictNorm;
        const bExact = normalizeDistrictName(b.district) === queryDistrictNorm;
        if (aExact !== bExact) return aExact ? -1 : 1;
      }
      return a.companyName.localeCompare(b.companyName);
    });
}

export function calculateWholesaleOrderTotals(
  items: Pick<
    WholesaleOrderItem,
    'wholesalePrice' | 'basePrice' | 'finalPrice' | 'gstInclusive' | 'quantity' | 'gstPercent'
  >[],
  supply?: {
    sellerState?: string;
    sellerGstin?: string;
    sellerAddress?: string;
    buyerState?: string;
    buyerGstin?: string;
    buyerAddress?: string;
  }
): {
  subtotal: number;
  gstAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  taxType: 'CGST_SGST' | 'IGST';
  isInterState: boolean;
  sellerState: string;
  buyerState: string;
  placeOfSupplyState: string;
  totalAmount: number;
} {
  const res = computeWholesaleOrderGstSummary({
    items,
    sellerState: supply?.sellerState,
    sellerGstin: supply?.sellerGstin,
    sellerAddress: supply?.sellerAddress,
    buyerState: supply?.buyerState,
    buyerGstin: supply?.buyerGstin,
    buyerAddress: supply?.buyerAddress,
  });
  return {
    subtotal: res.subtotal,
    gstAmount: res.gstAmount,
    cgstAmount: res.cgstAmount,
    sgstAmount: res.sgstAmount,
    igstAmount: res.igstAmount,
    taxType: res.taxType,
    isInterState: res.isInterState,
    sellerState: res.sellerState,
    buyerState: res.buyerState,
    placeOfSupplyState: res.placeOfSupplyState,
    totalAmount: res.totalAmount,
  };
}
