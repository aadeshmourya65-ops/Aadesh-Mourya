export const MAX_PRODUCT_PHOTOS = 12;

export type VariantDimensionKey =
  | 'color'
  | 'size'
  | 'ram'
  | 'storage'
  | 'material'
  | 'weight';

export interface PhotoshootShotRecipe {
  angleKey: string;
  label: string;
  labelHi: string;
  subtitle: string;
  cropMode:
    | 'white-studio'
    | 'catalog-portrait'
    | 'detail-macro'
    | 'daylight-boost'
    | 'subject-square'
    | 'extra-angle';
  aspectRatio: '1:1' | '4:5';
  requiresExtraPhoto?: boolean;
}

export interface ProductSpecificationItem {
  label: string;
  value: string;
  confirmed?: boolean;
}

export interface UniversalCategoryTemplate {
  id: string;
  label: string;
  aliases: string[];
  recommendedUnits: string[];
  defaultUnit: string;
  specFields: string[];
  variantDimensions: VariantDimensionKey[];
  shotPlans: PhotoshootShotRecipe[];
  studioBackdropHex: string;
  visionFocus: string;
  missingAngleHint: string;
}

export const UNIVERSAL_CATEGORY_TEMPLATES: UniversalCategoryTemplate[] = [
  {
    id: 'womens_clothing',
    label: "Women's Clothing",
    aliases: [
      "women's clothing",
      'womens clothing',
      'women wear',
      'ladies wear',
      'salwar suit',
      'kurti',
      'saree',
      'lehenga',
      'dupatta',
      'ethnic wear',
    ],
    recommendedUnits: ['Piece', 'Set', 'Meter'],
    defaultUnit: 'Piece',
    specFields: ['Subcategory', 'Colour', 'Fabric / Material', 'Size', 'Work / Pattern'],
    variantDimensions: ['color', 'size', 'material'],
    studioBackdropHex: '#F9F8FA',
    shotPlans: [
      {
        angleKey: 'studio-front',
        label: 'Clean Studio Front',
        labelHi: 'साफ़ स्टूडियो फ्रंट',
        subtitle: 'Centered on crisp boutique white backdrop',
        cropMode: 'white-studio',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'catalog-lookbook',
        label: 'Catalog Look View',
        labelHi: 'कैटलॉग लुक व्यू',
        subtitle: '4:5 full-length fashion catalog framing',
        cropMode: 'catalog-portrait',
        aspectRatio: '4:5',
      },
      {
        angleKey: 'embroidery-closeup',
        label: 'Embroidery & Fabric Close-Up',
        labelHi: 'कढ़ाई और कपड़े का क्लोज़-अप',
        subtitle: 'Macro zoom preserving exact weave & border',
        cropMode: 'detail-macro',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'true-color-daylight',
        label: 'True-Color Daylight',
        labelHi: 'असली रंग और रोशनी',
        subtitle: 'Balanced lighting preserving true dye shades',
        cropMode: 'daylight-boost',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'compact-square-grid',
        label: 'Marketplace Hero Card',
        labelHi: 'प्रोडक्ट कार्ड हीरो व्यू',
        subtitle: 'Crisp high-contrast square listing view',
        cropMode: 'subject-square',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'back-or-dupatta',
        label: 'Back / Side Drape View',
        labelHi: 'बैक / दुपट्टा व्यू',
        subtitle: 'Uses your 2nd uploaded photo (or side crop)',
        cropMode: 'extra-angle',
        aspectRatio: '4:5',
        requiresExtraPhoto: true,
      },
    ],
    visionFocus:
      'Identify Women Clothing Subcategory (Salwar Suit, Kurti, Saree, Lehenga, Gown, Top), exact primary Colour, Fabric/Material ONLY if clearly discernible or tagged (e.g. Cotton, Silk, Georgette, Rayon), Work/Pattern (Embroidery, Zari, Printed, Solid), and Size ONLY if a tag is readable.',
    missingAngleHint:
      'For Women Clothing, upload a close-up of the dupatta/back or fabric care tag if you want a separate back-angle photo without guessing.',
  },
  {
    id: 'mens_clothing',
    label: "Men's Clothing",
    aliases: [
      "men's clothing",
      'mens clothing',
      'men wear',
      'shirt',
      't-shirt',
      'tshirt',
      'kurta',
      'jeans',
      'trouser',
    ],
    recommendedUnits: ['Piece', 'Set', 'Pair'],
    defaultUnit: 'Piece',
    specFields: ['Subcategory', 'Brand', 'Colour', 'Fabric / Material', 'Size', 'Fit / Pattern'],
    variantDimensions: ['color', 'size', 'material'],
    studioBackdropHex: '#F7F9FC',
    shotPlans: [
      {
        angleKey: 'studio-front',
        label: 'Clean Studio Front',
        labelHi: 'स्टूडियो फ्रंट लुक',
        subtitle: 'Crisp isolated studio white presentation',
        cropMode: 'white-studio',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'catalog-showcase',
        label: 'Catalog Presentation',
        labelHi: 'कैटलॉग प्रेज़ेंटेशन',
        subtitle: '4:5 vertical retail garment showcase',
        cropMode: 'catalog-portrait',
        aspectRatio: '4:5',
      },
      {
        angleKey: 'fabric-collar-macro',
        label: 'Collar & Fabric Detail',
        labelHi: 'कॉलर और फैब्रिक डिटेल',
        subtitle: 'Sharp close-up of stitching, weave & buttons',
        cropMode: 'detail-macro',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'daylight-studio',
        label: 'Studio Daylight Tone',
        labelHi: 'नेचुरल डेलाइट टोन',
        subtitle: 'Shadow-corrected lighting for true colour',
        cropMode: 'daylight-boost',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'marketplace-square',
        label: 'Square Listing Shot',
        labelHi: 'लिस्टिंग स्क्वायर व्यू',
        subtitle: 'Fast-loading square product frame',
        cropMode: 'subject-square',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'back-fit-view',
        label: 'Back / Tag View',
        labelHi: 'बैक और टैग व्यू',
        subtitle: 'Uses your 2nd uploaded photo (back or label)',
        cropMode: 'extra-angle',
        aspectRatio: '4:5',
        requiresExtraPhoto: true,
      },
    ],
    visionFocus:
      'Identify Men Clothing Subcategory (Formal Shirt, Casual Shirt, T-Shirt, Kurta, Jeans, Trouser), Brand if logo/tag visible, exact Colour, Fabric if visible/tagged (Cotton, Denim, Linen), Fit/Pattern (Solid, Check, Striped), and Size ONLY if tag is legible.',
    missingAngleHint:
      'Upload a photo of the back side or collar size tag if available so customers see both front and back accurately.',
  },
  {
    id: 'clothing',
    label: 'Clothing',
    aliases: ['clothing', 'fashion & clothing', 'garments', 'apparel', 'kids wear', 'fashion'],
    recommendedUnits: ['Piece', 'Set', 'Pair', 'Meter'],
    defaultUnit: 'Piece',
    specFields: ['Subcategory', 'Colour', 'Fabric / Material', 'Size', 'Design'],
    variantDimensions: ['color', 'size', 'material'],
    studioBackdropHex: '#F8FAFC',
    shotPlans: [
      {
        angleKey: 'studio-front',
        label: 'Clean Studio Front',
        labelHi: 'साफ़ स्टूडियो फ्रंट',
        subtitle: 'Isolated studio white background',
        cropMode: 'white-studio',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'catalog-showcase',
        label: 'Catalog Look View',
        labelHi: 'कैटलॉग व्यू',
        subtitle: '4:5 boutique fashion frame',
        cropMode: 'catalog-portrait',
        aspectRatio: '4:5',
      },
      {
        angleKey: 'fabric-macro',
        label: 'Fabric & Pattern Close-Up',
        labelHi: 'कपड़ा और डिज़ाइन क्लोज़-अप',
        subtitle: 'Macro focus on print, weave & stitching',
        cropMode: 'detail-macro',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'daylight-boost',
        label: 'Bright Studio Lighting',
        labelHi: 'ब्राइट स्टूडियो लाइटिंग',
        subtitle: 'Enhanced clarity keeping true shade',
        cropMode: 'daylight-boost',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'square-hero',
        label: 'Square Listing View',
        labelHi: 'स्क्वायर लिस्टिंग व्यू',
        subtitle: 'Centered e-commerce product tile',
        cropMode: 'subject-square',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'back-angle',
        label: 'Back / Side Detail',
        labelHi: 'बैक / साइड व्यू',
        subtitle: 'Uses your 2nd uploaded photo when added',
        cropMode: 'extra-angle',
        aspectRatio: '4:5',
        requiresExtraPhoto: true,
      },
    ],
    visionFocus:
      'Identify Clothing Type (Shirt, Kurti, Saree, Suit, Jeans, T-Shirt, Kids Wear), primary Colour, Fabric ONLY if clearly identifiable/tagged (otherwise mark for confirmation), Size ONLY if tag is readable, and Design/Pattern.',
    missingAngleHint:
      'Add a photo of the back view or size/wash-care label to display complete garment details.',
  },
  {
    id: 'footwear',
    label: 'Footwear',
    aliases: ['footwear', 'shoes', 'shoes & footwear', 'sports shoes', 'formal shoes', 'sandals & slippers', 'slippers', 'sneakers'],
    recommendedUnits: ['Pair', 'Box'],
    defaultUnit: 'Pair',
    specFields: ['Subcategory', 'Brand', 'Colour', 'Upper Material', 'Size (UK/IND)'],
    variantDimensions: ['color', 'size', 'material'],
    studioBackdropHex: '#F8FAFC',
    shotPlans: [
      {
        angleKey: 'studio-side',
        label: 'Clean Side Profile',
        labelHi: 'साफ़ साइड प्रोफ़ाइल',
        subtitle: 'Crisp Amazon-style white studio angle',
        cropMode: 'white-studio',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'catalog-hero',
        label: 'Catalog Showcase',
        labelHi: 'कैटलॉग शोकेस',
        subtitle: 'Dynamic studio floor presentation',
        cropMode: 'catalog-portrait',
        aspectRatio: '4:5',
      },
      {
        angleKey: 'upper-stitch-macro',
        label: 'Upper & Stitch Close-Up',
        labelHi: 'डिज़ाइन और मटेरियल ज़ूम',
        subtitle: 'Close-up of mesh, leather & logo details',
        cropMode: 'detail-macro',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'daylight-clarity',
        label: 'Studio Clarity Boost',
        labelHi: 'एचडी स्टूडियो क्लैरिटी',
        subtitle: 'Balanced lighting with zero colour shift',
        cropMode: 'daylight-boost',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'square-pair',
        label: 'Front Listing View',
        labelHi: 'फ्रंट लिस्टिंग व्यू',
        subtitle: 'Centered square marketplace thumbnail',
        cropMode: 'subject-square',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'sole-or-back',
        label: 'Sole / Back Heel View',
        labelHi: 'सोल और हील व्यू',
        subtitle: 'Upload a bottom sole or heel photo for accuracy',
        cropMode: 'extra-angle',
        aspectRatio: '1:1',
        requiresExtraPhoto: true,
      },
    ],
    visionFocus:
      'Identify Footwear Type (Running Shoes, Sneakers, Formal Shoes, Sandals, Slippers, Loafers), Brand if visible on shoe/box, exact Colour, Upper Material (Mesh, Leather, Synthetic, Rubber), and Size ONLY if sole/label number is clearly visible.',
    missingAngleHint:
      'Upload a photo of the shoe sole and inner size tag so buyers see real grip tread and exact UK/IND sizes without guessing.',
  },
  {
    id: 'mobile',
    label: 'Mobile Phones',
    aliases: ['mobile phones', 'mobile', 'mobile & accessories', 'mobile & electronics', 'smartphone', 'smartphones', 'phone'],
    recommendedUnits: ['Piece', 'Box', 'Set'],
    defaultUnit: 'Piece',
    specFields: ['Brand', 'Model Number', 'RAM', 'Storage', 'Colour', 'Display', 'Camera', 'Battery'],
    variantDimensions: ['ram', 'storage', 'color'],
    studioBackdropHex: '#FFFFFF',
    shotPlans: [
      {
        angleKey: 'studio-front',
        label: 'Clean Studio Front',
        labelHi: 'साफ़ स्टूडियो फ्रंट',
        subtitle: 'Pure white studio e-commerce backdrop',
        cropMode: 'white-studio',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'camera-module-macro',
        label: 'Camera & Body Detail',
        labelHi: 'कैमरा और बॉडी क्लोज़-अप',
        subtitle: 'Zoom on camera lenses, bezel & branding',
        cropMode: 'detail-macro',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'catalog-showcase',
        label: 'Pro Catalog Frame',
        labelHi: 'प्रो कैटलॉग फ्रेम',
        subtitle: 'Vertical product highlight presentation',
        cropMode: 'catalog-portrait',
        aspectRatio: '4:5',
      },
      {
        angleKey: 'glare-free-daylight',
        label: 'Glare-Balanced View',
        labelHi: 'साफ़ रोशनी व्यू',
        subtitle: 'Enhanced screen & finish sharpness',
        cropMode: 'daylight-boost',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'square-listing',
        label: 'Square Listing Card',
        labelHi: 'स्क्वायर प्रोडक्ट कार्ड',
        subtitle: 'Clean centered grid thumbnail',
        cropMode: 'subject-square',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'back-or-box-specs',
        label: 'Back / Box Spec Sticker',
        labelHi: 'बैक / बॉक्स स्टिकर व्यू',
        subtitle: 'Upload back side or box IMEI/RAM sticker photo',
        cropMode: 'extra-angle',
        aspectRatio: '1:1',
        requiresExtraPhoto: true,
      },
    ],
    visionFocus:
      'Extract exact phone Brand and Model printed on box/back if clearly legible, plus RAM, Storage, Processor, Battery, Camera, and Display ONLY if clearly printed on box/label or unambiguously verified from exact visible model text. NEVER guess RAM/Storage or processor specs if obscured.',
    missingAngleHint:
      'If back view, box spec sticker, or exact RAM/Storage is not visible in Photo 1, upload a photo of the phone back or retail box label, or confirm specs below.',
  },
  {
    id: 'electronics',
    label: 'Electronics',
    aliases: ['electronics', 'electronics & electrical', 'home appliances', 'appliances', 'gadget', 'electrical'],
    recommendedUnits: ['Piece', 'Box', 'Set', 'Pair', 'Meter'],
    defaultUnit: 'Piece',
    specFields: ['Brand', 'Model', 'Product Type', 'Power / Capacity', 'Features', 'Colour'],
    variantDimensions: ['color', 'size', 'ram', 'storage'],
    studioBackdropHex: '#FFFFFF',
    shotPlans: [
      {
        angleKey: 'studio-front',
        label: 'Studio White Front',
        labelHi: 'स्टूडियो व्हाइट फ्रंट',
        subtitle: 'Clean isolated background',
        cropMode: 'white-studio',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'label-ports-macro',
        label: 'Controls & Ports Close-Up',
        labelHi: 'बटन व पोर्ट्स क्लोज़-अप',
        subtitle: 'Zoom on specs label, ports & finish',
        cropMode: 'detail-macro',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'catalog-frame',
        label: 'Catalog Presentation',
        labelHi: 'कैटलॉग प्रेज़ेंटेशन',
        subtitle: 'Crisp 4:5 retail feature shot',
        cropMode: 'catalog-portrait',
        aspectRatio: '4:5',
      },
      {
        angleKey: 'sharp-daylight',
        label: 'Studio Sharpness Boost',
        labelHi: 'शार्प स्टूडियो लाइट',
        subtitle: 'Balanced highlights and shadows',
        cropMode: 'daylight-boost',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'square-hero',
        label: 'Square Listing View',
        labelHi: 'स्क्वायर लिस्टिंग व्यू',
        subtitle: 'Fast mobile grid card shot',
        cropMode: 'subject-square',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'back-ports-angle',
        label: 'Back / Side / Box View',
        labelHi: 'बैक / बॉक्स व्यू',
        subtitle: 'Uses your 2nd uploaded photo (ports/spec plate)',
        cropMode: 'extra-angle',
        aspectRatio: '1:1',
        requiresExtraPhoto: true,
      },
    ],
    visionFocus:
      'Extract visible Brand, Model number, Product Type, key functional Features, technical Specifications (wattage/capacity/voltage), and Colour. Never fabricate wattage or model numbers if blurred.',
    missingAngleHint:
      'Upload a close-up of the rating plate or retail box specs if model number or wattage is not readable.',
  },
  {
    id: 'furniture',
    label: 'Furniture',
    aliases: ['furniture', 'sofa', 'beds & mattresses', 'tables & desks', 'wardrobes', 'woodwork', 'chair'],
    recommendedUnits: ['Piece', 'Set'],
    defaultUnit: 'Piece',
    specFields: ['Subcategory', 'Material', 'Colour / Finish', 'Dimensions', 'Seating / Capacity'],
    variantDimensions: ['color', 'material', 'size'],
    studioBackdropHex: '#FAF8F5',
    shotPlans: [
      {
        angleKey: 'studio-clean',
        label: 'Clean Studio Showcase',
        labelHi: 'स्टूडियो शोकेस व्यू',
        subtitle: 'Clutter-free showroom backdrop',
        cropMode: 'white-studio',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'room-catalog',
        label: 'Showroom Frame',
        labelHi: 'शोरूम कैटलॉग फ्रेम',
        subtitle: '4:5 warm studio room presentation',
        cropMode: 'catalog-portrait',
        aspectRatio: '4:5',
      },
      {
        angleKey: 'grain-upholstery-macro',
        label: 'Wood & Fabric Texture',
        labelHi: 'मटेरियल व फिनिश ज़ूम',
        subtitle: 'Close-up of grain, cushion & joints',
        cropMode: 'detail-macro',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'natural-light',
        label: 'Natural Daylight Tone',
        labelHi: 'नेचुरल डेलाइट व्यू',
        subtitle: 'True wood/fabric shade enhancement',
        cropMode: 'daylight-boost',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'square-card',
        label: 'Square Catalog Shot',
        labelHi: 'स्क्वायर कैटलॉग कार्ड',
        subtitle: 'Balanced marketplace preview',
        cropMode: 'subject-square',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'side-or-back',
        label: 'Side / Joinery Angle',
        labelHi: 'साइड / दूसरा एंगल',
        subtitle: 'Uses your 2nd uploaded angle when provided',
        cropMode: 'extra-angle',
        aspectRatio: '4:5',
        requiresExtraPhoto: true,
      },
    ],
    visionFocus:
      'Identify Furniture Type (Chair, Sofa, Bed, Table, Wardrobe, Rack), Material (Solid Wood, Engineered Wood, Metal, Plastic, Fabric), Dimensions ONLY if labelled (never guess exact inches/feet), and Colour/Finish.',
    missingAngleHint:
      'Upload a side angle or confirm exact dimensions (L × W × H) manually below.',
  },
  {
    id: 'grocery',
    label: 'Grocery',
    aliases: ['grocery', 'grocery & fmcg', 'fmcg', 'kirana', 'grains & flours', 'cooking oil', 'spices', 'snacks', 'household', 'staples'],
    recommendedUnits: ['Packet', 'Kg', '500g', '250g', 'Litre', 'Bottle', 'Box', 'Piece'],
    defaultUnit: 'Packet',
    specFields: ['Brand', 'Subcategory', 'Net Weight / Pack', 'Flavour / Variety', 'Packaging'],
    variantDimensions: ['weight', 'size'],
    studioBackdropHex: '#FFFFFF',
    shotPlans: [
      {
        angleKey: 'packet-white-front',
        label: 'Clean White Packet Front',
        labelHi: 'साफ़ व्हाइट पैकेट फ्रंट',
        subtitle: 'Zero packaging alteration · crisp white bg',
        cropMode: 'white-studio',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'brand-seal-macro',
        label: 'Brand & Weight Label Macro',
        labelHi: 'ब्रांड और वज़न लेबल ज़ूम',
        subtitle: 'Sharp close-up of net weight & seal',
        cropMode: 'detail-macro',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'shelf-catalog',
        label: 'Retail Shelf View',
        labelHi: 'रिटेल शेल्फ़ व्यू',
        subtitle: 'Tall 4:5 packet showcase',
        cropMode: 'catalog-portrait',
        aspectRatio: '4:5',
      },
      {
        angleKey: 'crisp-daylight',
        label: 'Label Clarity Boost',
        labelHi: 'लेबल क्लैरिटी बूस्ट',
        subtitle: 'High-readability text lighting',
        cropMode: 'daylight-boost',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'square-card',
        label: 'Fast Grid Thumbnail',
        labelHi: 'फास्ट लिस्टिंग कार्ड',
        subtitle: 'Compact WebP grocery card',
        cropMode: 'subject-square',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'back-ingredients',
        label: 'Back Ingredients / Nutrition',
        labelHi: 'बैक सामग्री / न्यूट्रिशन लेबल',
        subtitle: 'Upload back label photo so ingredients stay genuine',
        cropMode: 'extra-angle',
        aspectRatio: '1:1',
        requiresExtraPhoto: true,
      },
    ],
    visionFocus:
      'Identify Grocery Brand, Product Type, Net Weight/Volume strictly if printed on package label, Flavour/Variety, and Packaging format. Preserve exact packet branding.',
    missingAngleHint:
      'Upload the back packet photo if buyers should inspect nutrition facts or FSSAI/weight details.',
  },
  {
    id: 'cement',
    label: 'Cement',
    aliases: ['cement', 'opc cement', 'ppc cement', 'psc cement'],
    recommendedUnits: ['Bag', 'Ton', 'Kg'],
    defaultUnit: 'Bag',
    specFields: ['Brand', 'Bag Weight', 'Cement Type', 'Grade', 'Packaging'],
    variantDimensions: ['weight', 'material'],
    studioBackdropHex: '#F8FAFC',
    shotPlans: [
      {
        angleKey: 'studio-bag',
        label: 'Clean Studio Pack',
        labelHi: 'साफ़ स्टूडियो बैग फ्रंट',
        subtitle: 'Crisp isolated bag presentation',
        cropMode: 'white-studio',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'grade-label-macro',
        label: 'Brand & Grade Stamp',
        labelHi: 'ब्रांड और ग्रेड क्लोज़-अप',
        subtitle: 'Zoom on ISI mark, grade & net weight',
        cropMode: 'detail-macro',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'catalog-tall',
        label: 'Catalog Bag View',
        labelHi: 'कैटलॉग बैग व्यू',
        subtitle: 'Vertical 4:5 full sack showcase',
        cropMode: 'catalog-portrait',
        aspectRatio: '4:5',
      },
      {
        angleKey: 'daylight-contrast',
        label: 'Clear Print Lighting',
        labelHi: 'क्लियर प्रिंट लाइटिंग',
        subtitle: 'Enhanced bag print readability',
        cropMode: 'daylight-boost',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'square-card',
        label: 'Square Catalog Tile',
        labelHi: 'स्क्वायर लिस्टिंग कार्ड',
        subtitle: 'Instant-load mobile grid shot',
        cropMode: 'subject-square',
        aspectRatio: '1:1',
      },
    ],
    visionFocus:
      'Identify Brand (e.g. UltraTech, ACC, Ambuja), Bag Weight only if printed (e.g. 50 Kg), Cement Type (OPC / PPC / PSC / White Cement), Grade (e.g. 43 / 53 Grade), and Packaging.',
    missingAngleHint: 'Upload back side or batch/grade stamp if printed weight or grade is unclear.',
  },
  {
    id: 'steel',
    label: 'Steel',
    aliases: ['steel', 'tmt', 'tmt bar', 'iron rod', 'sariya', 'rebar', 'structural steel'],
    recommendedUnits: ['Kg', 'Ton', 'Piece', 'Bundle'],
    defaultUnit: 'Kg',
    specFields: ['Brand', 'Bar Diameter', 'Grade', 'Length / Packaging'],
    variantDimensions: ['size', 'weight', 'material'],
    studioBackdropHex: '#F8FAFC',
    shotPlans: [
      {
        angleKey: 'studio-front',
        label: 'Clean Studio View',
        labelHi: 'साफ़ स्टूडियो व्यू',
        subtitle: 'Sharp metallic clarity on white',
        cropMode: 'white-studio',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'rib-stamp-macro',
        label: 'Ribs & Grade Stamp',
        labelHi: 'रिब्स और ग्रेड मुहर ज़ूम',
        subtitle: 'Close-up on embossed Fe grade & brand',
        cropMode: 'detail-macro',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'catalog-bundle',
        label: 'Bundle Catalog Shot',
        labelHi: 'बंडल कैटलॉग शॉट',
        subtitle: '4:5 showroom presentation',
        cropMode: 'catalog-portrait',
        aspectRatio: '4:5',
      },
      {
        angleKey: 'daylight-steel',
        label: 'Daylight Finish Boost',
        labelHi: 'डेलाइट फिनिश बूस्ट',
        subtitle: 'True metallic surface detail',
        cropMode: 'daylight-boost',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'square-card',
        label: 'Square Listing View',
        labelHi: 'स्क्वायर लिस्टिंग व्यू',
        subtitle: 'Clean product grid card',
        cropMode: 'subject-square',
        aspectRatio: '1:1',
      },
    ],
    visionFocus:
      'Identify Brand embossed on bar/tag, Diameter (mm) only if stamped/tagged, Steel Grade (e.g. Fe 500D, Fe 550D) only if clearly visible, and packaging.',
    missingAngleHint: 'Add bundle tag photo if diameter (mm) or Fe grade is not legible.',
  },
  {
    id: 'building_materials',
    label: 'Building Materials',
    aliases: ['building materials', 'building material', 'construction', 'aggregate', 'tiles', 'marble', 'granite'],
    recommendedUnits: ['Bag', 'Piece', 'Ton', 'Box', 'Sq.Ft', 'Feet', 'Litre', 'Kg'],
    defaultUnit: 'Piece',
    specFields: ['Subcategory', 'Brand', 'Size / Dimensions', 'Weight / Pack', 'Grade'],
    variantDimensions: ['weight', 'size', 'color', 'material'],
    studioBackdropHex: '#F8FAFC',
    shotPlans: [
      {
        angleKey: 'studio-pack',
        label: 'Clean Studio View',
        labelHi: 'साफ़ स्टूडियो व्यू',
        subtitle: 'Professional white/clean studio framing',
        cropMode: 'white-studio',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'label-grade-macro',
        label: 'Brand & Grade Close-Up',
        labelHi: 'ब्रांड और ग्रेड क्लोज़-अप',
        subtitle: 'Macro view of label, grade, or surface texture',
        cropMode: 'detail-macro',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'catalog-showcase',
        label: 'Catalog Showcase',
        labelHi: 'कैटलॉग शोकेस',
        subtitle: '4:5 clean retail presentation',
        cropMode: 'catalog-portrait',
        aspectRatio: '4:5',
      },
      {
        angleKey: 'daylight-clarity',
        label: 'Daylight Sharpness',
        labelHi: 'डेलाइट शार्पनेस',
        subtitle: 'Enhanced grain, finish, or print detail',
        cropMode: 'daylight-boost',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'square-card',
        label: 'Fast Listing Card',
        labelHi: 'फास्ट लिस्टिंग कार्ड',
        subtitle: 'Optimized compact mobile thumbnail',
        cropMode: 'subject-square',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'extra-spec-angle',
        label: 'Label / Back Spec View',
        labelHi: 'लेबल / बैक स्पेक व्यू',
        subtitle: 'Uses your 2nd uploaded photo when added',
        cropMode: 'extra-angle',
        aspectRatio: '1:1',
        requiresExtraPhoto: true,
      },
    ],
    visionFocus:
      'Extract Building Material Subcategory (Cement, Tiles, Paint, Steel, Hardware, Bricks, Sand), Brand if labelled, Size/Dimensions if printed, Weight/Pack ONLY if visible, and Grade/Standard.',
    missingAngleHint:
      'Upload a close-up of the pack weight, shade label, or grade tag if not legible in the main photo.',
  },
  {
    id: 'fruits_vegetables',
    label: 'Fruits & Vegetables',
    aliases: ['fruits & vegetables', 'vegetable', 'fruit', 'produce', 'leafy greens', 'seasonal fruits', 'organic veggies'],
    recommendedUnits: ['Kg', '500g', '250g', 'Bundle', 'Dozen', 'Box', 'Piece'],
    defaultUnit: 'Kg',
    specFields: ['Subcategory', 'Variety', 'Freshness / Quality', 'Origin / Grade'],
    variantDimensions: ['weight'],
    studioBackdropHex: '#FFFFFF',
    shotPlans: [
      {
        angleKey: 'fresh-white-studio',
        label: 'Clean Fresh Studio',
        labelHi: 'साफ़ फ्रेश स्टूडियो व्यू',
        subtitle: 'True real colour & natural shape preserved',
        cropMode: 'white-studio',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'texture-fresh-macro',
        label: 'Freshness Close-Up',
        labelHi: 'ताज़गी क्लोज़-अप',
        subtitle: 'Natural skin, leaf & quality detail',
        cropMode: 'detail-macro',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'morning-market-glow',
        label: 'Natural Daylight Glow',
        labelHi: 'नेचुरल डेलाइट ग्लो',
        subtitle: 'Appetizing true-tone crisp lighting',
        cropMode: 'daylight-boost',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'catalog-basket',
        label: 'Catalog Produce View',
        labelHi: 'कैटलॉग सब्ज़ी/फल व्यू',
        subtitle: '4:5 vertical fresh market presentation',
        cropMode: 'catalog-portrait',
        aspectRatio: '4:5',
      },
      {
        angleKey: 'square-card',
        label: 'Fast Listing Card',
        labelHi: 'फास्ट लिस्टिंग कार्ड',
        subtitle: 'Compact WebP grocery card',
        cropMode: 'subject-square',
        aspectRatio: '1:1',
      },
    ],
    visionFocus:
      'Identify exact Vegetable or Fruit Name, Variety (e.g. Desi Tomato, Red Onion, Kashmiri Apple, Robusta Banana), visible Quality Description (fresh, ripe, sorted), and appropriate Weight/Selling Unit.',
    missingAngleHint:
      'Confirm pack weight options (e.g. 500g, 1 Kg, 2 Kg) in Variants below.',
  },
  {
    id: 'medical',
    label: 'Medical',
    aliases: ['medical', 'medical & health', 'pharmacy', 'medicine', 'otc medicines', 'first aid', 'surgical'],
    recommendedUnits: ['Strip', 'Bottle', 'Box', 'Packet', 'Piece'],
    defaultUnit: 'Strip',
    specFields: ['Brand', 'Product Form', 'Pack Size / Strength', 'Usage Type'],
    variantDimensions: ['weight', 'size'],
    studioBackdropHex: '#FFFFFF',
    shotPlans: [
      {
        angleKey: 'studio-front',
        label: 'Clean Pharmacy Front',
        labelHi: 'साफ़ फार्मेसी फ्रंट',
        subtitle: 'Unaltered crisp white backdrop',
        cropMode: 'white-studio',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'composition-macro',
        label: 'Label & Strength Macro',
        labelHi: 'लेबल और स्ट्रेंथ ज़ूम',
        subtitle: 'High-clarity text readability',
        cropMode: 'detail-macro',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'daylight-clarity',
        label: 'Crisp Daylight View',
        labelHi: 'क्रिस्टल क्लियर लाइटिंग',
        subtitle: 'Balanced shadow-free lighting',
        cropMode: 'daylight-boost',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'catalog-pack',
        label: 'Catalog Pack Shot',
        labelHi: 'कैटलॉग पैक व्यू',
        subtitle: '4:5 retail pack frame',
        cropMode: 'catalog-portrait',
        aspectRatio: '4:5',
      },
      {
        angleKey: 'back-composition',
        label: 'Back Composition Photo',
        labelHi: 'बैक कम्पोजीशन व्यू',
        subtitle: 'Upload back strip/box for genuine composition text',
        cropMode: 'extra-angle',
        aspectRatio: '1:1',
        requiresExtraPhoto: true,
      },
    ],
    visionFocus:
      'Identify visible Medical/Health Brand & Product Name from strip/bottle/box, Product Form (Tablet, Syrup, Gel, Bandage, Device), and Pack Size/Strength ONLY if printed clearly. Never guess dosage.',
    missingAngleHint:
      'Upload back of strip/bottle so buyers can verify printed composition & pack size.',
  },
  {
    id: 'dairy',
    label: 'Dairy',
    aliases: ['dairy', 'dairy & milk', 'milk', 'fresh milk', 'paneer', 'cheese & yogurt', 'butter & cream'],
    recommendedUnits: ['Litre', '500ml', 'Packet', 'Kg', '500g', '250g', 'Piece'],
    defaultUnit: 'Litre',
    specFields: ['Brand', 'Dairy Type', 'Pack Size / Volume', 'Fat / Variant'],
    variantDimensions: ['weight'],
    studioBackdropHex: '#FFFFFF',
    shotPlans: [
      {
        angleKey: 'studio-front',
        label: 'Clean White Pack',
        labelHi: 'साफ़ व्हाइट पैक',
        subtitle: 'Crisp chilled studio backdrop',
        cropMode: 'white-studio',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'label-macro',
        label: 'Brand & Fat Variant Macro',
        labelHi: 'ब्रांड और फैट वेरिएंट ज़ूम',
        subtitle: 'Sharp print close-up',
        cropMode: 'detail-macro',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'daylight-fresh',
        label: 'Fresh Daylight Tone',
        labelHi: 'फ्रेश डेलाइट टोन',
        subtitle: 'Clean natural whites & label print',
        cropMode: 'daylight-boost',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'catalog-tall',
        label: 'Retail Pack Showcase',
        labelHi: 'रिटेल पैक शोकेस',
        subtitle: '4:5 vertical pack presentation',
        cropMode: 'catalog-portrait',
        aspectRatio: '4:5',
      },
      {
        angleKey: 'square-card',
        label: 'Square Listing View',
        labelHi: 'स्क्वायर लिस्टिंग व्यू',
        subtitle: 'Fast-load grid thumbnail',
        cropMode: 'subject-square',
        aspectRatio: '1:1',
      },
    ],
    visionFocus:
      'Identify Dairy Brand, Dairy Type (Toned Milk, Full Cream Milk, Curd, Paneer, Ghee, Butter), Pack Volume ONLY if printed cleanly, and Fat Variant.',
    missingAngleHint: 'Upload back label if nutritional or net volume text is not on the front.',
  },
  {
    id: 'restaurant_food',
    label: 'Restaurant/Food',
    aliases: ['restaurant/food', 'food & meals', 'restaurant', 'food', 'meal platter', 'snacks & fast food', 'sweets & bakery', 'beverages'],
    recommendedUnits: ['Plate', 'Half', 'Full', 'Box', 'Cup', 'Kg', 'Piece'],
    defaultUnit: 'Plate',
    specFields: ['Dish Type', 'Portion Size', 'Dietary Type', 'Key Ingredients'],
    variantDimensions: ['size', 'weight'],
    studioBackdropHex: '#FFFBF5',
    shotPlans: [
      {
        angleKey: 'studio-plate',
        label: 'Clean Studio Plating',
        labelHi: 'साफ़ स्टूडियो प्लेटिंग',
        subtitle: 'Clean background highlighting actual dish',
        cropMode: 'white-studio',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'appetizing-macro',
        label: 'Texture & Garnish Close-Up',
        labelHi: 'डिश और गार्निश क्लोज़-अप',
        subtitle: 'Macro close-up keeping authentic food look',
        cropMode: 'detail-macro',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'warm-lighting',
        label: 'Warm Natural Lighting',
        labelHi: 'वार्म नेचुरल लाइटिंग',
        subtitle: 'Fresh warm colour contrast',
        cropMode: 'daylight-boost',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'menu-portrait',
        label: 'Menu Catalog Frame',
        labelHi: 'मेनू कैटलॉग फ्रेम',
        subtitle: '4:5 appetizing menu frame',
        cropMode: 'catalog-portrait',
        aspectRatio: '4:5',
      },
      {
        angleKey: 'square-card',
        label: 'Square Menu Tile',
        labelHi: 'स्क्वायर मेनू कार्ड',
        subtitle: 'Fast grid thumbnail',
        cropMode: 'subject-square',
        aspectRatio: '1:1',
      },
    ],
    visionFocus:
      'Identify Dish Name/Type, Portion appearance, Dietary Type (Vegetarian if clearly veg / verify with seller if ambiguous), and Key visible ingredients/style.',
    missingAngleHint: 'Confirm Half / Full / Family Pack variants & prices below.',
  },
];

