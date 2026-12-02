export interface BookInfo {
  id: string
  name: string
  chapters: number
  aliases: string[]
}

// Aliases are matched case-insensitively with spaces and periods removed.
// The canonical name and USFM id are always accepted in addition to these.
const b = (id: string, name: string, chapters: number, ...aliases: string[]): BookInfo => ({
  id,
  name,
  chapters,
  aliases,
})

export const BOOKS: BookInfo[] = [
  b('GEN', 'Genesis', 50, 'gen', 'ge', 'gn'),
  b('EXO', 'Exodus', 40, 'exod', 'ex', 'exo'),
  b('LEV', 'Leviticus', 27, 'lev', 'le', 'lv'),
  b('NUM', 'Numbers', 36, 'num', 'nu', 'nm'),
  b('DEU', 'Deuteronomy', 34, 'deut', 'dt', 'de'),
  b('JOS', 'Joshua', 24, 'josh', 'jos'),
  b('JDG', 'Judges', 21, 'judg', 'jdg', 'jg'),
  b('RUT', 'Ruth', 4, 'ru', 'rth'),
  b('1SA', '1 Samuel', 31, '1sam', '1sm', '1s', 'firstsamuel'),
  b('2SA', '2 Samuel', 24, '2sam', '2sm', '2s', 'secondsamuel'),
  b('1KI', '1 Kings', 22, '1kgs', '1k', 'firstkings'),
  b('2KI', '2 Kings', 25, '2kgs', '2k', 'secondkings'),
  b('1CH', '1 Chronicles', 29, '1chron', '1chr', 'firstchronicles'),
  b('2CH', '2 Chronicles', 36, '2chron', '2chr', 'secondchronicles'),
  b('EZR', 'Ezra', 10, 'ezr'),
  b('NEH', 'Nehemiah', 13, 'neh', 'ne'),
  b('EST', 'Esther', 10, 'esth', 'es'),
  b('JOB', 'Job', 42, 'jb'),
  b('PSA', 'Psalms', 150, 'psalm', 'ps', 'psa', 'pslm', 'pss'),
  b('PRO', 'Proverbs', 31, 'prov', 'pr', 'prv'),
  b('ECC', 'Ecclesiastes', 12, 'eccl', 'eccles', 'ecc', 'qoheleth'),
  b('SNG', 'Song of Solomon', 8, 'songofsongs', 'song', 'sos', 'sng', 'canticles', 'songofsol'),
  b('ISA', 'Isaiah', 66, 'isa', 'is'),
  b('JER', 'Jeremiah', 52, 'jer', 'jr'),
  b('LAM', 'Lamentations', 5, 'lam', 'la'),
  b('EZK', 'Ezekiel', 48, 'ezek', 'eze', 'ezk'),
  b('DAN', 'Daniel', 12, 'dan', 'dn'),
  b('HOS', 'Hosea', 14, 'hos', 'ho'),
  b('JOL', 'Joel', 3, 'joe', 'jl'),
  b('AMO', 'Amos', 9, 'am', 'amo'),
  b('OBA', 'Obadiah', 1, 'obad', 'ob'),
  b('JON', 'Jonah', 4, 'jnh'),
  b('MIC', 'Micah', 7, 'mic', 'mc'),
  b('NAM', 'Nahum', 3, 'nah', 'na'),
  b('HAB', 'Habakkuk', 3, 'hab', 'hb'),
  b('ZEP', 'Zephaniah', 3, 'zeph', 'zep', 'zp'),
  b('HAG', 'Haggai', 2, 'hag', 'hg'),
  b('ZEC', 'Zechariah', 14, 'zech', 'zec', 'zc'),
  b('MAL', 'Malachi', 4, 'mal', 'ml'),
  b('MAT', 'Matthew', 28, 'matt', 'mt'),
  b('MRK', 'Mark', 16, 'mar', 'mk', 'mr'),
  b('LUK', 'Luke', 24, 'lk', 'lu'),
  b('JHN', 'John', 21, 'joh', 'jn'),
  b('ACT', 'Acts', 28, 'ac', 'actsoftheapostles'),
  b('ROM', 'Romans', 16, 'rom', 'ro', 'rm'),
  b('1CO', '1 Corinthians', 16, '1cor', '1co', 'firstcorinthians'),
  b('2CO', '2 Corinthians', 13, '2cor', '2co', 'secondcorinthians'),
  b('GAL', 'Galatians', 6, 'gal', 'ga'),
  b('EPH', 'Ephesians', 6, 'eph', 'ep'),
  b('PHP', 'Philippians', 4, 'phil', 'php', 'pp'),
  b('COL', 'Colossians', 4, 'col', 'co'),
  b('1TH', '1 Thessalonians', 5, '1thess', '1thes', '1th', 'firstthessalonians'),
  b('2TH', '2 Thessalonians', 3, '2thess', '2thes', '2th', 'secondthessalonians'),
  b('1TI', '1 Timothy', 6, '1tim', '1ti', 'firsttimothy'),
  b('2TI', '2 Timothy', 4, '2tim', '2ti', 'secondtimothy'),
  b('TIT', 'Titus', 3, 'tit', 'ti'),
  b('PHM', 'Philemon', 1, 'philem', 'phm', 'pm'),
  b('HEB', 'Hebrews', 13, 'heb'),
  b('JAS', 'James', 5, 'jas', 'jm'),
  b('1PE', '1 Peter', 5, '1pet', '1pe', '1pt', 'firstpeter'),
  b('2PE', '2 Peter', 3, '2pet', '2pe', '2pt', 'secondpeter'),
  b('1JN', '1 John', 5, '1joh', '1jn', '1j', 'firstjohn'),
  b('2JN', '2 John', 1, '2joh', '2jn', '2j', 'secondjohn'),
  b('3JN', '3 John', 1, '3joh', '3jn', '3j', 'thirdjohn'),
  b('JUD', 'Jude', 1, 'jud', 'jd'),
  b('REV', 'Revelation', 22, 'rev', 're', 'revelationofjohn', 'apocalypse'),
]

// Deuterocanon ids accepted by parseRef only (not human-name lookup).
export const DEUTERO_IDS = ['TOB', 'JDT', '1MA', '2MA', 'WIS', 'SIR', 'BAR']

export const BOOK_IDS = new Set<string>([...BOOKS.map(x => x.id), ...DEUTERO_IDS])

const norm = (s: string) => s.toLowerCase().replace(/[\s.]/g, '')

const BY_NAME = new Map<string, string>()
for (const bk of BOOKS) {
  for (const key of [bk.id, bk.name, ...bk.aliases]) BY_NAME.set(norm(key), bk.id)
}

export function bookIdFromName(name: string): string | null {
  return BY_NAME.get(norm(name)) ?? null
}
