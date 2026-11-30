// Turns whatever the teacher said (English, Hinglish in Latin script, or Hindi in Devanagari)
// into one lowercase Latin token stream the parser can read. Numbers become digits.

const DEVANAGARI_DIGITS: Record<string, string> = {
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4', '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
}

// Devanagari words the parser cares about → Latin spelling used everywhere else.
// Longest first so "पाँचवाँ" wins over "पाँच".
const DEVANAGARI_WORDS: [string, string][] = ([
  ['बहुविकल्पीय', 'mcq'], ['रिक्त', 'rikt'], ['स्थान', 'sthan'], ['खाली', 'khali'], ['जगह', 'jagah'], ['मिलान', 'milan'], ['सुमेलित', 'sumelit'], ['फिल', 'fill'], ['ब्लैंक्स', 'blanks'], ['ब्लैंक', 'blank'], ['मैच', 'match'], ['कीजिए', 'kijiye'], ['करो', 'karo'], ['संख्यात्मक', 'numerical'], ['न्यूमेरिकल', 'numerical'], ['लघु', 'short'], ['दीर्घ', 'long'],
  ['प्रश्नपत्र', 'paper'], ['प्रश्न', 'prashn'], ['सवाल', 'sawaal'], ['पेपर', 'paper'], ['अध्याय', 'chapter'], ['चैप्टर', 'chapter'],
  ['कक्षा', 'class'], ['क्लास', 'class'], ['विज्ञान', 'science'], ['साइंस', 'science'], ['अंक', 'ank'], ['नंबर', 'number'], ['मार्क्स', 'marks'],
  ['हटाओ', 'hatao'], ['हटा', 'hata'], ['बदलो', 'badlo'], ['बदल', 'badal'], ['जोड़ो', 'jodo'], ['जोड़', 'jod'], ['डालो', 'daalo'], ['डाल', 'daal'],
  ['आसान', 'aasaan'], ['सरल', 'aasaan'], ['कठिन', 'kathin'], ['मुश्किल', 'mushkil'], ['मुश्किल', 'mushkil'],
  ['हाँ', 'haan'], ['हां', 'haan'], ['जी', 'ji'], ['ठीक', 'theek'], ['नहीं', 'nahi'], ['नही', 'nahi'], ['रहने', 'rehne'],
  ['वापस', 'wapas'], ['पिछला', 'pichla'], ['पढ़ो', 'padho'], ['पढ़कर', 'padhkar'], ['सुनाओ', 'sunao'], ['बताओ', 'batao'],
  ['क्या', 'kya'], ['बदला', 'badla'], ['कुल', 'kul'], ['टोटल', 'total'], ['कितना', 'kitna'], ['कितने', 'kitne'],
  ['हिंदी', 'hindi'], ['हिन्दी', 'hindi'], ['अंग्रेज़ी', 'english'], ['अंग्रेजी', 'english'], ['इंग्लिश', 'english'], ['द्विभाषी', 'bilingual'], ['दोनों', 'dono'],
  ['मिनट', 'minute'], ['घंटे', 'ghante'], ['घंटा', 'ghanta'], ['और', 'aur'], ['से', 'se'], ['का', 'ka'], ['की', 'ki'], ['के', 'ke'], ['को', 'ko'], ['में', 'mein'],
  ['एक', '1'], ['दो', 'do'], ['तीन', '3'], ['चार', '4'], ['पाँच', '5'], ['पांच', '5'], ['छह', '6'], ['छः', '6'], ['सात', '7'], ['आठ', '8'], ['नौ', '9'], ['दस', '10'],
  ['ग्यारह', '11'], ['बारह', '12'], ['तेरह', '13'], ['चौदह', '14'], ['पंद्रह', '15'], ['सोलह', '16'], ['सत्रह', '17'], ['अठारह', '18'], ['उन्नीस', '19'], ['बीस', '20'],
  ['पच्चीस', '25'], ['तीस', '30'], ['चालीस', '40'], ['पचास', '50'], ['साठ', '60'], ['सत्तर', '70'], ['अस्सी', '80'],
  ['पहला', 'pehla'], ['पहले', 'pehle'], ['दूसरा', 'doosra'], ['दूसरे', 'doosre'], ['तीसरा', 'teesra'], ['तीसरे', 'teesre'], ['चौथा', 'chautha'], ['चौथे', 'chauthe'],
  ['पाँचवाँ', 'paanchva'], ['पांचवा', 'paanchva'], ['पाँचवें', 'paanchve'], ['छठा', 'chhatha'], ['सातवाँ', 'saatva'], ['आठवाँ', 'aathva'], ['आखिरी', 'aakhri'], ['आख़िरी', 'aakhri'],
  ['रोल', 'roll'], ['अगला', 'agla'], ['अगली', 'agli'], ['पिछली', 'pichli'], ['शून्य', 'shunya'], ['ज़ीरो', 'zero'], ['जीरो', 'zero'], ['पूरे', 'poore'], ['पूरा', 'poora'],
  ['छोड़ा', 'chhoda'], ['छोड़', 'chhod'], ['लिखा', 'likha'], ['सेव', 'save'], ['कॉपी', 'copy'], ['कॉपियाँ', 'copies'], ['रिपोर्ट', 'report'], ['मदद', 'madad'], ['कमज़ोर', 'kamzor'], ['कमजोर', 'kamzor'],
  ['संस्कृत', 'sanskrit'], ['गणित', 'maths'], ['मैथ्स', 'maths'], ['मैथ', 'maths'], ['सामाजिक', 'social'], ['सोशल', 'social'], ['इतिहास', 'history'], ['भूगोल', 'geography'],
  ['नागरिक', 'civics'], ['पर्यावरण', 'evs'], ['ईवीएस', 'evs'], ['कंप्यूटर', 'computer'], ['कम्प्यूटर', 'computer'], ['भौतिकी', 'physics'], ['रसायन', 'chemistry'], ['जीव', 'biology'],
  ['अर्थशास्त्र', 'economics'], ['उर्दू', 'urdu'], ['पंजाबी', 'punjabi'], ['मराठी', 'marathi'], ['बांग्ला', 'bangla'], ['तमिल', 'tamil'], ['तेलुगु', 'telugu'], ['गुजराती', 'gujarati'],
  ['पहली', 'pehli'], ['दूसरी', 'doosri'], ['तीसरी', 'teesri'], ['चौथी', 'chauthi'], ['पाँचवीं', 'paanchvi'], ['पांचवीं', 'paanchvi'], ['छठी', 'chhathi'], ['सातवीं', 'saatvi'],
  ['आठवीं', 'aathvi'], ['नौवीं', 'nauvi'], ['नवीं', 'nauvi'], ['दसवीं', 'dasvi'], ['ग्यारहवीं', 'gyarahvi'], ['बारहवीं', 'barahvi'],
  ['आप', 'aap'], ['आपकी', 'aapki'], ['तय', 'tay'], ['कुछ', 'kuch'], ['भी', 'bhi'], ['मर्ज़ी', 'marzi'], ['मर्जी', 'marzi'], ['जो', 'jo'], ['लगे', 'lage'], ['सही', 'sahi'], ['जैसा', 'jaisa'],
  ['अपने', 'apne'], ['हिसाब', 'hisab'], ['देख', 'dekh'], ['लो', 'lo'], ['तुम', 'tum'], ['ही', 'hi'], ['कर', 'kar'],
  ['नए', 'naye'], ['नये', 'naye'], ['खुद', 'khud'], ['लिखो', 'likho'], ['बैंक', 'bank'],
  ['आधा', 'aadha'], ['डेढ़', 'dedh'], ['ढाई', 'dhai'], ['साढ़े', 'saadhe'], ['सेक्शन', 'section'], ['खंड', 'section'], ['नया', 'naya'], ['और', 'aur'],
] as [string, string][]).sort((a, b) => b[0].length - a[0].length)