export const UNIVERSAL_CATEGORY_LIST: string[] = [
  ...UNIVERSAL_CATEGORY_TEMPLATES.map((t) => t.label),
  'Sand',
  'Bricks',
  'Hardware',
  'Paint',
  'Vegetables',
  'Fruits',
  'Stationery',
  'Cosmetics',
  'Other',
];

function normalizeCatKey(value: string): string {
  return String(value || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const EXPLICIT_STANDALONE_LABELS = new Map<string, string>([
  ['sand', 'Sand'],
  ['bricks', 'Bricks'],
  ['hardware', 'Hardware'],
  ['paint', 'Paint'],
  ['vegetables', 'Vegetables'],
  ['fruits', 'Fruits'],
  ['stationery', 'Stationery'],
  ['cosmetics', 'Cosmetics'],
  ['other', 'Other'],
]);

export function resolveUniversalCategoryProfile(
  categoryOrHint?: string
): UniversalCategoryTemplate {
  const norm = normalizeCatKey(categoryOrHint || '');
  if (norm) {
    for (const tpl of UNIVERSAL_CATEGORY_TEMPLATES) {
      const candidates = [tpl.id, tpl.label, ...tpl.aliases].map(normalizeCatKey);
      if (candidates.includes(norm)) {
        return tpl;
      }
    }
    if (!EXPLICIT_STANDALONE_LABELS.has(norm)) {
      for (const tpl of UNIVERSAL_CATEGORY_TEMPLATES) {
        const candidates = [tpl.label, ...tpl.aliases].map(normalizeCatKey);
        if (
          candidates.some(
            (alias) =>
              alias.length >= 4 && (norm.includes(alias) || alias.includes(norm))
          )
        ) {
          return tpl;
        }
      }
    }
  }

  return {
    id: 'custom',
    label: (categoryOrHint || '').trim() || 'Other',
    aliases: [],
    recommendedUnits: ['Piece', 'Packet', 'Kg', 'Litre', 'Box', 'Set'],
    defaultUnit: 'Piece',
    specFields: ['Subcategory', 'Brand', 'Colour', 'Material', 'Size / Variant'],
    variantDimensions: ['color', 'size', 'material', 'weight'],
    studioBackdropHex: '#FFFFFF',
    shotPlans: [
      {
        angleKey: 'studio-front',
        label: 'Clean Studio White',
        labelHi: 'साफ़ स्टूडियो व्हाइट',
        subtitle: 'Centered on clean white backdrop',
        cropMode: 'white-studio',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'catalog-showcase',
        label: 'Catalog Presentation',
        labelHi: 'कैटलॉग प्रेज़ेंटेशन',
        subtitle: '4:5 vertical studio framing',
        cropMode: 'catalog-portrait',
        aspectRatio: '4:5',
      },
      {
        angleKey: 'detail-macro',
        label: 'Surface & Detail Macro',
        labelHi: 'डिटेल और मटेरियल ज़ूम',
        subtitle: 'Close-up preserving exact original design',
        cropMode: 'detail-macro',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'daylight-boost',
        label: 'Studio Clarity Boost',
        labelHi: 'स्टूडियो क्लैरिटी बूस्ट',
        subtitle: 'Enhanced brightness & edge sharpness',
        cropMode: 'daylight-boost',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'square-card',
        label: 'Square Listing View',
        labelHi: 'स्क्वायर लिस्टिंग व्यू',
        subtitle: 'Fast mobile grid card',
        cropMode: 'subject-square',
        aspectRatio: '1:1',
      },
      {
        angleKey: 'back-or-extra',
        label: 'Extra / Back View',
        labelHi: 'दूसरा / बैक एंगल',
        subtitle: 'Uses your 2nd uploaded photo when added',
        cropMode: 'extra-angle',
        aspectRatio: '1:1',
        requiresExtraPhoto: true,
      },
    ],
    visionFocus:
      'Extract visible Subcategory, Brand (if shown), Colour, Material, and Size/Variant (only if readable). Generate meaningful category-specific attributes strictly based on visual evidence.',
    missingAngleHint:
      'Upload a second photo (back, side, or label) if hidden details are needed.',
  };
}

export function buildCategoryVisionInstructions(categoryOrHint?: string): string {
  const profile = resolveUniversalCategoryProfile(categoryOrHint);
  const categorySpecificGuide = UNIVERSAL_CATEGORY_TEMPLATES.map(
    (tpl) => `- ${tpl.label} (keys: ${tpl.specFields.join(', ')}): ${tpl.visionFocus}`
  ).join('\n');

  if (profile.id !== 'custom') {
    return [
      `Target / Shop context leans toward "${profile.label}" (preferred specification labels: ${profile.specFields.join(', ')}).`,
      `Focused extraction guidance for "${profile.label}": ${profile.visionFocus}`,
      'However, always classify based on what is actually shown in the uploaded product photos across ALL supported categories:',
      categorySpecificGuide,
    ].join('\n');
  }

  return [
    'Use category-specific intelligence depending on the product visible in the photos:',
    categorySpecificGuide,
    '- Any custom category: Dynamically select accurate specification labels (e.g. Material, Dimensions, Grade, Flavour, Size, Capacity) matching the product shown.',
  ].join('\n');
}

const UNCERTAIN_TEXT_PATTERN =
  /^(?:n\/?a|none|null|unknown|not visible|unreadable|unclear|not specified|not mentioned|approx\.?|maybe|guess|tbd|-+)$/i;

export function cleanVisibleSpecValue(raw: unknown, maxLen = 120): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (!trimmed || UNCERTAIN_TEXT_PATTERN.test(trimmed)) return '';
  if (/(?:₹|\bINR\b|\bMRP\b|\bRs\.?\b)\s*\d+/i.test(trimmed)) return '';
  return trimmed.slice(0, maxLen);
}

function clampNormalizedBox(raw: unknown): [number, number, number, number] | undefined {
  if (!Array.isArray(raw) || raw.length !== 4) return undefined;
  const nums = raw.map((v) => Number(v));
  if (nums.some((n) => !Number.isFinite(n))) return undefined;
  const ymin = Math.max(0, Math.min(980, Math.round(nums[0])));
  const xmin = Math.max(0, Math.min(980, Math.round(nums[1])));
  const ymax = Math.max(ymin + 20, Math.min(1000, Math.round(nums[2])));
  const xmax = Math.max(xmin + 20, Math.min(1000, Math.round(nums[3])));
  return [ymin, xmin, ymax, xmax];
}

export interface VisionLightingAnalysis {
  brightnessAdjust: number;
  contrastAdjust: number;
  warmth: 'neutral' | 'warm' | 'cool';
  backgroundClutterDetected: boolean;
  backdropHex: string;
}

export interface RawAiExtractedProduct {
  identified?: unknown;
  productName?: unknown;
  category?: unknown;
  subcategory?: unknown;
  brand?: unknown;
  model?: unknown;
  productType?: unknown;
  colour?: unknown;
  material?: unknown;
  sizeOrVariant?: unknown;
  weight?: unknown;
  quantity?: unknown;
  unit?: unknown;
  packagingDetails?: unknown;
  additionalInfo?: unknown;
  description?: unknown;
  features?: unknown;
  specifications?: unknown;
  fieldsRequiringConfirmation?: unknown;
  hsnCode?: unknown;
  gstPercent?: unknown;
  gstTaxStatus?: unknown;
  confidence?: unknown;
  confidenceNote?: unknown;
  missingAnglePrompt?: unknown;
  subjectBounds?: unknown;
  detailFocusBounds?: unknown;
  lightingDiagnosis?: unknown;
}

export interface SanitizedAiProductResult {
  identified: boolean;
  productName: string;
  category: string;
  subcategory: string;
  brand: string;
  model: string;
  productType: string;
  colour: string;
  material: string;
  sizeOrVariant: string;
  weight: string;
  quantity: string;
  unit: string;
  packagingDetails: string;
  additionalInfo: string;
  description: string;
  features: string[];
  specifications: ProductSpecificationItem[];
  fieldsRequiringConfirmation: string[];
  hsnCode: string;
  gstPercent: string;
  gstTaxStatus: 'taxable' | 'nil-rated' | 'exempt' | 'zero-rated' | 'non-gst' | '';
  confidence: 'high' | 'medium' | 'low';
  confidenceNote: string;
  missingAnglePrompt: string;
  subjectBounds?: [number, number, number, number];
  detailFocusBounds?: [number, number, number, number];
  lightingDiagnosis: VisionLightingAnalysis;
  recommendedShotPlan: PhotoshootShotRecipe[];
  recommendedVariantDimensions: VariantDimensionKey[];
}

export function sanitizeAiExtractedProduct(
  raw: RawAiExtractedProduct,
  categoryHint?: string
): SanitizedAiProductResult {
  const identified = Boolean(raw.identified);
  const productName = cleanVisibleSpecValue(raw.productName, 120);
  const rawCategory = cleanVisibleSpecValue(raw.category, 60);
  const profile = resolveUniversalCategoryProfile(rawCategory || categoryHint);
  const category = rawCategory
    ? profile.id !== 'custom' && normalizeCatKey(rawCategory) !== 'other'
      ? profile.label
      : rawCategory
    : profile.id !== 'custom'
      ? profile.label
      : '';

  const subcategory = cleanVisibleSpecValue(raw.subcategory || raw.productType, 80);
  const brand = cleanVisibleSpecValue(raw.brand, 80);
  const model = cleanVisibleSpecValue(raw.model, 80);
  const productType = cleanVisibleSpecValue(raw.productType || raw.subcategory, 120);
  const colour = cleanVisibleSpecValue(raw.colour, 60);
  const material = cleanVisibleSpecValue(raw.material, 80);
  const sizeOrVariant = cleanVisibleSpecValue(raw.sizeOrVariant, 80);
  const weight = cleanVisibleSpecValue(raw.weight, 60);
  const quantity = cleanVisibleSpecValue(raw.quantity, 60) || weight;
  const unit = cleanVisibleSpecValue(raw.unit, 20) || (identified ? profile.defaultUnit : '');
  const packagingDetails = cleanVisibleSpecValue(raw.packagingDetails, 240);
  const additionalInfo = cleanVisibleSpecValue(raw.additionalInfo, 500);
  const description = cleanVisibleSpecValue(raw.description, 1000);

  const features: string[] = [];
  if (Array.isArray(raw.features)) {
    const seen = new Set<string>();
    for (const f of raw.features) {
      const clean = cleanVisibleSpecValue(f, 140);
      if (clean && !seen.has(clean.toLowerCase())) {
        seen.add(clean.toLowerCase());
        features.push(clean);
        if (features.length >= 12) break;
      }
    }
  }

  const specifications: ProductSpecificationItem[] = [];
  const seenLabels = new Set<string>();
  const addSpec = (label: string, value: string, confirmed = true) => {
    const cleanLabel = cleanVisibleSpecValue(label, 50);
    const cleanVal = cleanVisibleSpecValue(value, 140);
    if (!cleanLabel || !cleanVal) return;
    const key = cleanLabel.toLowerCase();
    if (seenLabels.has(key)) return;
    seenLabels.add(key);
    specifications.push({
      label: cleanLabel,
      value: cleanVal,
      confirmed,
    });
  };

  if (Array.isArray(raw.specifications)) {
    for (const entry of raw.specifications) {
      if (!entry || typeof entry !== 'object') continue;
      const rec = entry as Record<string, unknown>;
      const lbl = cleanVisibleSpecValue(rec.label, 50);
      const val = cleanVisibleSpecValue(rec.value, 140);
      if (lbl && val) {
        addSpec(lbl, val, rec.confirmed !== false);
      }
      if (specifications.length >= 24) break;
    }
  }

  if (brand) addSpec('Brand', brand, true);
  if (model) addSpec('Model', model, true);
  if (colour) addSpec('Colour', colour, true);
  if (material) addSpec('Material', material, true);
  if (sizeOrVariant) addSpec('Size / Variant', sizeOrVariant, true);
  if (weight) addSpec('Weight', weight, true);
  if (quantity && quantity !== weight) addSpec('Pack / Quantity', quantity, true);
  if (packagingDetails) addSpec('Packaging', packagingDetails, true);

  const validGst = new Set(['0', '5', '12', '18', '28']);
  const gstRaw = cleanVisibleSpecValue(raw.gstPercent, 5);
  const gstPercent = validGst.has(gstRaw) ? gstRaw : '';
  const hsnRaw =
    typeof raw.hsnCode === 'string'
      ? raw.hsnCode.trim().slice(0, 16).replace(/[^0-9]/g, '')
      : '';
  const hsnCode = hsnRaw.length >= 4 ? hsnRaw : '';

  const validTaxStatuses = new Set(['taxable', 'exempt', 'nil-rated', 'zero-rated', 'non-gst']);
  const taxRaw = cleanVisibleSpecValue(raw.gstTaxStatus, 20).toLowerCase();
  const gstTaxStatus = (validTaxStatuses.has(taxRaw)
    ? taxRaw
    : '') as SanitizedAiProductResult['gstTaxStatus'];

  const confirmSet = new Set<string>();
  if (Array.isArray(raw.fieldsRequiringConfirmation)) {
    for (const field of raw.fieldsRequiringConfirmation) {
      const cleaned = cleanVisibleSpecValue(field, 60);
      if (cleaned) confirmSet.add(cleaned);
    }
  }

  confirmSet.add('Selling Price');
  confirmSet.add('Available Stock');
  if (!hsnCode) confirmSet.add('HSN Code');
  if (!gstPercent) confirmSet.add('GST Rate');

  for (const expectedField of profile.specFields) {
    const expectedNorm = expectedField.toLowerCase();
    const present =
      specifications.some((s) => s.label.toLowerCase() === expectedNorm) ||
      (expectedNorm === 'brand' && Boolean(brand)) ||
      ((expectedNorm === 'model' || expectedNorm === 'model number') && Boolean(model)) ||
      ((expectedNorm === 'colour' || expectedNorm === 'colour / finish') && Boolean(colour)) ||
      ((expectedNorm === 'material' || expectedNorm === 'fabric / material' || expectedNorm === 'upper material') && Boolean(material)) ||
      (expectedNorm === 'packaging' && Boolean(packagingDetails)) ||
      ((expectedNorm === 'bag weight' || expectedNorm === 'weight') && Boolean(weight || quantity)) ||
      (expectedNorm === 'subcategory' && Boolean(subcategory)) ||
      (expectedNorm === 'name' && Boolean(productName)) ||
      (expectedNorm === 'selling unit' && Boolean(unit)) ||
      (expectedNorm === 'quantity unit' && Boolean(unit));
    if (!present && expectedNorm !== 'features' && expectedNorm !== 'specifications') {
      confirmSet.add(expectedField);
    }
  }

  const validConf = new Set(['high', 'medium', 'low']);
  const rawConf = cleanVisibleSpecValue(raw.confidence, 12).toLowerCase();
  const confidence: 'high' | 'medium' | 'low' = validConf.has(rawConf)
    ? (rawConf as 'high' | 'medium' | 'low')
    : identified && hsnCode
      ? 'medium'
      : 'low';

  const rawLighting =
    raw.lightingDiagnosis && typeof raw.lightingDiagnosis === 'object'
      ? (raw.lightingDiagnosis as Record<string, unknown>)
      : {};
  const bAdj = Number(rawLighting.brightnessAdjust);
  const cAdj = Number(rawLighting.contrastAdjust);
  const warmthVal = String(rawLighting.warmth || '').toLowerCase();
  const lightingDiagnosis: VisionLightingAnalysis = {
    brightnessAdjust: Number.isFinite(bAdj) ? Math.max(-20, Math.min(28, Math.round(bAdj))) : 8,
    contrastAdjust: Number.isFinite(cAdj) ? Math.max(-10, Math.min(24, Math.round(cAdj))) : 10,
    warmth:
      warmthVal === 'warm' || warmthVal === 'cool' ? warmthVal : 'neutral',
    backgroundClutterDetected: Boolean(rawLighting.backgroundClutterDetected),
    backdropHex: profile.studioBackdropHex,
  };

  return {
    identified,
    productName,
    category,
    subcategory,
    brand,
    model,
    productType,
    colour,
    material,
    sizeOrVariant,
    weight,
    quantity,
    unit,
    packagingDetails,
    additionalInfo,
    description,
    features,
    specifications: specifications.slice(0, 24),
    fieldsRequiringConfirmation: Array.from(confirmSet).slice(0, 16),
    hsnCode,
    gstPercent,
    gstTaxStatus,
    confidence,
    confidenceNote: cleanVisibleSpecValue(raw.confidenceNote, 240),
    missingAnglePrompt:
      cleanVisibleSpecValue(raw.missingAnglePrompt, 240) || profile.missingAngleHint,
    subjectBounds: clampNormalizedBox(raw.subjectBounds),
    detailFocusBounds: clampNormalizedBox(raw.detailFocusBounds),
    lightingDiagnosis,
    recommendedShotPlan: profile.shotPlans,
    recommendedVariantDimensions: profile.variantDimensions,
  };
}

export function buildEmptySpecsForCategory(
  category: string,
  existingSpecs: ProductSpecificationItem[] = []
): ProductSpecificationItem[] {
  const profile = resolveUniversalCategoryProfile(category);
  const existingMap = new Map<string, ProductSpecificationItem>();
  for (const spec of existingSpecs) {
    const lbl = (spec.label || '').trim();
    if (!lbl) continue;
    existingMap.set(lbl.toLowerCase(), {
      label: lbl,
      value: (spec.value || '').trim(),
      confirmed: spec.confirmed,
    });
  }

  const result: ProductSpecificationItem[] = [];
  const used = new Set<string>();
  for (const field of profile.specFields) {
    const key = field.toLowerCase();
    if (key === 'name' || key === 'features' || key === 'specifications' || key === 'selling unit') {
      continue;
    }
    const found = existingMap.get(key);
    result.push(
      found
        ? found
        : {
            label: field,
            value: '',
            confirmed: false,
          }
    );
    used.add(key);
  }

  for (const spec of existingSpecs) {
    const lbl = (spec.label || '').trim();
    if (!lbl) continue;
    const key = lbl.toLowerCase();
    if (!used.has(key) && spec.value.trim()) {
      result.push({
        label: lbl,
        value: spec.value.trim(),
        confirmed: spec.confirmed,
      });
      used.add(key);
    }
  }

  return result.slice(0, 24);
}

export function getProductListingThumbnailUrl(item: {
  photoUrl?: string;
  photoUrls?: string[];
  catalogPhotos?: Array<{ url?: string; thumbUrl?: string; approved?: boolean }>;
  images?: string[];
  photos?: string[];
  imageUrls?: string[];
} | null | undefined): string {
  if (!item) return '';
  const cover = typeof item.photoUrl === 'string' ? item.photoUrl.trim() : '';
  if (cover && (!cover.startsWith('data:image/') || cover.includes(';base64,'))) {
    return cover;
  }
  if (Array.isArray(item.catalogPhotos)) {
    for (const cp of item.catalogPhotos) {
      if (cp?.approved === false) continue;
      const cand = (cp?.thumbUrl || cp?.url || '').trim();
      if (cand && (!cand.startsWith('data:image/') || cand.includes(';base64,'))) {
        return cand;
      }
    }
  }
  const arrays = [item.photoUrls, item.images, item.photos, item.imageUrls];
  for (const list of arrays) {
    if (!Array.isArray(list)) continue;
    for (const u of list) {
      if (typeof u !== 'string') continue;
      const trimmed = u.trim();
      if (!trimmed) continue;
      if (trimmed.startsWith('data:image/') && !trimmed.includes(';base64,')) continue;
      return trimmed;
    }
  }
  return '';
}

export function getProductGalleryUrls(item: {
  photoUrl?: string;
  photoUrls?: string[];
  catalogPhotos?: Array<{ url?: string; approved?: boolean }>;
  images?: string[];
  photos?: string[];
  imageUrls?: string[];
} | null | undefined): string[] {
  if (!item) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (url: unknown) => {
    if (typeof url !== 'string') return;
    const trimmed = url.trim();
    if (!trimmed) return;
    if (trimmed.startsWith('data:image/') && !trimmed.includes(';base64,')) return;
    if (seen.has(trimmed)) return;
    seen.add(trimmed);
    out.push(trimmed);
  };
  if (Array.isArray(item.catalogPhotos)) {
    for (const cp of item.catalogPhotos) {
      if (cp?.approved !== false && cp?.url) {
        push(cp.url);
        if (out.length >= MAX_PRODUCT_PHOTOS) break;
      }
    }
  }
  const arrays = [item.photoUrls, item.images, item.photos, item.imageUrls];
  for (const list of arrays) {
    if (!Array.isArray(list)) continue;
    for (const u of list) {
      push(u);
      if (out.length >= MAX_PRODUCT_PHOTOS) break;
    }
    if (out.length >= MAX_PRODUCT_PHOTOS) break;
  }
  const cover = typeof item.photoUrl === 'string' ? item.photoUrl.trim() : '';
  const coverIsListingThumbOnly =
    cover.startsWith('data:image/') && out.some((u) => u.startsWith('https://') || u.startsWith('http://'));
  if (out.length < MAX_PRODUCT_PHOTOS && cover && !coverIsListingThumbOnly) {
    push(cover);
  }
  return out;
}
