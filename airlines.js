// 航空会社の分類表（コールサインの先頭3文字 = ICAO航空会社コード）
// 追加・変更はここだけ触ればOK。
window.CATEGORIES = [
  { id: 'jp_major', name: '日本の大手',   color: '#ff5a5f' },
  { id: 'jp_mid',   name: '日本の中堅',   color: '#ffb020' },
  { id: 'jp_lcc',   name: '日本のLCC',    color: '#ff7ad9' },
  { id: 'jp_reg',   name: '日本の地域航空', color: '#5ee08a' },
  { id: 'fx_lcc',   name: '海外LCC',      color: '#b48cff' },
  { id: 'fx_fsc',   name: '海外の航空会社', color: '#4fb3ff' },
  { id: 'cargo',    name: '貨物',         color: '#c9a36b' },
  { id: 'other',    name: 'その他・不明',  color: '#9aa6b2' },
];

window.AIRLINES = {
  // 日本の大手
  JAL: ['日本航空', 'jp_major'], ANA: ['全日空', 'jp_major'],
  // 日本の中堅
  SKY: ['スカイマーク', 'jp_mid'], ADO: ['AIRDO', 'jp_mid'],
  SNJ: ['ソラシドエア', 'jp_mid'], SFJ: ['スターフライヤー', 'jp_mid'],
  // 日本のLCC
  APJ: ['ピーチ', 'jp_lcc'], JJP: ['ジェットスター・ジャパン', 'jp_lcc'],
  SJO: ['スプリング・ジャパン', 'jp_lcc'], TZP: ['ZIPAIR', 'jp_lcc'],
  // 日本の地域航空
  JTA: ['日本トランスオーシャン航空', 'jp_reg'], RAC: ['琉球エアーコミューター', 'jp_reg'],
  JAC: ['日本エアコミューター', 'jp_reg'], HAC: ['北海道エアシステム', 'jp_reg'],
  JLJ: ['ジェイエア', 'jp_reg'], AKX: ['ANAウイングス', 'jp_reg'],
  IBX: ['IBEXエアラインズ', 'jp_reg'], FDA: ['フジドリームエアラインズ', 'jp_reg'],
  ORC: ['オリエンタルエアブリッジ', 'jp_reg'], AHX: ['天草エアライン', 'jp_reg'],
  // 海外LCC
  JJA: ['チェジュ航空', 'fx_lcc'], JNA: ['ジンエアー', 'fx_lcc'], TWB: ['ティーウェイ航空', 'fx_lcc'],
  ABL: ['エアプサン', 'fx_lcc'], ASV: ['エアソウル', 'fx_lcc'], ESR: ['イースター航空', 'fx_lcc'],
  HKE: ['HK Express', 'fx_lcc'], TTW: ['タイガーエア台湾', 'fx_lcc'], CQH: ['春秋航空', 'fx_lcc'],
  TGW: ['スクート', 'fx_lcc'], CEB: ['セブパシフィック', 'fx_lcc'], VJC: ['ベトジェット', 'fx_lcc'],
  XAX: ['エアアジアX', 'fx_lcc'], TAX: ['タイ・エアアジアX', 'fx_lcc'], AXM: ['エアアジア', 'fx_lcc'],
  JST: ['ジェットスター', 'fx_lcc'],
  // 海外の航空会社（主なもの）
  KAL: ['大韓航空', 'fx_fsc'], AAR: ['アシアナ航空', 'fx_fsc'], CPA: ['キャセイパシフィック', 'fx_fsc'],
  EVA: ['エバー航空', 'fx_fsc'], CAL: ['チャイナエアライン', 'fx_fsc'], SJX: ['スターラックス', 'fx_fsc'],
  CCA: ['中国国際航空', 'fx_fsc'], CES: ['中国東方航空', 'fx_fsc'], CSN: ['中国南方航空', 'fx_fsc'],
  SIA: ['シンガポール航空', 'fx_fsc'], THA: ['タイ国際航空', 'fx_fsc'], PAL: ['フィリピン航空', 'fx_fsc'],
  HVN: ['ベトナム航空', 'fx_fsc'], MAS: ['マレーシア航空', 'fx_fsc'], GIA: ['ガルーダ', 'fx_fsc'],
  UAL: ['ユナイテッド', 'fx_fsc'], DAL: ['デルタ', 'fx_fsc'], AAL: ['アメリカン', 'fx_fsc'],
  HAL: ['ハワイアン', 'fx_fsc'], ACA: ['エア・カナダ', 'fx_fsc'], QFA: ['カンタス', 'fx_fsc'],
  BAW: ['ブリティッシュ・エアウェイズ', 'fx_fsc'], AFR: ['エールフランス', 'fx_fsc'],
  DLH: ['ルフトハンザ', 'fx_fsc'], KLM: ['KLM', 'fx_fsc'], FIN: ['フィンエアー', 'fx_fsc'],
  UAE: ['エミレーツ', 'fx_fsc'], QTR: ['カタール航空', 'fx_fsc'], ETD: ['エティハド', 'fx_fsc'],
  THY: ['ターキッシュ', 'fx_fsc'], MGL: ['MIATモンゴル', 'fx_fsc'],
  // 貨物
  NCA: ['日本貨物航空', 'cargo'], FDX: ['FedEx', 'cargo'], UPS: ['UPS', 'cargo'],
  GTI: ['アトラス航空', 'cargo'], CLX: ['カーゴルクス', 'cargo'], ABW: ['エアブリッジカーゴ', 'cargo'],
  CKK: ['中国貨運航空', 'cargo'], AHK: ['エア・ホンコン', 'cargo'], PAC: ['ポーラーエア', 'cargo'],
};

window.classify = function (callsign, reg) {
  const cs = (callsign || '').trim().toUpperCase();
  const code = /^[A-Z]{3}\d/.test(cs) ? cs.slice(0, 3) : null;
  if (code && AIRLINES[code]) return { code, name: AIRLINES[code][0], cat: AIRLINES[code][1] };
  if (code) return { code, name: code, cat: 'fx_fsc' };       // 未登録の定期便は「海外」扱い
  return { code: null, name: (reg || '').startsWith('JA') ? '国内の自家用・公用機など' : '不明', cat: 'other' };
};