// Number words (English + Hinglish romanised) → value.
const NUMBER_WORDS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
  thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100,
  ek: 1, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, chhah: 6, chah: 6, saat: 7, aath: 8, nau: 9, das: 10,
  gyarah: 11, barah: 12, baarah: 12, terah: 13, chaudah: 14, pandrah: 15, solah: 16, satrah: 17, atharah: 18, unnis: 19, bees: 20,
  pachees: 25, pachchis: 25, tees: 30, chalis: 40, chaalis: 40, pachaas: 50, pachas: 50, saath: 60, sattar: 70, assi: 80,
}
// "do" is both Hindi 2 and English "do". Only read it as 2 when a number is expected (see parseNumberAt).

const ORDINALS: Record<string, number> = {
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
  pehla: 1, pehle: 1, pahla: 1, doosra: 2, doosre: 2, dusra: 2, dusre: 2, teesra: 3, teesre: 3, tisra: 3, chautha: 4, chauthe: 4,
  paanchva: 5, paanchve: 5, panchva: 5, chhatha: 6, chhathe: 6, saatva: 7, saatve: 7, aathva: 8, aathve: 8,
  '1st': 1, '2nd': 2, '3rd': 3, '4th': 4, '5th': 5, '6th': 6, '7th': 7, '8th': 8, '9th': 9, '10th': 10,
}

