import dotenv from 'dotenv';
import mongoose from 'mongoose';

dotenv.config({ path: '.env.local', quiet: true });

type EquipmentDoc = {
  _id: mongoose.Types.ObjectId;
  no?: number;
  description?: string;
  completeDescription?: string;
  equipmentModel?: string;
  capacity?: string;
  flywheelHorsepower?: number;
  hourlyRate?: number;
  rentalRate?: number;
};

const editionArg = (process.argv[2] || '').trim().toUpperCase();

if (!editionArg) {
  console.error('Usage: node --import tsx scripts/audit-acel-equipment-duplicates.ts <EDITION>');
  process.exit(1);
}

const normalizeText = (value: unknown) =>
  String(value || '')
    .toLowerCase()
    .replace(/\b(w\/|with)\b/g, ' with ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const normalizeCapacity = (value: unknown) =>
  String(value || '')
    .toLowerCase()
    .replace(/c\.?u\.?\s*m\.?/g, 'm3')
    .replace(/c\.?u\.?\s*yd\.?/g, 'yd3')
    .replace(/yards?/g, 'yd3')
    .replace(/\s+/g, '')
    .replace(/[^a-z0-9./-]+/g, '');

async function countReferences(id: mongoose.Types.ObjectId) {
  const objectId = new mongoose.Types.ObjectId(id);
  const [rateCount, dupaCount, projectBoqCount, estimateCount] = await Promise.all([
    mongoose.connection.collection('equipmentrates').countDocuments({ equipmentId: objectId }),
    mongoose.connection.collection('dupatemplates').countDocuments({ 'equipmentTemplate.equipmentId': objectId }),
    mongoose.connection.collection('projectboqs').countDocuments({ 'equipmentItems.equipmentId': objectId }),
    mongoose.connection.collection('costestimates').countDocuments({ 'estimateLines.equipmentItems.equipmentId': objectId }),
  ]);

  return { rateCount, dupaCount, projectBoqCount, estimateCount };
}

function isStrongDuplicate(canonical: EquipmentDoc, candidate: EquipmentDoc) {
  const descA = canonical.description || canonical.completeDescription || '';
  const descB = candidate.description || candidate.completeDescription || '';
  const normalizedDescA = normalizeText(descA);
  const normalizedDescB = normalizeText(descB);
  const modelA = normalizeText(canonical.equipmentModel);
  const modelB = normalizeText(candidate.equipmentModel);
  const capacityA = normalizeCapacity(canonical.capacity);
  const capacityB = normalizeCapacity(candidate.capacity);

  if (!normalizedDescA || normalizedDescA !== normalizedDescB) return false;
  if (modelA && modelB && modelA === modelB) return true;
  if (capacityA && capacityB && capacityA === capacityB) return true;

  return false;
}

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not set');

  await mongoose.connect(uri);

  const equipmentRows = (await mongoose.connection.collection('equipment').find({}).toArray()) as EquipmentDoc[];
  const rateRows = await mongoose.connection
    .collection('equipmentrates')
    .find({ edition: editionArg, source: 'acel', mode: 'fixed', isActive: true })
    .toArray();

  const equipmentById = new Map(equipmentRows.map((row) => [String(row._id), row]));
  const canonicalRows = rateRows
    .map((rate) => equipmentById.get(String(rate.equipmentId)))
    .filter((row): row is EquipmentDoc => Boolean(row));

  const reports = [] as any[];
  for (const canonical of canonicalRows) {
    const candidates = equipmentRows.filter((candidate) => {
      if (String(candidate._id) === String(canonical._id)) return false;
      return isStrongDuplicate(canonical, candidate);
    });

    if (!candidates.length) continue;

    const canonicalRefs = await countReferences(canonical._id);
    const candidateReports = [] as any[];
    for (const candidate of candidates) {
      candidateReports.push({
        no: candidate.no,
        id: String(candidate._id),
        description: candidate.description || '',
        completeDescription: candidate.completeDescription || '',
        equipmentModel: candidate.equipmentModel || '',
        capacity: candidate.capacity || '',
        hourlyRate: Number(candidate.hourlyRate || 0),
        rentalRate: Number(candidate.rentalRate || 0),
        references: await countReferences(candidate._id),
      });
    }

    reports.push({
      canonical: {
        no: canonical.no,
        id: String(canonical._id),
        description: canonical.description || '',
        completeDescription: canonical.completeDescription || '',
        equipmentModel: canonical.equipmentModel || '',
        capacity: canonical.capacity || '',
        hourlyRate: Number(canonical.hourlyRate || 0),
        rentalRate: Number(canonical.rentalRate || 0),
        references: canonicalRefs,
      },
      duplicates: candidateReports,
    });
  }

  const uniqueDuplicateIds = new Set<string>();
  reports.forEach((entry) => entry.duplicates.forEach((dup: any) => uniqueDuplicateIds.add(dup.id)));

  console.log(
    JSON.stringify(
      {
        edition: editionArg,
        canonicalEquipmentCount: canonicalRows.length,
        groupsWithDuplicates: reports.length,
        duplicateEquipmentCount: uniqueDuplicateIds.size,
        reports,
      },
      null,
      2,
    ),
  );

  await mongoose.disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
