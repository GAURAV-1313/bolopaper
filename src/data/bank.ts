// Demo question bank: CBSE Class 8 Science, NCERT "Curiosity" (2025-26 edition), chapters 4–6.
// Every question here was written by hand for the demo. Chapter titles match the NCERT book;
// question wording still needs a teacher's review before real use (verified: false).

export type QType = 'mcq' | 'fill' | 'match' | 'short' | 'numerical' | 'long'
export type Level = 'easy' | 'medium' | 'hard'

export interface Bilingual {
  en: string
  hi: string
}

export interface Step {
  text: Bilingual
  marks: number
}

export interface Question {
  id: string
  chapter: number
  type: QType
  level: Level
  text: Bilingual
  options?: Bilingual[] // MCQ only
  /** Match the following: each left item with its right item, in the correct order. Printed with the right column shuffled. */
  pairs?: { left: Bilingual; right: Bilingual }[]
  answer: Bilingual
  answerIndex?: number // MCQ only
  steps?: Step[] // marking scheme for 2+ mark questions
  verified: false
  source?: 'ai' | 'teacher' // written by the language model on request, or dictated by the teacher; then stored
}

export interface Chapter {
  n: number
  title: Bilingual
}

/** The class and subject the bank is currently serving. Changes when another pack is loaded. */
export const BOOK = {
  board: 'CBSE',
  classLevel: 8,
  slug: 'science',
  subject: { en: 'Science', hi: 'विज्ञान' } as Bilingual,
  book: 'NCERT Curiosity (2025-26)',
}

export const CHAPTERS: Chapter[] = [
  { n: 4, title: { en: 'Electricity: Magnetic and Heating Effects', hi: 'विद्युत: चुंबकीय और ऊष्मीय प्रभाव' } },
  { n: 5, title: { en: 'Exploring Forces', hi: 'बलों की खोज' } },
  { n: 6, title: { en: 'Pressure, Winds, Storms, and Cyclones', hi: 'दाब, पवन, तूफ़ान और चक्रवात' } },
]

export const DEFAULT_MARKS: Record<QType, number> = { mcq: 1, fill: 1, match: 4, short: 2, numerical: 3, long: 5 }

export const TYPE_LABEL: Record<QType, Bilingual> = {
  mcq: { en: 'Multiple choice', hi: 'बहुविकल्पीय' },
  fill: { en: 'Fill in the blank', hi: 'रिक्त स्थान' },
  match: { en: 'Match the following', hi: 'सही मिलान' },
  short: { en: 'Short answer', hi: 'लघु उत्तरीय' },
  numerical: { en: 'Numerical', hi: 'संख्यात्मक' },
  long: { en: 'Long answer', hi: 'दीर्घ उत्तरीय' },
}

const q = (x: Omit<Question, 'verified'>): Question =>
  x.pairs ? { ...x, steps: x.pairs.map(p => ({ text: p.left, marks: 1 })), verified: false } : { ...x, verified: false }
const o = (en: string, hi: string): Bilingual => ({ en, hi })

