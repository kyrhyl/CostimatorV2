export const normalizeEquipmentText = (value: unknown) =>
  String(value || '')
    .toLowerCase()
    .replace(/\b(w\/|with)\b/g, ' with ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

export const normalizeEquipmentCapacity = (value: unknown) =>
  String(value || '')
    .toLowerCase()
    .replace(/c\.?u\.?\s*m\.?/g, 'm3')
    .replace(/c\.?u\.?\s*yd\.?/g, 'yd3')
    .replace(/yards?/g, 'yd3')
    .replace(/\s+/g, '')
    .replace(/[^a-z0-9./-]+/g, '');

export const normalizeEquipmentModel = (value: unknown) =>
  String(value || '')
    .replace(/\s+/g, ' ')
    .trim();

export const hasEquipmentValue = (value: unknown) => {
  const text = String(value || '').trim();
  if (!text) return false;
  const normalized = text.toLowerCase();
  return normalized !== '-' && normalized !== '0' && normalized !== 'n/a';
};

export const buildEquipmentDescription = (description: unknown, model: unknown, capacity: unknown) => {
  const parts = [description, model, capacity]
    .map((part) => String(part || '').replace(/\s+/g, ' ').trim())
    .filter((part, index, arr) => hasEquipmentValue(part) && arr.indexOf(part) === index);

  return parts.join(' - ');
};

export const getEquipmentIdentityKey = (description: unknown, model: unknown, capacity: unknown) =>
  [
    normalizeEquipmentText(description),
    normalizeEquipmentText(model),
    normalizeEquipmentCapacity(capacity),
  ].join('|');
