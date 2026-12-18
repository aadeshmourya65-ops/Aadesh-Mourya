import { inferStateForDistrict, normalizeDistrictName, normalizeStateName } from './districtMatching';

export interface IndianStateEntry {
  name: string;
  nameHi: string;
  districts: string[];
}

export const INDIAN_STATES_AND_UTS: IndianStateEntry[] = [
  {
    name: 'Uttar Pradesh',
    nameHi: 'उत्तर प्रदेश',
    districts: [
      'Agra', 'Aligarh', 'Ambedkar Nagar', 'Amethi', 'Amroha', 'Auraiya', 'Ayodhya', 'Azamgarh',
      'Baghpat', 'Bahraich', 'Ballia', 'Balrampur', 'Banda', 'Barabanki', 'Bareilly', 'Basti',
      'Bhadohi', 'Bijnor', 'Budaun', 'Bulandshahr', 'Chandauli', 'Chitrakoot', 'Deoria', 'Etah',
      'Etawah', 'Farrukhabad', 'Fatehpur', 'Firozabad', 'Gautam Buddha Nagar', 'Ghaziabad',
      'Ghazipur', 'Gonda', 'Gorakhpur', 'Hamirpur', 'Hapur', 'Hardoi', 'Hathras', 'Jalaun',
      'Jaunpur', 'Jhansi', 'Kannauj', 'Kanpur Dehat', 'Kanpur Nagar', 'Kasganj', 'Kaushambi',
      'Kushinagar', 'Lakhimpur Kheri', 'Lalitpur', 'Lucknow', 'Maharajganj', 'Mahoba', 'Mainpuri',
      'Mathura', 'Mau', 'Meerut', 'Mirzapur', 'Moradabad', 'Muzaffarnagar', 'Pilibhit',
      'Pratapgarh', 'Prayagraj', 'Raebareli', 'Rampur', 'Saharanpur', 'Sambhal',
      'Sant Kabir Nagar', 'Shahjahanpur', 'Shamli', 'Shravasti', 'Siddharthnagar', 'Sitapur',
      'Sonbhadra', 'Sultanpur', 'Unnao', 'Varanasi',
    ],
  },
  {
    name: 'Uttarakhand',
    nameHi: 'उत्तराखंड',
    districts: [
      'Almora', 'Bageshwar', 'Chamoli', 'Champawat', 'Dehradun', 'Haridwar', 'Nainital',
      'Pauri Garhwal', 'Pithoragarh', 'Rudraprayag', 'Tehri Garhwal', 'Udham Singh Nagar',
      'Uttarkashi',
    ],
  },
  {
    name: 'Delhi',
    nameHi: 'दिल्ली',
    districts: [
      'Central Delhi', 'Delhi', 'East Delhi', 'New Delhi', 'North Delhi', 'North East Delhi',
      'North West Delhi', 'Shahdara', 'South Delhi', 'South East Delhi', 'South West Delhi',
      'West Delhi',
    ],
  },
  {
    name: 'Rajasthan',
    nameHi: 'राजस्थान',
    districts: [
      'Ajmer', 'Alwar', 'Banswara', 'Baran', 'Barmer', 'Bharatpur', 'Bhilwara', 'Bikaner',
      'Bundi', 'Chittorgarh', 'Churu', 'Dausa', 'Dholpur', 'Dungarpur', 'Hanumangarh', 'Jaipur',
      'Jaisalmer', 'Jalore', 'Jhalawar', 'Jhunjhunu', 'Jodhpur', 'Karauli', 'Kota', 'Nagaur',
      'Pali', 'Pratapgarh', 'Rajsamand', 'Sawai Madhopur', 'Sikar', 'Sirohi',
      'Sri Ganganagar', 'Tonk', 'Udaipur',
    ],
  },
  {
    name: 'Bihar',
    nameHi: 'बिहार',
    districts: [
      'Araria', 'Arwal', 'Aurangabad', 'Banka', 'Begusarai', 'Bhagalpur', 'Bhojpur', 'Buxar',
      'Darbhanga', 'East Champaran', 'Gaya', 'Gopalganj', 'Jamui', 'Jehanabad', 'Kaimur',
      'Katihar', 'Khagaria', 'Kishanganj', 'Lakhisarai', 'Madhepura', 'Madhubani', 'Munger',
      'Muzaffarpur', 'Nalanda', 'Nawada', 'Patna', 'Purnia', 'Rohtas', 'Saharsa',
      'Samastipur', 'Saran', 'Sheikhpura', 'Sheohar', 'Sitamarhi', 'Siwan', 'Supaul',
      'Vaishali', 'West Champaran',
    ],
  },
  {
    name: 'Madhya Pradesh',
    nameHi: 'मध्य प्रदेश',
    districts: [
      'Agar Malwa', 'Alirajpur', 'Anuppur', 'Ashoknagar', 'Balaghat', 'Barwani', 'Betul',
      'Bhind', 'Bhopal', 'Burhanpur', 'Chhatarpur', 'Chhindwara', 'Damoh', 'Datia', 'Dewas',
      'Dhar', 'Dindori', 'Guna', 'Gwalior', 'Harda', 'Indore', 'Jabalpur', 'Jhabua', 'Katni',
      'Khandwa', 'Khargone', 'Mandla', 'Mandsaur', 'Morena', 'Narmadapuram', 'Narsinghpur',
      'Neemuch', 'Niwari', 'Panna', 'Raisen', 'Rajgarh', 'Ratlam', 'Rewa', 'Sagar', 'Satna',
      'Sehore', 'Seoni', 'Shahdol', 'Shajapur', 'Sheopur', 'Shivpuri', 'Sidhi', 'Singrauli',
      'Tikamgarh', 'Ujjain', 'Umaria', 'Vidisha',
    ],
  },
  {
    name: 'Maharashtra',
    nameHi: 'महाराष्ट्र',
    districts: [
      'Ahmednagar', 'Akola', 'Amravati', 'Aurangabad', 'Beed', 'Bhandara', 'Buldhana',
      'Chandrapur', 'Dhule', 'Gadchiroli', 'Gondia', 'Hingoli', 'Jalgaon', 'Jalna',
      'Kolhapur', 'Latur', 'Mumbai', 'Mumbai Suburban', 'Nagpur', 'Nanded', 'Nandurbar',
      'Nashik', 'Osmanabad', 'Palghar', 'Parbhani', 'Pune', 'Raigad', 'Ratnagiri', 'Sangli',
      'Satara', 'Sindhudurg', 'Solapur', 'Thane', 'Wardha', 'Washim', 'Yavatmal',
    ],
  },
  {
    name: 'Gujarat',
    nameHi: 'गुजरात',
    districts: [
      'Ahmedabad', 'Amreli', 'Anand', 'Aravalli', 'Banaskantha', 'Bharuch', 'Bhavnagar',
      'Botad', 'Chhota Udaipur', 'Dahod', 'Dang', 'Devbhoomi Dwarka', 'Gandhinagar',
      'Gir Somnath', 'Jamnagar', 'Junagadh', 'Kheda', 'Kutch', 'Mahisagar', 'Mehsana',
      'Morbi', 'Narmada', 'Navsari', 'Panchmahal', 'Patan', 'Porbandar', 'Rajkot',
      'Sabarkantha', 'Surat', 'Surendranagar', 'Tapi', 'Vadodara', 'Valsad',
    ],
  },
  {
    name: 'Haryana',
    nameHi: 'हरियाणा',
    districts: [
      'Ambala', 'Bhiwani', 'Charkhi Dadri', 'Faridabad', 'Fatehabad', 'Gurugram', 'Hisar',
      'Jhajjar', 'Jind', 'Kaithal', 'Karnal', 'Kurukshetra', 'Mahendragarh', 'Nuh', 'Palwal',
      'Panchkula', 'Panipat', 'Rewari', 'Rohtak', 'Sirsa', 'Sonipat', 'Yamunanagar',
    ],
  },
  {
    name: 'Punjab',
    nameHi: 'पंजाब',
    districts: [
      'Amritsar', 'Barnala', 'Bathinda', 'Faridkot', 'Fatehgarh Sahib', 'Fazilka', 'Ferozepur',
      'Gurdaspur', 'Hoshiarpur', 'Jalandhar', 'Kapurthala', 'Ludhiana', 'Malerkotla', 'Mansa',
      'Moga', 'Mohali', 'Muktsar', 'Pathankot', 'Patiala', 'Rupnagar', 'Sangrur',
      'Shaheed Bhagat Singh Nagar', 'Tarn Taran',
    ],
  },
  {
    name: 'West Bengal',
    nameHi: 'पश्चिम बंगाल',
    districts: [
      'Alipurduar', 'Bankura', 'Birbhum', 'Cooch Behar', 'Dakshin Dinajpur', 'Darjeeling',
      'Hooghly', 'Howrah', 'Jalpaiguri', 'Jhargram', 'Kalimpong', 'Kolkata', 'Malda',
      'Murshidabad', 'Nadia', 'North 24 Parganas', 'Paschim Bardhaman', 'Paschim Medinipur',
      'Purba Bardhaman', 'Purba Medinipur', 'Purulia', 'South 24 Parganas', 'Uttar Dinajpur',
    ],
  },
  {
    name: 'Jharkhand',
    nameHi: 'झारखंड',
    districts: [
      'Bokaro', 'Chatra', 'Deoghar', 'Dhanbad', 'Dumka', 'East Singhbhum', 'Garhwa', 'Giridih',
      'Godda', 'Gumla', 'Hazaribagh', 'Jamtara', 'Khunti', 'Koderma', 'Latehar', 'Lohardaga',
      'Pakur', 'Palamu', 'Ramgarh', 'Ranchi', 'Sahibganj', 'Seraikela Kharsawan', 'Simdega',
      'West Singhbhum',
    ],
  },
  {
    name: 'Chhattisgarh',
    nameHi: 'छत्तीसगढ़',
    districts: [
      'Balod', 'Baloda Bazar', 'Balrampur', 'Bastar', 'Bemetara', 'Bijapur', 'Bilaspur',
      'Dantewada', 'Dhamtari', 'Durg', 'Gariaband', 'Gaurela Pendra Marwahi', 'Janjgir Champa',
      'Jashpur', 'Kabirdham', 'Kanker', 'Kondagaon', 'Korba', 'Koriya', 'Mahasamund',
      'Mungeli', 'Narayanpur', 'Raigarh', 'Raipur', 'Rajnandgaon', 'Sukma', 'Surajpur',
      'Surguja',
    ],
  },
  {
    name: 'Odisha',
    nameHi: 'ओडिशा',
    districts: [
      'Angul', 'Balangir', 'Balasore', 'Bargarh', 'Bhadrak', 'Boudh', 'Cuttack', 'Deogarh',
      'Dhenkanal', 'Gajapati', 'Ganjam', 'Jagatsinghpur', 'Jajpur', 'Jharsuguda', 'Kalahandi',
      'Kandhamal', 'Kendrapara', 'Kendujhar', 'Khordha', 'Koraput', 'Malkangiri', 'Mayurbhanj',
      'Nabarangpur', 'Nayagarh', 'Nuapada', 'Puri', 'Rayagada', 'Sambalpur', 'Subarnapur',
      'Sundargarh',
    ],
  },
  {
    name: 'Karnataka',
    nameHi: 'कर्नाटक',
    districts: [
      'Bagalkot', 'Ballari', 'Belagavi', 'Bengaluru Rural', 'Bengaluru Urban', 'Bidar',
      'Chamarajanagar', 'Chikkaballapur', 'Chikkamagaluru', 'Chitradurga', 'Dakshina Kannada',
      'Davanagere', 'Dharwad', 'Gadag', 'Hassan', 'Haveri', 'Kalaburagi', 'Kodagu', 'Kolar',
      'Koppal', 'Mandya', 'Mysuru', 'Raichur', 'Ramanagara', 'Shivamogga', 'Tumakuru', 'Udupi',
      'Uttara Kannada', 'Vijayanagara', 'Vijayapura', 'Yadgir',
    ],
  },
  {
    name: 'Tamil Nadu',
    nameHi: 'तमिलनाडु',
    districts: [
      'Ariyalur', 'Chengalpattu', 'Chennai', 'Coimbatore', 'Cuddalore', 'Dharmapuri',
      'Dindigul', 'Erode', 'Kallakurichi', 'Kancheepuram', 'Kanniyakumari', 'Karur',
      'Krishnagiri', 'Madurai', 'Mayiladuthurai', 'Nagapattinam', 'Namakkal', 'Nilgiris',
      'Perambalur', 'Pudukkottai', 'Ramanathapuram', 'Ranipet', 'Salem', 'Sivaganga',
      'Tenkasi', 'Thanjavur', 'Theni', 'Thoothukudi', 'Tiruchirappalli', 'Tirunelveli',
      'Tirupathur', 'Tiruppur', 'Tiruvallur', 'Tiruvannamalai', 'Tiruvarur', 'Vellore',
      'Viluppuram', 'Virudhunagar',
    ],
  },
  {
    name: 'Telangana',
    nameHi: 'तेलंगाना',
    districts: [
      'Adilabad', 'Bhadradri Kothagudem', 'Hanumakonda', 'Hyderabad', 'Jagtial', 'Jangaon',
      'Jayashankar Bhupalpally', 'Jogulamba Gadwal', 'Kamareddy', 'Karimnagar', 'Khammam',
      'Komaram Bheem', 'Mahabubabad', 'Mahabubnagar', 'Mancherial', 'Medak', 'Medchal Malkajgiri',
      'Mulugu', 'Nagarkurnool', 'Nalgonda', 'Narayanpet', 'Nirmal', 'Nizamabad', 'Peddapalli',
      'Rajanna Sircilla', 'Rangareddy', 'Sangareddy', 'Siddipet', 'Suryapet', 'Vikarabad',
      'Wanaparthy', 'Warangal', 'Yadadri Bhuvanagiri',
    ],
  },
  {
    name: 'Andhra Pradesh',
    nameHi: 'आंध्र प्रदेश',
    districts: [
      'Alluri Sitharama Raju', 'Anakapalli', 'Ananthapuramu', 'Annamayya', 'Bapatla',
      'Chittoor', 'Dr. B.R. Ambedkar Konaseema', 'East Godavari', 'Eluru', 'Guntur',
      'Kakinada', 'Krishna', 'Kurnool', 'Nandyal', 'NTR', 'Palnadu', 'Parvathipuram Manyam',
      'Prakasam', 'Sri Potti Sriramulu Nellore', 'Sri Sathya Sai', 'Srikakulam', 'Tirupati',
      'Visakhapatnam', 'Vizianagaram', 'West Godavari', 'YSR Kadapa',
    ],
  },
  {
    name: 'Kerala',
    nameHi: 'केरल',
    districts: [
      'Alappuzha', 'Ernakulam', 'Idukki', 'Kannur', 'Kasaragod', 'Kollam', 'Kottayam',
      'Kozhikode', 'Malappuram', 'Palakkad', 'Pathanamthitta', 'Thiruvananthapuram',
      'Thrissur', 'Wayanad',
    ],
  },
  {
    name: 'Assam',
    nameHi: 'असम',
    districts: [
      'Baksa', 'Barpeta', 'Biswanath', 'Bongaigaon', 'Cachar', 'Charaideo', 'Chirang',
      'Darrang', 'Dhemaji', 'Dhubri', 'Dibrugarh', 'Dima Hasao', 'Goalpara', 'Golaghat',
      'Hailakandi', 'Hojai', 'Jorhat', 'Kamrup', 'Kamrup Metropolitan', 'Karbi Anglong',
      'Karimganj', 'Kokrajhar', 'Lakhimpur', 'Majuli', 'Morigaon', 'Nagaon', 'Nalbari',
      'Sivasagar', 'Sonitpur', 'South Salmara-Mankachar', 'Tinsukia', 'Udalguri',
      'West Karbi Anglong',
    ],
  },
  {
    name: 'Himachal Pradesh',
    nameHi: 'हिमाचल प्रदेश',
    districts: [
      'Bilaspur', 'Chamba', 'Hamirpur', 'Kangra', 'Kinnaur', 'Kullu', 'Lahaul and Spiti',
      'Mandi', 'Shimla', 'Sirmaur', 'Solan', 'Una',
    ],
  },
  {
    name: 'Jammu and Kashmir',
    nameHi: 'जम्मू और कश्मीर',
    districts: [
      'Anantnag', 'Bandipora', 'Baramulla', 'Budgam', 'Doda', 'Ganderbal', 'Jammu', 'Kathua',
      'Kishtwar', 'Kulgam', 'Kupwara', 'Poonch', 'Pulwama', 'Rajouri', 'Ramban', 'Reasi',
      'Samba', 'Shopian', 'Srinagar', 'Udhampur',
    ],
  },
  { name: 'Arunachal Pradesh', nameHi: 'अरुणाचल प्रदेश', districts: ['Itanagar', 'Tawang', 'Pasighat', 'Ziro'] },
  { name: 'Chandigarh', nameHi: 'चंडीगढ़', districts: ['Chandigarh'] },
  { name: 'Goa', nameHi: 'गोवा', districts: ['North Goa', 'South Goa'] },
  { name: 'Ladakh', nameHi: 'लद्दाख', districts: ['Kargil', 'Leh'] },
  { name: 'Manipur', nameHi: 'मणिपुर', districts: ['Bishnupur', 'Churachandpur', 'Imphal East', 'Imphal West', 'Thoubal'] },
  { name: 'Meghalaya', nameHi: 'मेघालय', districts: ['East Khasi Hills', 'Jaintia Hills', 'Ri Bhoi', 'West Garo Hills'] },
  { name: 'Mizoram', nameHi: 'मिजोरम', districts: ['Aizawl', 'Champhai', 'Lunglei'] },
  { name: 'Nagaland', nameHi: 'नागालैंड', districts: ['Dimapur', 'Kohima', 'Mokokchung'] },
  { name: 'Puducherry', nameHi: 'पुदुचेरी', districts: ['Karaikal', 'Mahe', 'Puducherry', 'Yanam'] },
  { name: 'Sikkim', nameHi: 'सिक्किम', districts: ['Gangtok', 'Gyalshing', 'Mangan', 'Namchi'] },
  { name: 'Tripura', nameHi: 'त्रिपुरा', districts: ['Dhalai', 'Gomati', 'North Tripura', 'South Tripura', 'West Tripura'] },
  { name: 'Andaman and Nicobar Islands', nameHi: 'अंडमान और निकोबार द्वीप समूह', districts: ['Nicobar', 'North and Middle Andaman', 'South Andaman'] },
  { name: 'Dadra and Nagar Haveli and Daman and Diu', nameHi: 'दादरा और नगर हवेली और दमन और दीव', districts: ['Dadra and Nagar Haveli', 'Daman', 'Diu'] },
  { name: 'Lakshadweep', nameHi: 'लक्षद्वीप', districts: ['Lakshadweep'] },
];