export const BANK: Question[] = [
  // ───────────── Chapter 4: Electricity: Magnetic and Heating Effects ─────────────
  q({ id: 'c4-m1', chapter: 4, type: 'mcq', level: 'easy',
    text: o('When current flows through a wire placed near a compass, the compass needle:', 'जब किसी कंपास के पास रखे तार में धारा बहती है, तो कंपास की सुई:'),
    options: [o('stays still', 'स्थिर रहती है'), o('gets deflected', 'विक्षेपित हो जाती है'), o('melts', 'पिघल जाती है'), o('starts glowing', 'चमकने लगती है')],
    answerIndex: 1, answer: o('gets deflected', 'विक्षेपित हो जाती है') }),
  q({ id: 'c4-m2', chapter: 4, type: 'mcq', level: 'easy',
    text: o('Which of these works on the heating effect of electric current?', 'इनमें से कौन विद्युत धारा के ऊष्मीय प्रभाव पर काम करता है?'),
    options: [o('Electric bell', 'विद्युत घंटी'), o('Electric iron', 'विद्युत इस्त्री'), o('Electromagnet', 'विद्युत चुंबक'), o('Compass', 'कंपास')],
    answerIndex: 1, answer: o('Electric iron', 'विद्युत इस्त्री') }),
  q({ id: 'c4-m3', chapter: 4, type: 'mcq', level: 'medium',
    text: o('An electromagnet loses its magnetism when:', 'विद्युत चुंबक अपना चुंबकत्व खो देता है जब:'),
    options: [o('more turns of wire are added', 'तार के और फेरे जोड़े जाते हैं'), o('the current is switched off', 'धारा बंद कर दी जाती है'), o('an iron nail is used as core', 'क्रोड के रूप में लोहे की कील ली जाती है'), o('a stronger cell is used', 'अधिक शक्तिशाली सेल लगाया जाता है')],
    answerIndex: 1, answer: o('the current is switched off', 'धारा बंद कर दी जाती है') }),
  q({ id: 'c4-m4', chapter: 4, type: 'mcq', level: 'medium',
    text: o('The strength of an electromagnet can be increased by:', 'विद्युत चुंबक की प्रबलता बढ़ाई जा सकती है:'),
    options: [o('reducing the number of turns', 'फेरों की संख्या घटाकर'), o('increasing the number of turns of the coil', 'कुंडली के फेरों की संख्या बढ़ाकर'), o('using a wooden core', 'लकड़ी का क्रोड लगाकर'), o('switching off the current', 'धारा बंद करके')],
    answerIndex: 1, answer: o('increasing the number of turns of the coil', 'कुंडली के फेरों की संख्या बढ़ाकर') }),
  q({ id: 'c4-m5', chapter: 4, type: 'mcq', level: 'hard',
    text: o('A fuse wire protects a circuit because it:', 'फ़्यूज़ तार परिपथ की रक्षा करता है क्योंकि यह:'),
    options: [o('stores extra current', 'अतिरिक्त धारा संग्रह करता है'), o('melts and breaks the circuit when too much current flows', 'अधिक धारा बहने पर पिघलकर परिपथ तोड़ देता है'), o('becomes a magnet', 'चुंबक बन जाता है'), o('cools the wires', 'तारों को ठंडा करता है')],
    answerIndex: 1, answer: o('melts and breaks the circuit when too much current flows', 'अधिक धारा बहने पर पिघलकर परिपथ तोड़ देता है') }),
  q({ id: 'c4-s1', chapter: 4, type: 'short', level: 'easy',
    text: o('What is an electromagnet? Give one use.', 'विद्युत चुंबक क्या है? इसका एक उपयोग लिखिए।'),
    answer: o('A coil of insulated wire wound on an iron core that behaves like a magnet when current flows. Used in electric bells and cranes that lift scrap iron.', 'लोहे के क्रोड पर लिपटी विद्युतरोधी तार की कुंडली, जो धारा बहने पर चुंबक की तरह व्यवहार करती है। उपयोग: विद्युत घंटी, लोहा उठाने वाली क्रेन।'),
    steps: [{ text: o('Correct definition', 'सही परिभाषा'), marks: 1 }, { text: o('One correct use', 'एक सही उपयोग'), marks: 1 }] }),
  q({ id: 'c4-s2', chapter: 4, type: 'short', level: 'medium',
    text: o('Why does the filament of an electric bulb glow when current passes through it?', 'विद्युत बल्ब का तंतु धारा बहने पर क्यों चमकता है?'),
    answer: o('Current heats the thin filament (heating effect). It becomes so hot that it glows and gives light.', 'धारा पतले तंतु को गर्म कर देती है (ऊष्मीय प्रभाव)। यह इतना गर्म हो जाता है कि चमकने लगता है और प्रकाश देता है।'),
    steps: [{ text: o('Names heating effect', 'ऊष्मीय प्रभाव का उल्लेख'), marks: 1 }, { text: o('Explains glowing due to high temperature', 'उच्च ताप से चमकने की व्याख्या'), marks: 1 }] }),
  q({ id: 'c4-s3', chapter: 4, type: 'short', level: 'medium',
    text: o('Give two ways to make an electromagnet stronger.', 'विद्युत चुंबक को अधिक प्रबल बनाने के दो तरीके बताइए।'),
    answer: o('Increase the number of turns in the coil; increase the current (use more cells).', 'कुंडली में फेरों की संख्या बढ़ाएँ; धारा बढ़ाएँ (अधिक सेल लगाएँ)।'),
    steps: [{ text: o('First correct way', 'पहला सही तरीका'), marks: 1 }, { text: o('Second correct way', 'दूसरा सही तरीका'), marks: 1 }] }),
  q({ id: 'c4-s4', chapter: 4, type: 'short', level: 'hard',
    text: o('Why should we not touch an electric iron soon after switching it off?', 'विद्युत इस्त्री को बंद करने के तुरंत बाद हमें उसे क्यों नहीं छूना चाहिए?'),
    answer: o('Its plate is heated by the heating effect of current and stays hot for some time after switching off, so it can burn the skin.', 'धारा के ऊष्मीय प्रभाव से इसकी प्लेट गर्म हो जाती है और बंद करने के बाद भी कुछ समय तक गर्म रहती है, जिससे त्वचा जल सकती है।'),
    steps: [{ text: o('Plate heated by current', 'धारा से प्लेट का गर्म होना'), marks: 1 }, { text: o('Stays hot, risk of burn', 'गर्म रहना, जलने का ख़तरा'), marks: 1 }] }),
  q({ id: 'c4-l1', chapter: 4, type: 'long', level: 'medium',
    text: o('Describe an activity to show that a current-carrying wire behaves like a magnet. Draw a labelled diagram.', 'एक क्रियाकलाप का वर्णन कीजिए जिससे पता चले कि धारावाही तार चुंबक की तरह व्यवहार करता है। नामांकित चित्र बनाइए।'),
    answer: o('Place a compass under a wire connected to a cell and a switch. When the switch is closed the needle deflects; when opened it returns. So the current-carrying wire produces a magnetic effect.', 'एक सेल और स्विच से जुड़े तार के नीचे कंपास रखें। स्विच बंद करने पर सुई विक्षेपित होती है; खोलने पर वापस आ जाती है। अतः धारावाही तार चुंबकीय प्रभाव उत्पन्न करता है।'),
    steps: [{ text: o('Correct setup', 'सही व्यवस्था'), marks: 1 }, { text: o('Observation when switch closed', 'स्विच बंद करने पर प्रेक्षण'), marks: 1 }, { text: o('Observation when switch opened', 'स्विच खोलने पर प्रेक्षण'), marks: 1 }, { text: o('Conclusion', 'निष्कर्ष'), marks: 1 }, { text: o('Labelled diagram', 'नामांकित चित्र'), marks: 1 }] }),
  q({ id: 'c4-l2', chapter: 4, type: 'long', level: 'hard',
    text: o('Explain how an electric bell works. Why is an electromagnet, and not a permanent magnet, used in it?', 'विद्युत घंटी कैसे काम करती है, समझाइए। इसमें स्थायी चुंबक के बजाय विद्युत चुंबक क्यों लगाया जाता है?'),
    answer: o('Pressing the switch makes the electromagnet pull the iron strip; the hammer hits the gong. This breaks the circuit, the magnet stops, the strip springs back and the circuit closes again, so the hammer keeps striking. An electromagnet is used because it can be switched on and off.', 'स्विच दबाने पर विद्युत चुंबक लोहे की पट्टी को खींचता है; हथौड़ा घंटी से टकराता है। इससे परिपथ टूटता है, चुंबकत्व समाप्त होता है, पट्टी वापस आती है और परिपथ फिर पूरा होता है, इसलिए हथौड़ा बार-बार टकराता है। विद्युत चुंबक इसलिए क्योंकि इसे चालू-बंद किया जा सकता है।'),
    steps: [{ text: o('Electromagnet attracts strip', 'विद्युत चुंबक पट्टी को खींचता है'), marks: 1 }, { text: o('Hammer strikes gong', 'हथौड़ा घंटी से टकराता है'), marks: 1 }, { text: o('Circuit breaks and remakes', 'परिपथ का टूटना और पूरा होना'), marks: 2 }, { text: o('Reason for electromagnet', 'विद्युत चुंबक का कारण'), marks: 1 }] }),

  // ───────────── Chapter 5: Exploring Forces ─────────────
  q({ id: 'c5-m1', chapter: 5, type: 'mcq', level: 'easy',
    text: o('The SI unit of force is:', 'बल का SI मात्रक है:'),
    options: [o('kilogram', 'किलोग्राम'), o('newton', 'न्यूटन'), o('pascal', 'पास्कल'), o('metre', 'मीटर')],
    answerIndex: 1, answer: o('newton', 'न्यूटन') }),
  q({ id: 'c5-m2', chapter: 5, type: 'mcq', level: 'easy',
    text: o('Which of these is a non-contact force?', 'इनमें से कौन असंपर्क बल है?'),
    options: [o('Muscular force', 'पेशीय बल'), o('Friction', 'घर्षण'), o('Magnetic force', 'चुंबकीय बल'), o('Push by hand', 'हाथ से धक्का')],
    answerIndex: 2, answer: o('Magnetic force', 'चुंबकीय बल') }),
  q({ id: 'c5-m3', chapter: 5, type: 'mcq', level: 'medium',
    text: o('A ball rolling on the ground slowly stops because of:', 'ज़मीन पर लुढ़कती गेंद धीरे-धीरे रुक जाती है, इसका कारण है:'),
    options: [o('magnetic force', 'चुंबकीय बल'), o('friction', 'घर्षण'), o('electrostatic force', 'स्थिरवैद्युत बल'), o('muscular force', 'पेशीय बल')],
    answerIndex: 1, answer: o('friction', 'घर्षण') }),
  q({ id: 'c5-m4', chapter: 5, type: 'mcq', level: 'medium',
    text: o('The weight of an object is measured with a:', 'किसी वस्तु का भार मापा जाता है:'),
    options: [o('spring balance', 'कमानीदार तुला से'), o('thermometer', 'तापमापी से'), o('measuring tape', 'मापने वाले फ़ीते से'), o('compass', 'कंपास से')],
    answerIndex: 0, answer: o('spring balance', 'कमानीदार तुला से') }),
  q({ id: 'c5-m5', chapter: 5, type: 'mcq', level: 'hard',
    text: o('A rubbed balloon sticks to a wall. The force involved is:', 'रगड़ा हुआ गुब्बारा दीवार से चिपक जाता है। इसमें कौन-सा बल है?'),
    options: [o('gravitational force', 'गुरुत्वाकर्षण बल'), o('electrostatic force', 'स्थिरवैद्युत बल'), o('magnetic force', 'चुंबकीय बल'), o('frictional force', 'घर्षण बल')],
    answerIndex: 1, answer: o('electrostatic force', 'स्थिरवैद्युत बल') }),
  q({ id: 'c5-s1', chapter: 5, type: 'short', level: 'easy',
    text: o('Give two examples of contact forces.', 'संपर्क बलों के दो उदाहरण दीजिए।'),
    answer: o('Muscular force (pushing a cart); friction (a rolling ball slowing down).', 'पेशीय बल (ठेला धकेलना); घर्षण (लुढ़कती गेंद का धीमा होना)।'),
    steps: [{ text: o('First example', 'पहला उदाहरण'), marks: 1 }, { text: o('Second example', 'दूसरा उदाहरण'), marks: 1 }] }),
  q({ id: 'c5-s2', chapter: 5, type: 'short', level: 'medium',
    text: o('State two effects a force can have on an object.', 'किसी वस्तु पर बल के दो प्रभाव लिखिए।'),
    answer: o('It can change the speed or direction of motion, or change the shape of the object.', 'यह गति की चाल या दिशा बदल सकता है, या वस्तु का आकार बदल सकता है।'),
    steps: [{ text: o('First effect', 'पहला प्रभाव'), marks: 1 }, { text: o('Second effect', 'दूसरा प्रभाव'), marks: 1 }] }),
  q({ id: 'c5-s3', chapter: 5, type: 'short', level: 'medium',
    text: o('Why do things fall to the ground when dropped?', 'छोड़ने पर वस्तुएँ ज़मीन पर क्यों गिरती हैं?'),
    answer: o('The Earth pulls every object towards itself by the gravitational force.', 'पृथ्वी गुरुत्वाकर्षण बल द्वारा हर वस्तु को अपनी ओर खींचती है।'),
    steps: [{ text: o('Names gravitational force', 'गुरुत्वाकर्षण बल का नाम'), marks: 1 }, { text: o('Earth pulls objects towards itself', 'पृथ्वी वस्तुओं को अपनी ओर खींचती है'), marks: 1 }] }),
  q({ id: 'c5-s4', chapter: 5, type: 'short', level: 'hard',
    text: o('Friction is both a friend and a foe. Give one example of each.', 'घर्षण मित्र भी है और शत्रु भी। दोनों का एक-एक उदाहरण दीजिए।'),
    answer: o('Friend: it lets us walk without slipping. Foe: it wears out shoe soles and machine parts.', 'मित्र: इसके कारण हम बिना फिसले चल पाते हैं। शत्रु: इससे जूतों के तले और मशीन के पुर्ज़े घिस जाते हैं।'),
    steps: [{ text: o('Useful example', 'उपयोगी उदाहरण'), marks: 1 }, { text: o('Harmful example', 'हानिकारक उदाहरण'), marks: 1 }] }),
  q({ id: 'c5-n1', chapter: 5, type: 'numerical', level: 'easy',
    text: o('Two children push a box in the same direction with forces of 30 N and 20 N. Find the net force on the box.', 'दो बच्चे एक बक्से को एक ही दिशा में 30 N और 20 N के बल से धकेलते हैं। बक्से पर कुल (परिणामी) बल ज्ञात कीजिए।'),
    answer: o('Forces in the same direction add: 30 N + 20 N = 50 N, in the direction of the push.', 'एक ही दिशा के बल जुड़ते हैं: 30 N + 20 N = 50 N, धकेलने की दिशा में।'),
    steps: [{ text: o('Same direction, so forces add', 'एक ही दिशा, अतः बल जुड़ेंगे'), marks: 1 }, { text: o('30 + 20 = 50', '30 + 20 = 50'), marks: 1 }, { text: o('50 N with direction', '50 N, दिशा सहित'), marks: 1 }] }),
  q({ id: 'c5-n2', chapter: 5, type: 'numerical', level: 'medium',
    text: o('A force of 40 N acts on a cart towards the right and 25 N towards the left. Find the net force and its direction.', 'एक ठेले पर 40 N का बल दाईं ओर और 25 N का बल बाईं ओर लगता है। परिणामी बल और उसकी दिशा ज्ञात कीजिए।'),
    answer: o('Opposite forces subtract: 40 N − 25 N = 15 N towards the right.', 'विपरीत बल घटते हैं: 40 N − 25 N = 15 N दाईं ओर।'),
    steps: [{ text: o('Opposite directions, so subtract', 'विपरीत दिशा, अतः घटाएँगे'), marks: 1 }, { text: o('40 − 25 = 15', '40 − 25 = 15'), marks: 1 }, { text: o('15 N towards the right', '15 N दाईं ओर'), marks: 1 }] }),
  q({ id: 'c5-n3', chapter: 5, type: 'numerical', level: 'hard',
    text: o('A bag has a mass of 5 kg. Find its weight on Earth. (Take g = 10 N/kg)', 'एक थैले का द्रव्यमान 5 kg है। पृथ्वी पर इसका भार ज्ञात कीजिए। (g = 10 N/kg लें)'),
    answer: o('Weight = mass × g = 5 kg × 10 N/kg = 50 N.', 'भार = द्रव्यमान × g = 5 kg × 10 N/kg = 50 N।'),
    steps: [{ text: o('Formula W = m × g', 'सूत्र W = m × g'), marks: 1 }, { text: o('Substitution', 'मान रखना'), marks: 1 }, { text: o('50 N with unit', '50 N, मात्रक सहित'), marks: 1 }] }),
  q({ id: 'c5-l1', chapter: 5, type: 'long', level: 'medium',
    text: o('What are contact and non-contact forces? Explain with two examples of each.', 'संपर्क और असंपर्क बल क्या हैं? प्रत्येक के दो उदाहरणों सहित समझाइए।'),
    answer: o('Contact forces act only when objects touch (muscular force, friction). Non-contact forces act from a distance (magnetic force, gravitational force, electrostatic force).', 'संपर्क बल तभी लगते हैं जब वस्तुएँ छूती हैं (पेशीय बल, घर्षण)। असंपर्क बल दूर से लगते हैं (चुंबकीय बल, गुरुत्वाकर्षण बल, स्थिरवैद्युत बल)।'),
    steps: [{ text: o('Define contact force', 'संपर्क बल की परिभाषा'), marks: 1 }, { text: o('Two contact examples', 'संपर्क बल के दो उदाहरण'), marks: 1.5 }, { text: o('Define non-contact force', 'असंपर्क बल की परिभाषा'), marks: 1 }, { text: o('Two non-contact examples', 'असंपर्क बल के दो उदाहरण'), marks: 1.5 }] }),
  q({ id: 'c5-l2', chapter: 5, type: 'long', level: 'hard',
    text: o('Describe an activity to show that friction depends on the nature of the surface.', 'एक क्रियाकलाप का वर्णन कीजिए जिससे पता चले कि घर्षण सतह की प्रकृति पर निर्भर करता है।'),
    answer: o('Roll the same ball with the same push on a smooth floor, a towel and sand. It travels farthest on the smooth floor and least on sand, so rough surfaces give more friction.', 'एक ही गेंद को समान धक्के से चिकने फ़र्श, तौलिये और रेत पर लुढ़काएँ। चिकने फ़र्श पर यह सबसे दूर और रेत पर सबसे कम जाती है, अतः खुरदरी सतह पर घर्षण अधिक होता है।'),
    steps: [{ text: o('Same ball and push on different surfaces', 'अलग सतहों पर समान गेंद और धक्का'), marks: 2 }, { text: o('Observation of distances', 'दूरी का प्रेक्षण'), marks: 2 }, { text: o('Conclusion', 'निष्कर्ष'), marks: 1 }] }),

  // ───────────── Chapter 6: Pressure, Winds, Storms, and Cyclones ─────────────
  q({ id: 'c6-m1', chapter: 6, type: 'mcq', level: 'easy',
    text: o('Pressure is defined as:', 'दाब की परिभाषा है:'),
    options: [o('force × area', 'बल × क्षेत्रफल'), o('force ÷ area', 'बल ÷ क्षेत्रफल'), o('area ÷ force', 'क्षेत्रफल ÷ बल'), o('force + area', 'बल + क्षेत्रफल')],
    answerIndex: 1, answer: o('force ÷ area', 'बल ÷ क्षेत्रफल') }),
  q({ id: 'c6-m2', chapter: 6, type: 'mcq', level: 'easy',
    text: o('The SI unit of pressure is:', 'दाब का SI मात्रक है:'),
    options: [o('newton', 'न्यूटन'), o('pascal', 'पास्कल'), o('joule', 'जूल'), o('watt', 'वाट')],
    answerIndex: 1, answer: o('pascal', 'पास्कल') }),
  q({ id: 'c6-m3', chapter: 6, type: 'mcq', level: 'medium',
    text: o('Wind moves from:', 'पवन चलती है:'),
    options: [o('low pressure to high pressure', 'कम दाब से अधिक दाब की ओर'), o('high pressure to low pressure', 'अधिक दाब से कम दाब की ओर'), o('only from sea to land', 'केवल समुद्र से स्थल की ओर'), o('only at night', 'केवल रात में')],
    answerIndex: 1, answer: o('high pressure to low pressure', 'अधिक दाब से कम दाब की ओर') }),
  q({ id: 'c6-m4', chapter: 6, type: 'mcq', level: 'medium',
    text: o('The pressure of water in a tank:', 'टंकी में पानी का दाब:'),
    options: [o('decreases with depth', 'गहराई के साथ घटता है'), o('increases with depth', 'गहराई के साथ बढ़ता है'), o('is the same at all depths', 'हर गहराई पर समान रहता है'), o('is zero at the bottom', 'तली पर शून्य होता है')],
    answerIndex: 1, answer: o('increases with depth', 'गहराई के साथ बढ़ता है') }),
  q({ id: 'c6-m5', chapter: 6, type: 'mcq', level: 'hard',
    text: o('A sharp knife cuts better than a blunt one because it:', 'तेज़ चाकू भोथरे चाकू से बेहतर काटता है क्योंकि यह:'),
    options: [o('applies force on a smaller area, giving more pressure', 'कम क्षेत्रफल पर बल लगाकर अधिक दाब देता है'), o('is heavier', 'अधिक भारी होता है'), o('has more friction', 'अधिक घर्षण रखता है'), o('applies force on a larger area', 'अधिक क्षेत्रफल पर बल लगाता है')],
    answerIndex: 0, answer: o('applies force on a smaller area, giving more pressure', 'कम क्षेत्रफल पर बल लगाकर अधिक दाब देता है') }),
  q({ id: 'c6-s1', chapter: 6, type: 'short', level: 'easy',
    text: o('Why are school bags given wide straps?', 'स्कूल बैग में चौड़े पट्टे क्यों लगाए जाते हैं?'),
    answer: o('Wide straps spread the weight over a larger area, so the pressure on the shoulders is less.', 'चौड़े पट्टे भार को अधिक क्षेत्रफल पर फैला देते हैं, जिससे कंधों पर दाब कम होता है।'),
    steps: [{ text: o('Larger area', 'अधिक क्षेत्रफल'), marks: 1 }, { text: o('Less pressure on shoulders', 'कंधों पर कम दाब'), marks: 1 }] }),
  q({ id: 'c6-s2', chapter: 6, type: 'short', level: 'medium',
    text: o('What is atmospheric pressure? Why don\'t we feel crushed by it?', 'वायुमंडलीय दाब क्या है? हम इससे दबते क्यों नहीं?'),
    answer: o('It is the pressure exerted by the air around us. The pressure inside our body balances it.', 'हमारे चारों ओर की वायु द्वारा डाला गया दाब। हमारे शरीर के अंदर का दाब इसे संतुलित कर देता है।'),
    steps: [{ text: o('Definition', 'परिभाषा'), marks: 1 }, { text: o('Balanced by pressure inside body', 'शरीर के अंदर के दाब से संतुलन'), marks: 1 }] }),
  q({ id: 'c6-s3', chapter: 6, type: 'short', level: 'medium',
    text: o('Write two safety measures to take when a cyclone warning is issued.', 'चक्रवात की चेतावनी मिलने पर अपनाए जाने वाले दो सुरक्षा उपाय लिखिए।'),
    answer: o('Move to a safe shelter away from the coast; keep drinking water, food and a torch ready; do not go near the sea.', 'तट से दूर सुरक्षित आश्रय में जाएँ; पीने का पानी, भोजन और टॉर्च तैयार रखें; समुद्र के पास न जाएँ।'),
    steps: [{ text: o('First measure', 'पहला उपाय'), marks: 1 }, { text: o('Second measure', 'दूसरा उपाय'), marks: 1 }] }),
  q({ id: 'c6-s4', chapter: 6, type: 'short', level: 'hard',
    text: o('Why does water spurt out farther from a hole near the bottom of a bottle than from a hole near the top?', 'बोतल में तली के पास के छेद से पानी ऊपर के छेद की तुलना में अधिक दूर तक क्यों निकलता है?'),
    answer: o('Liquid pressure increases with depth, so water at the bottom hole is pushed out with more pressure.', 'द्रव का दाब गहराई के साथ बढ़ता है, इसलिए तली वाले छेद पर पानी अधिक दाब से बाहर निकलता है।'),
    steps: [{ text: o('Pressure increases with depth', 'दाब गहराई के साथ बढ़ता है'), marks: 1 }, { text: o('Hence more push at bottom hole', 'अतः तली के छेद पर अधिक धक्का'), marks: 1 }] }),
  q({ id: 'c6-n1', chapter: 6, type: 'numerical', level: 'easy',
    text: o('A force of 100 N acts on an area of 2 m². Find the pressure.', '2 m² क्षेत्रफल पर 100 N का बल लगता है। दाब ज्ञात कीजिए।'),
    answer: o('Pressure = force ÷ area = 100 N ÷ 2 m² = 50 Pa.', 'दाब = बल ÷ क्षेत्रफल = 100 N ÷ 2 m² = 50 Pa।'),
    steps: [{ text: o('Formula P = F ÷ A', 'सूत्र P = F ÷ A'), marks: 1 }, { text: o('Substitution', 'मान रखना'), marks: 1 }, { text: o('50 Pa with unit', '50 Pa, मात्रक सहित'), marks: 1 }] }),
  q({ id: 'c6-n2', chapter: 6, type: 'numerical', level: 'medium',
    text: o('A box weighing 200 N rests on the floor. Its base area is 0.5 m². Find the pressure it exerts on the floor.', '200 N भार का एक बक्सा फ़र्श पर रखा है। इसके आधार का क्षेत्रफल 0.5 m² है। फ़र्श पर इसके द्वारा डाला गया दाब ज्ञात कीजिए।'),
    answer: o('Pressure = 200 N ÷ 0.5 m² = 400 Pa.', 'दाब = 200 N ÷ 0.5 m² = 400 Pa।'),
    steps: [{ text: o('Formula P = F ÷ A', 'सूत्र P = F ÷ A'), marks: 1 }, { text: o('Substitution', 'मान रखना'), marks: 1 }, { text: o('400 Pa with unit', '400 Pa, मात्रक सहित'), marks: 1 }] }),
  q({ id: 'c6-n3', chapter: 6, type: 'numerical', level: 'medium',
    text: o('A pressure of 500 Pa acts on an area of 4 m². Find the force.', '4 m² क्षेत्रफल पर 500 Pa का दाब लगता है। बल ज्ञात कीजिए।'),
    answer: o('Force = pressure × area = 500 Pa × 4 m² = 2000 N.', 'बल = दाब × क्षेत्रफल = 500 Pa × 4 m² = 2000 N।'),
    steps: [{ text: o('Formula F = P × A', 'सूत्र F = P × A'), marks: 1 }, { text: o('Substitution', 'मान रखना'), marks: 1 }, { text: o('2000 N with unit', '2000 N, मात्रक सहित'), marks: 1 }] }),
  q({ id: 'c6-n4', chapter: 6, type: 'numerical', level: 'hard',
    text: o('The same force of 20 N is applied with a blunt pin (tip area 0.01 m²) and a sharp pin (tip area 0.0001 m²). Find the pressure in each case. Which pin goes in more easily?', '20 N का समान बल एक भोथरी पिन (नोक का क्षेत्रफल 0.01 m²) और एक नुकीली पिन (नोक का क्षेत्रफल 0.0001 m²) से लगाया जाता है। दोनों स्थितियों में दाब ज्ञात कीजिए। कौन-सी पिन आसानी से घुसेगी?'),
    answer: o('Blunt: 20 ÷ 0.01 = 2000 Pa. Sharp: 20 ÷ 0.0001 = 200000 Pa. The sharp pin goes in more easily because it exerts more pressure.', 'भोथरी: 20 ÷ 0.01 = 2000 Pa। नुकीली: 20 ÷ 0.0001 = 200000 Pa। नुकीली पिन आसानी से घुसेगी क्योंकि यह अधिक दाब डालती है।'),
    steps: [{ text: o('Blunt pin pressure', 'भोथरी पिन का दाब'), marks: 1 }, { text: o('Sharp pin pressure', 'नुकीली पिन का दाब'), marks: 1 }, { text: o('Conclusion', 'निष्कर्ष'), marks: 1 }] }),
  q({ id: 'c6-l1', chapter: 6, type: 'long', level: 'medium',
    text: o('How is a cyclone formed? Write two harmful effects of cyclones.', 'चक्रवात कैसे बनता है? चक्रवात के दो हानिकारक प्रभाव लिखिए।'),
    answer: o('Warm moist air over the sea rises, creating low pressure. Air rushes in and starts spinning; the process repeats and a cyclone forms. Effects: strong winds damage houses and trees; heavy rain and storm surge cause floods.', 'समुद्र के ऊपर की गर्म नम वायु ऊपर उठती है, जिससे कम दाब बनता है। आसपास की वायु तेज़ी से आती है और घूमने लगती है; यह क्रिया दोहराई जाती है और चक्रवात बनता है। प्रभाव: तेज़ हवाएँ घरों और पेड़ों को नुकसान पहुँचाती हैं; भारी वर्षा और ज्वारीय लहरों से बाढ़ आती है।'),
    steps: [{ text: o('Warm moist air rises, low pressure', 'गर्म नम वायु का उठना, कम दाब'), marks: 1 }, { text: o('Air rushes in and spins', 'वायु का तेज़ी से आना और घूमना'), marks: 1 }, { text: o('Process repeats, cyclone forms', 'प्रक्रिया दोहराना, चक्रवात बनना'), marks: 1 }, { text: o('Two harmful effects', 'दो हानिकारक प्रभाव'), marks: 2 }] }),
  q({ id: 'c6-l2', chapter: 6, type: 'long', level: 'hard',
    text: o('Describe an activity to show that liquids exert pressure on the walls of their container.', 'एक क्रियाकलाप का वर्णन कीजिए जिससे पता चले कि द्रव अपने पात्र की दीवारों पर दाब डालते हैं।'),
    answer: o('Make holes at the same height around a plastic bottle and fill it with water. Water comes out of every hole sideways, showing that water presses on the walls in all directions.', 'एक प्लास्टिक की बोतल में चारों ओर समान ऊँचाई पर छेद करें और उसमें पानी भरें। हर छेद से पानी बग़ल में निकलता है, जो दिखाता है कि पानी दीवारों पर सभी दिशाओं में दाब डालता है।'),
    steps: [{ text: o('Setup with holes at same height', 'समान ऊँचाई पर छेद की व्यवस्था'), marks: 2 }, { text: o('Observation', 'प्रेक्षण'), marks: 2 }, { text: o('Conclusion', 'निष्कर्ष'), marks: 1 }] }),
  // ───────────── Fill in the blanks and match the following ─────────────
  q({ id: 'c4-f1', chapter: 4, type: 'fill', level: 'easy',
    text: o('An electric bell works on the ________ effect of electric current.', 'विद्युत घंटी विद्युत धारा के ________ प्रभाव पर काम करती है।'),
    answer: o('magnetic', 'चुंबकीय'), steps: [{ text: o('magnetic', 'चुंबकीय'), marks: 1 }] }),
  q({ id: 'c4-f2', chapter: 4, type: 'fill', level: 'medium',
    text: o('A fuse wire melts and breaks the circuit when too much ________ flows through it.', 'जब बहुत अधिक ________ बहती है तो फ़्यूज़ का तार पिघलकर परिपथ तोड़ देता है।'),
    answer: o('current', 'धारा'), steps: [{ text: o('current', 'धारा'), marks: 1 }] }),
  q({ id: 'c4-t1', chapter: 4, type: 'match', level: 'easy',
    text: o('Match the items in Column A with Column B.', 'स्तंभ A को स्तंभ B से सही मिलाइए।'),
    pairs: [
      { left: o('Electric iron', 'विद्युत इस्त्री'), right: o('Heating effect of current', 'धारा का ऊष्मीय प्रभाव') },
      { left: o('Electromagnet', 'विद्युत चुंबक'), right: o('Magnetism only while current flows', 'धारा बहने तक ही चुंबकत्व') },
      { left: o('Fuse', 'फ़्यूज़'), right: o('Melts when current is too high', 'अधिक धारा पर पिघल जाता है') },
      { left: o('Compass needle', 'कंपास की सुई'), right: o('Deflects near a current-carrying wire', 'धारावाही तार के पास विक्षेपित होती है') },
    ],
    answer: o('Each item matched with its pair', 'हर पद का सही मिलान'), steps: [] }),
  q({ id: 'c5-f1', chapter: 5, type: 'fill', level: 'easy',
    text: o('A push or a pull on an object is called a ________.', 'किसी वस्तु पर धक्का या खिंचाव ________ कहलाता है।'),
    answer: o('force', 'बल'), steps: [{ text: o('force', 'बल'), marks: 1 }] }),
  q({ id: 'c5-f2', chapter: 5, type: 'fill', level: 'medium',
    text: o('The force that opposes motion between two surfaces in contact is called ________.', 'संपर्क में आई दो सतहों के बीच गति का विरोध करने वाला बल ________ कहलाता है।'),
    answer: o('friction', 'घर्षण'), steps: [{ text: o('friction', 'घर्षण'), marks: 1 }] }),
  q({ id: 'c5-t1', chapter: 5, type: 'match', level: 'easy',
    text: o('Match the force in Column A with the example in Column B.', 'स्तंभ A के बल को स्तंभ B के उदाहरण से मिलाइए।'),
    pairs: [
      { left: o('Magnetic force', 'चुंबकीय बल'), right: o('A magnet pulls an iron nail', 'चुंबक लोहे की कील को खींचता है') },
      { left: o('Friction', 'घर्षण'), right: o('A rolling ball slows down on grass', 'घास पर लुढ़कती गेंद धीमी हो जाती है') },
      { left: o('Gravitational force', 'गुरुत्वाकर्षण बल'), right: o('A fruit falls from a tree', 'पेड़ से फल गिरता है') },
      { left: o('Muscular force', 'पेशीय बल'), right: o('Lifting a school bag', 'स्कूल का बस्ता उठाना') },
    ],
    answer: o('Each force matched with its example', 'हर बल का सही उदाहरण'), steps: [] }),
  q({ id: 'c6-f1', chapter: 6, type: 'fill', level: 'easy',
    text: o('Pressure is the force acting per unit ________.', 'प्रति इकाई ________ पर लगने वाले बल को दाब कहते हैं।'),
    answer: o('area', 'क्षेत्रफल'), steps: [{ text: o('area', 'क्षेत्रफल'), marks: 1 }] }),
  q({ id: 'c6-f2', chapter: 6, type: 'fill', level: 'easy',
    text: o('The SI unit of pressure is the ________.', 'दाब का SI मात्रक ________ है।'),
    answer: o('pascal (Pa)', 'पास्कल (Pa)'), steps: [{ text: o('pascal', 'पास्कल'), marks: 1 }] }),
  q({ id: 'c6-t1', chapter: 6, type: 'match', level: 'medium',
    text: o('Match the items in Column A with Column B.', 'स्तंभ A को स्तंभ B से सही मिलाइए।'),
    pairs: [
      { left: o('Cyclone', 'चक्रवात'), right: o('Low-pressure centre with spinning winds', 'घूमती हवाओं वाला कम दाब का केंद्र') },
      { left: o('Anemometer', 'पवनवेगमापी'), right: o('Measures wind speed', 'पवन की गति मापता है') },
      { left: o('Pascal', 'पास्कल'), right: o('Unit of pressure', 'दाब का मात्रक') },
      { left: o('Wind', 'पवन'), right: o('Moving air', 'गतिशील वायु') },
    ],
    answer: o('Each item matched with its pair', 'हर पद का सही मिलान'), steps: [] }),
]

