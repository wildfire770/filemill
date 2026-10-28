// Ctrl+K search (FM-100): find a tool, a format or an action by the words people actually use.
// Pure functions over the existing TOOLS and FMTS lists, so nothing here can drift from them.

// Everyday words for each tool or format id. Lower case; matched as word starts.
export const SYNONYMS = {
  crop: ['square', 'frame', 'rotate', 'turn', 'flip', 'mirror', 'straighten', 'grayscale', 'greyscale', 'black and white', 'ratio'],
  resize: ['smaller', 'scale', 'dimensions', 'width', 'height', 'pixels', 'px', 'thumbnail', 'shrink picture'],
  compress: ['smaller', 'shrink', 'reduce', 'file size', 'mb', 'email', 'attachment', 'too big', 'under 2 mb', 'target size', 'size limit', 'upload limit', 'job portal'],
  clean: ['gps', 'location', 'privacy', 'exif', 'metadata', 'camera data', 'strip'],
  trim: ['transparent', 'edges', 'borders', 'whitespace', 'empty space'],
  cutout: ['lasso', 'cut out', 'remove background', 'background', 'magic wand', 'select', 'isolate'],
  trace: ['svg', 'vector', 'vectorise', 'vectorize', 'logo', 'signature', 'scalable'],
  adjust: ['brightness', 'brighter', 'darker', 'contrast', 'colour', 'color', 'warm', 'warmth', 'saturation', 'vivid', 'black and white'],
  rename: ['names', 'file names', 'batch', 'numbering', 'number', 'date'],
  pages: ['reorder', 'organise', 'organize', 'rotate pages', 'delete pages', 'remove pages', 'move pages', 'order'],
  split: ['extract', 'pull out', 'separate', 'break up', 'single pages'],
  protect: ['password', 'watermark', 'page numbers', 'lock', 'secure', 'draft', 'confidential'],
  blur: ['blur', 'pixelate', 'hide face', 'faces', 'number plate', 'licence plate', 'license plate', 'censor photo', 'mosaic', 'anonymise', 'anonymize'],
  ocr: ['ocr', 'searchable', 'scan', 'scanned', 'text recognition', 'search a pdf', 'select text', 'pdf/a'],
  text: ['copy text', 'text from image', 'text from picture', 'extract text', 'ocr', 'read text', 'screenshot text', 'photo of a document'],
  sign: ['signature', 'e-sign', 'esign', 'initials', 'docusign', 'contract', 'agreement', 'autograph', 'date'],
  redact: ['black out', 'blackout', 'hide', 'censor', 'remove names', 'phone numbers', 'email addresses', 'account numbers', 'privacy'],
  pdfcompress: ['smaller pdf', 'shrink pdf', 'reduce pdf', 'email', 'attachment', 'too big', 'under 2 mb', 'target size', 'size limit', 'upload limit', 'form'],
  png: ['transparent', 'screenshot', 'lossless', 'heic', 'iphone'],
  jpg: ['jpeg', 'photo', 'picture', 'heic', 'iphone', 'smaller'],
  webp: ['web', 'website', 'smallest'],
  pdf: ['document', 'print', 'scan'],
  tiff: ['tif', 'print', 'archive'],
  gif: ['animation'],
  bmp: ['bitmap', 'old software'],
  ico: ['icon', 'favicon', 'windows icon'],
  combine: ['merge', 'join', 'combine', 'one pdf', 'together', 'several', 'multiple'],
  add: ['upload', 'open', 'add', 'choose files', 'files'],
  jobs: ['history', 'recent', 'my jobs', 'previous'],
  usage: ['usage', 'audit', 'log', 'admin', 'statistics', 'stats'],
  branding: ['brand', 'logo', 'colour', 'color', 'company name'],
  about: ['about', 'help', 'what is', 'it', 'install', 'setup'],
  theme: ['dark', 'light', 'theme', 'night'],
};

const norm = s => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// How well one item matches the query: each word must match somewhere (else 0); earlier, fuller matches score higher.
export function score(item, query) {
  const words = norm(query).split(' ').filter(Boolean);
  if (!words.length) return 0;
  const label = norm(item.label), sub = norm(item.sub || ''), syn = (SYNONYMS[item.key] || []).map(norm);
  const whole = norm(query);
  let total = 0;
  if (label.startsWith(whole)) total += 100;
  else if (label.includes(whole)) total += 70;
  if (syn.some(w => w === whole)) total += 80;
  for (const w of words) {
    const starts = s => s.split(' ').some(x => x.startsWith(w));
    if (starts(label)) total += 30;
    else if (syn.some(starts)) total += 25;
    else if (starts(sub)) total += 10;
    else if (label.includes(w) || syn.some(s => s.includes(w))) total += 5;
    else return 0;
  }
  return total;
}

// The best matches, best first (ties keep list order). With no query, the first `limit` items as they are.
export function search(items, query, limit = 8) {
  if (!norm(query)) return items.slice(0, limit);
  return items.map((item, i) => ({ item, i, s: score(item, query) })).filter(x => x.s > 0)
    .sort((a, b) => b.s - a.s || a.i - b.i).slice(0, limit).map(x => x.item);
}
