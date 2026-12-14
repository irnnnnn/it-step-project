// Synthetic layouts and their reference. All addresses, identifiers, prices and receipts are fictitious.
const products = [
  ['milk', 'МОЛОКО 2,5% 900 МЛ', 45.5, 2],
  ['potato', 'КАРТОПЛЯ МИТА ВАГ', 24.8, 1.284],
  ['chicken_fillet', 'ФІЛЕ КУР. ОХОЛ.', 189.5, 0.738],
  ['eggs', 'ЯЙЦЯ КУР. С1 10ШТ', 68.5, 1],
  ['butter', 'МАСЛО ВЕРШК. 82% 200Г', 114.9, 1],
  ['sour_cream', 'СМЕТАНА 15% 350 Г', 41.9, 1],
  ['buckwheat', 'ГРЕЧК. ЯДРИЦЯ 1 КГ', 57.8, 1],
  ['pasta', 'МАКАРОНИ 400 Г', 34.6, 3],
  ['carrot', 'МОРКВА МИТА ВАГ', 20.4, 0.572],
  ['onion', 'ЦИБУЛЯ РІПЧАСТА ВАГ', 18.5, 0.631],
  ['apples', 'ЯБЛУКА ГОЛДЕН ВАГ', 56.9, 0.941],
  ['bananas', 'БАНАНИ ВАГ', 72.3, 0.816],
  ['cottage_cheese', 'СИР КИСЛОМОЛ. 5% 350Г', 85.9, 1],
  ['kefir', 'КЕФІР 1% 900Г', 59.9, 2],
  ['white_bread', 'ХЛІБ ТОСТОВИЙ ПШЕН. 500Г', 51.4, 1],
  ['sugar', 'ЦУКОР БІЛИЙ 1КГ', 39.5, 1],
  ['rice', 'РИС ДОВГОЗЕРНИЙ 900Г', 73.2, 2],
  ['oil', 'ОЛІЯ СОНЯШН. 0,85 Л', 74.9, 1],
  ['cucumber', 'ОГІРКИ ГЛАДКІ ВАГ', 78.5, 0.516],
  ['cabbage', 'КАПУСТА БІЛОКАЧАННА ВАГ', 39.6, 0.834],
  ['beetroot', 'БУРЯК МИТИЙ ВАГ', 27.7, 0.643],
  ['lemon', 'ЛИМОНИ ВАГ', 119.8, 0.246],
  ['flour', 'БОРОШНО ПШЕН. 1КГ', 48.9, 1],
  ['cream', 'ВЕРШКИ 20% 200МЛ', 62.2, 1],
];
const stores = { atb: ['АТБ-МАРКЕТ', 22, 1], silpo: ['СІЛЬПО', 24, 2], varus: ['VARUS', 20, 1] };
const money = (value) => value.toFixed(2).replace('.', ',');
const row = (left, right = '') => ({ left, right });
export const RECEIPT_PHOTO_SHOPS = Object.keys(stores);
export const RECEIPT_PHOTO_CONDITIONS = ['readable', 'thermal', 'angled', 'cropped'];

export function receiptPhotoSample(shop) {
  const [header, size, cycles] = stores[shop];
  const heading = [header, 'СУПЕРМАРКЕТ', 'м. Одеса, вул. Тестова, 0', 'Магазин № 000', 'ПН 000000000000',
    'ФІСКАЛЬНИЙ ЧЕК № 000000', '---------------------------------------------'].map((text) => row(text));
  const groups = [], gold = [];
  let cents = 0;
  for (let cycle = 0; cycle < cycles; cycle++) products.slice(0, size).forEach(([product, label, price, amount], index) => {
    const weighed = !Number.isInteger(amount);
    if (cycle && !weighed) amount++;
    const unit = weighed ? 'kg' : 'pcs';
    const unitPrice = price + cycle * 3;
    const sum = Math.round(unitPrice * amount * 100);
    const multiply = `${amount.toFixed(weighed ? 3 : 0).replace('.', ',')} ${weighed ? 'кг' : 'шт'} × ${money(unitPrice)}`;
    const total = `${money(sum / 100)} А`;
    let lines;
    if (shop === 'varus') lines = [row(multiply), row(label, total)];
    else if (shop === 'atb' || index % 3 === 1) lines = [row(label), row(multiply, total)];
    else if (index % 3 === 2) {
      const split = label.lastIndexOf(' ');
      lines = [row(label.slice(0, split)), row(label.slice(split + 1)), row(multiply, total)];
    } else lines = [row(label, total), row(multiply)];
    if (shop === 'silpo' && index % 3 === 1) lines.unshift(row(String(2000000000011 + index)));
    groups.push(lines);
    gold.push({ product, label, amount, unit, total: sum / 100 });
    cents += sum;
    if (index === 7 && cycle === 0) {
      groups.push([row('ПОМІДОРИ ВАГ'), row('0,385 кг × 89,00', '34,27 А')]);
      groups.push([row('СТОРНО ПОМІДОРИ ВАГ'), row('-0,385 кг × 89,00', '-34,27 А')]);
    }
    if (index === 10 && cycle === 0) { groups.at(-1).push(row('ЗНИЖКА', '-4,90')); cents -= 490; }
  });
  groups.push([row('ПАКЕТ МАЙКА', '3,50 А')]);
  cents += 350;
  const total = cents / 100;
  const footer = [row('СУМА', money(total)), row('КАРТКА', money(total)), row('ПДВ А 20%', '100,00'), row('12.12.2026 17:48')];
  return { shop, heading, groups, footer, gold, date: '2026-12-12', total };
}