export function normalize(raw: string): string {
  let s = raw.normalize('NFC')
  for (const [d, l] of Object.entries(DEVANAGARI_DIGITS)) s = s.split(d).join(l)
  for (const [dev, lat] of DEVANAGARI_WORDS) s = s.split(dev).join(` ${lat} `)
  s = s.toLowerCase()
  s = s.replace(/[’']/g, '')
  s = s.replace(/(^|[^a-z])q\s*\.?\s*(\d+)/g, '$1 q $2 ') // "Q3", "q.3" → "q 3"
  s = s.replace(/(\d+)\s*(st|nd|rd|th)\b/g, '$1$2')
  s = s.replace(/[^a-z0-9.\s]/g, ' ')
  s = s.replace(/\.(?!\d)/g, ' ') // keep 3.5, drop a full stop
  s = s.replace(/\s+/g, ' ').trim()
  return s
}

export const tokens = (s: string) => (s ? s.split(' ') : [])

/** Reads a number starting at tokens[i]. Handles digits, words, "saadhe teen" (3.5), "dedh" (1.5), "dhai" (2.5), "aadha" (0.5), "do" as 2. */
export function parseNumberAt(t: string[], i: number, allowDo = true): { value: number; len: number } | null {
  const w = t[i]
  if (w === undefined) return null
  if (/^\d+(\.\d+)?$/.test(w)) return { value: parseFloat(w), len: 1 }
  if (w === 'dedh' || w === 'derh') return { value: 1.5, len: 1 }
  if (w === 'dhai' || w === 'dhaai') return { value: 2.5, len: 1 }
  if (w === 'aadha' || w === 'adha' || w === 'half') return { value: 0.5, len: 1 }
  if (w === 'saadhe' || w === 'sadhe') {
    const n = parseNumberAt(t, i + 1, allowDo)
    if (n) return { value: n.value + 0.5, len: 1 + n.len }
  }
  if (w === 'do' && allowDo) return { value: 2, len: 1 }
  if (w in NUMBER_WORDS) {
    let v = NUMBER_WORDS[w]
    // "twenty five"
    const next = t[i + 1]
    if (v >= 20 && v % 10 === 0 && next && next in NUMBER_WORDS && NUMBER_WORDS[next] < 10) return { value: v + NUMBER_WORDS[next], len: 2 }
    return { value: v, len: 1 }
  }
  return null
}

export function ordinalValue(w: string | undefined): number | null {
  if (!w) return null
  return w in ORDINALS ? ORDINALS[w] : null
}

/** Which language the teacher seems to be using: 'hi' for Hindi/Hinglish, 'en' for clear English, null if it can't tell. */
export function guessLang(raw: string): 'hi' | 'en' | null {
  if (/[\u0900-\u097F]/.test(raw)) return 'hi'
  const t = tokens(normalize(raw))
  const hin = new Set(['karo', 'kar', 'do', 'hatao', 'badlo', 'badal', 'jodo', 'daalo', 'wala', 'wale', 'ka', 'ki', 'ke', 'ko', 'mein', 'se', 'aur', 'haan', 'nahi', 'theek', 'hai', 'hain', 'kya', 'sawaal', 'prashn', 'bana', 'banao', 'chahiye', 'thoda', 'aasaan', 'wapas', 'padho', 'sunao', 'batao', 'pe', 'par', 'likha', 'hua', 'hue', 'dena', 'agla', 'pichla', 'ek', 'teen', 'chaar', 'saadhe', 'dedh', 'dhai', 'bhi', 'sab', 'mujhe', 'yeh', 'ye', 'woh', 'dono', 'zara', 'abhi'])
  const eng = new Set(['the', 'make', 'please', 'with', 'from', 'replace', 'remove', 'add', 'question', 'questions', 'marks', 'paper', 'chapter', 'chapters', 'and', 'what', 'is', 'it', 'one', 'two', 'three', 'four', 'five', 'easier', 'harder', 'save', 'next', 'yes', 'no', 'english', 'class', 'report', 'swap', 'read', 'total'])
  const h = t.filter(w => hin.has(w)).length
  const e = t.filter(w => eng.has(w)).length
  if (h >= 2 && h >= e) return 'hi'
  if (e >= 2 && h === 0) return 'en'
  return null
}

export const looksHindi = (raw: string) => guessLang(raw) === 'hi'