export const chapterTitle = (n: number) => CHAPTERS.find(c => c.n === n)?.title

// ───────────── A bank that grows ─────────────
// The hand-written questions above are the starting bank. When a teacher asks for a class, subject
// or chapter that is not here, the server asks a language model to write questions once, stores
// them, and sends them back as a pack. BANK, CHAPTERS and BOOK then hold that pack.

export interface Pack {
  classLevel: number
  subject: string // slug, like "maths"
  subjectLabel: Bilingual
  chapters: Chapter[]
  questions: Question[]
}

const BUILTIN: Pack = { classLevel: 8, subject: 'science', subjectLabel: { ...BOOK.subject }, chapters: [...CHAPTERS], questions: [...BANK] }

/** Every question ever loaded, so a paper can always find its questions. */
export const ALL = new Map<string, Question>(BANK.map(q => [q.id, q]))

const SUBJECTS: [RegExp, string][] = [
  [/^(science|vigyan|विज्ञान|sci)$/, 'science'],
  [/^(maths?|mathematics|ganit|गणित)$/, 'maths'],
  [/^(hindi|हिंदी|हिन्दी)$/, 'hindi'],
  [/^(english|angrezi|अंग्रेज़ी|अंग्रेजी)$/, 'english'],
  [/^(sst|social|social science|social studies|samajik vigyan|सामाजिक विज्ञान)$/, 'social-science'],
]
/** "Mathematics", "ganit" and "Maths" are one subject. */
export function subjectSlug(s: string): string {
  const t = s.trim().toLowerCase()
  for (const [re, slug] of SUBJECTS) if (re.test(t)) return slug
  return t.replace(/[^a-z0-9\u0900-\u097f]+/g, '-').replace(/^-|-$/g, '') || 'science'
}

