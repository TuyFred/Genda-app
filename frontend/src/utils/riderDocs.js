import { mediaUrl } from './media';

export function riderDocumentItems(record = {}, t, { includeMissing = false } = {}) {
  const insurance = record.insurance_doc_url;
  const moto = record.moto_doc_url;
  const sameMoto = moto && insurance && moto === insurance;
  const items = [
    { key: 'national_id', label: t('nationalIdPhoto'), url: record.national_id_photo_url, required: true },
    { key: 'license', label: t('licensePhoto'), url: record.license_photo_url, required: true },
    { key: 'insurance', label: t('insurancePhoto'), url: insurance, required: true },
    {
      key: 'moto',
      label: `${t('motoPapers')} (${t('optional')})`,
      url: sameMoto ? null : moto,
      required: false,
    },
    { key: 'avatar', label: t('profilePhoto'), url: record.avatar_url, required: false },
  ];
  const list = includeMissing ? items : items.filter((d) => d.url);
  return list.map((d) => ({ ...d, uri: d.url ? mediaUrl(d.url) : null }));
}

export function missingRequiredDocs(record, t) {
  return riderDocumentItems(record, t, { includeMissing: true }).filter((d) => d.required && !d.url);
}