// Evaluated in a browser without accessing any network or private image.
export async function renderReceiptPhoto({ sample, condition }) {
  const paper = document.createElement('canvas');
  const margin = 36, lineHeight = 35;
  const rows = [...sample.heading, ...sample.groups.flat(), ...sample.footer];
  paper.width = 800;
  paper.height = rows.length * lineHeight + 2 * margin;
  const ink = paper.getContext('2d');
  ink.fillStyle = '#fcf9ed';
  ink.fillRect(0, 0, paper.width, paper.height);
  ink.font = '26px "DejaVu Sans Mono", monospace';
  ink.textBaseline = 'middle';
  let seed = 7907;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  rows.forEach(({ left, right }, index) => {
    const y = margin + (index + 0.5) * lineHeight;
    const alpha = condition === 'thermal' ? 0.53 + 0.38 * random() : 0.92;
    ink.fillStyle = `rgba(24,22,21,${alpha})`;
    ink.textAlign = 'left';
    ink.fillText(left, margin, y);
    ink.textAlign = 'right';
    ink.fillText(right, paper.width - margin, y);
  });
  if (condition === 'thermal') {
    ink.fillStyle = 'rgba(255,251,240,0.62)';
    for (let dot = 0; dot < rows.length * 140; dot++) ink.fillRect(random() * paper.width, random() * paper.height, 0.7 + random() * 2, 0.6 + random());
    const shade = ink.createLinearGradient(0, 0, paper.width, paper.height * 0.25);
    shade.addColorStop(0, 'rgba(59,41,25,0.2)');
    shade.addColorStop(0.56, 'rgba(210,200,182,0)');
    shade.addColorStop(1, 'rgba(255,255,246,0.28)');
    ink.fillStyle = shade;
    ink.fillRect(0, 0, paper.width, paper.height);
  }
  const photo = document.createElement('canvas');
  const cropTop = condition === 'cropped' ? sample.heading.length * lineHeight + margin - 3 : 0;
  const cropBottom = condition === 'cropped' ? sample.footer.length * lineHeight + margin - 3 : 0;
  const height = paper.height - cropTop - cropBottom;
  const angle = (condition === 'angled' ? 5.25 : condition === 'thermal' ? -1.1 : 0) * Math.PI / 180;
  const border = condition === 'angled' ? 380 : condition === 'thermal' ? 325 : 30;
  photo.width = Math.ceil(paper.width * Math.cos(angle) + height * Math.abs(Math.sin(angle)) + 2 * border);
  photo.height = Math.ceil(height * Math.cos(angle) + paper.width * Math.abs(Math.sin(angle)) + 2 * border);
  const lens = photo.getContext('2d');
  lens.fillStyle = condition === 'angled' || condition === 'thermal' ? '#666155' : '#f8f5ed';
  lens.fillRect(0, 0, photo.width, photo.height);
  lens.translate(photo.width / 2, photo.height / 2);
  lens.rotate(angle);
  lens.filter = condition === 'thermal' ? 'blur(0.5px)' : condition === 'angled' ? 'blur(0.34px)' : 'none';
  lens.drawImage(paper, 0, cropTop, paper.width, height, -paper.width / 2, -height / 2, paper.width, height);
  const blob = await new Promise((resolve) => photo.toBlob(resolve, 'image/jpeg', condition === 'thermal' ? 0.69 : 0.91));
  const encoded = await new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(blob);
  });
  return { encoded, width: photo.width, height: photo.height };
}