export const packKey = (classLevel: number, subject: string) => `${classLevel}-${subject}`
export const builtinCounts = () => {
  const out: Record<number, Record<QType, number>> = {}
  for (const q of BUILTIN.questions) (out[q.chapter] ??= { mcq: 0, fill: 0, match: 0, short: 0, numerical: 0, long: 0 })[q.type]++
  return out
}

/** Make a pack the active bank. The hand-written questions stay part of Class 8 Science. */
export function loadPack(p: Pack) {
  const builtin = packKey(p.classLevel, p.subject) === packKey(BUILTIN.classLevel, BUILTIN.subject)
  const questions = builtin ? [...BUILTIN.questions, ...p.questions.filter(q => !BUILTIN.questions.some(b => b.id === q.id))] : p.questions
  const chapters = builtin ? [...BUILTIN.chapters, ...p.chapters.filter(c => !BUILTIN.chapters.some(b => b.n === c.n))] : p.chapters
  BOOK.classLevel = p.classLevel
  BOOK.slug = p.subject
  BOOK.subject = builtin ? BUILTIN.subjectLabel : p.subjectLabel
  BOOK.book = builtin ? 'NCERT Curiosity (2025-26)' : 'Written on request'
  CHAPTERS.splice(0, CHAPTERS.length, ...[...chapters].sort((a, b) => a.n - b.n))
  BANK.splice(0, BANK.length, ...questions)
  for (const q of questions) ALL.set(q.id, q)
}

/** Back to the starting bank (used by tests). */
export const resetBank = () => loadPack({ ...BUILTIN, questions: [], chapters: [] })

/** The right column of a match question in the order it is printed: shuffled, but the same every time for that question. */
export function matchOrder(q: Question): number[] {
  const n = q.pairs?.length ?? 0
  const idx = Array.from({ length: n }, (_, i) => i)
  let h = 0
  for (const ch of q.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  for (let i = n - 1; i > 0; i--) { h = (h * 1103515245 + 12345) >>> 0; const j = h % (i + 1); [idx[i], idx[j]] = [idx[j], idx[i]] }
  // never print a pair straight across: that gives the answer away
  if (n > 1 && idx.some((v, i) => v === i)) { const r = idx.map((_, i) => idx[(i + 1) % n]); if (!r.some((v, i) => v === i)) return r; return idx.map((_, i) => (i + 1) % n) }
  return idx
}