export function resolveCanonicalStateEntry(stateName?: string): IndianStateEntry | null {
  const norm = normalizeStateName(stateName);
  if (!norm) return null;
  return (
    INDIAN_STATES_AND_UTS.find(
      (s) =>
        normalizeStateName(s.name) === norm ||
        s.name.toLowerCase() === String(stateName || '').trim().toLowerCase() ||
        s.nameHi === String(stateName || '').trim()
    ) || null
  );
}

export function getDistrictsForState(stateName?: string): string[] {
  const entry = resolveCanonicalStateEntry(stateName);
  if (entry) return entry.districts;
  // If no state chosen yet, return all districts sorted alphabetically
  return Array.from(
    new Set(INDIAN_STATES_AND_UTS.flatMap((s) => s.districts))
  ).sort((a, b) => a.localeCompare(b));
}

export function resolveCanonicalDistrictDisplay(
  districtInput?: string,
  stateInput?: string
): string {
  const raw = String(districtInput || '').trim();
  if (!raw) return '';
  const stateDistricts = getDistrictsForState(stateInput);
  const normInput = normalizeDistrictName(raw);
  const exactInState = stateDistricts.find(
    (d) => d.toLowerCase() === raw.toLowerCase() || normalizeDistrictName(d) === normInput
  );
  if (exactInState) return exactInState;

  if (!stateInput) {
    const inferredState = inferStateForDistrict(raw);
    if (inferredState) {
      const inferredList = getDistrictsForState(inferredState);
      const match = inferredList.find((d) => normalizeDistrictName(d) === normInput);
      if (match) return match;
    }
  }
  return raw;
}
