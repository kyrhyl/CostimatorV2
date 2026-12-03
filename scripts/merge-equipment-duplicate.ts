import dotenv from 'dotenv';
import mongoose from 'mongoose';

dotenv.config({ path: '.env.local', quiet: true });

const [, , sourceIdArg, targetIdArg, ...flags] = process.argv;

if (!sourceIdArg || !targetIdArg) {
  console.error('Usage: node --import tsx scripts/merge-equipment-duplicate.ts <sourceId> <targetId> [--apply] [--delete-source]');
  process.exit(1);
}

const apply = flags.includes('--apply');
const deleteSource = flags.includes('--delete-source');

if (deleteSource && !apply) {
  console.error('--delete-source requires --apply');
  process.exit(1);
}

const sourceId = new mongoose.Types.ObjectId(sourceIdArg);
const targetId = new mongoose.Types.ObjectId(targetIdArg);

async function countReferences(id: mongoose.Types.ObjectId) {
  const [rateCount, dupaCount, projectBoqCount, estimateCount, adjustmentCount] = await Promise.all([
    mongoose.connection.collection('equipmentrates').countDocuments({ equipmentId: id }),
    mongoose.connection.collection('dupatemplates').countDocuments({ 'equipmentTemplate.equipmentId': id }),
    mongoose.connection.collection('projectboqs').countDocuments({ 'equipmentItems.equipmentId': id }),
    mongoose.connection.collection('costestimates').countDocuments({ 'estimateLines.equipmentItems.equipmentId': id }),
    mongoose.connection.collection('dupaadjustments').countDocuments({ equipmentId: String(id) }),
  ]);

  return { rateCount, dupaCount, projectBoqCount, estimateCount, adjustmentCount };
}

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not set');

  await mongoose.connect(uri);

  const equipment = mongoose.connection.collection('equipment');
  const equipmentRates = mongoose.connection.collection('equipmentrates');
  const dupaTemplates = mongoose.connection.collection('dupatemplates');
  const projectBoqs = mongoose.connection.collection('projectboqs');
  const costEstimates = mongoose.connection.collection('costestimates');
  const dupaAdjustments = mongoose.connection.collection('dupaadjustments');

  const [source, target] = await Promise.all([
    equipment.findOne({ _id: sourceId }),
    equipment.findOne({ _id: targetId }),
  ]);

  if (!source) throw new Error(`Source equipment not found: ${sourceId}`);
  if (!target) throw new Error(`Target equipment not found: ${targetId}`);

  const before = {
    source: await countReferences(sourceId),
    target: await countReferences(targetId),
  };

  const sourceRates = await equipmentRates.find({ equipmentId: sourceId }).toArray();
  const targetRateKeys = new Set(
    (await equipmentRates.find({ equipmentId: targetId }).project({ edition: 1, mode: 1 }).toArray()).map(
      (row: any) => `${row.edition}::${row.mode}`,
    ),
  );

  const migratableRates = sourceRates.filter((row: any) => !targetRateKeys.has(`${row.edition}::${row.mode}`));
  const conflictingRates = sourceRates.filter((row: any) => targetRateKeys.has(`${row.edition}::${row.mode}`));

  const plan = {
    source: {
      id: String(source._id),
      no: source.no,
      description: source.description,
      completeDescription: source.completeDescription,
      equipmentModel: source.equipmentModel,
      capacity: source.capacity,
    },
    target: {
      id: String(target._id),
      no: target.no,
      description: target.description,
      completeDescription: target.completeDescription,
      equipmentModel: target.equipmentModel,
      capacity: target.capacity,
    },
    before,
    actions: {
      migrateRates: migratableRates.map((row: any) => ({ edition: row.edition, mode: row.mode, source: row.source })),
      conflictingRates: conflictingRates.map((row: any) => ({ edition: row.edition, mode: row.mode, source: row.source })),
      migrateTemplateRefs: before.source.dupaCount,
      migrateProjectBoqRefs: before.source.projectBoqCount,
      migrateEstimateRefs: before.source.estimateCount,
      migrateAdjustmentRefs: before.source.adjustmentCount,
      deleteSource,
    },
  };

  if (!apply) {
    console.log(JSON.stringify({ mode: 'dry-run', plan }, null, 2));
    await mongoose.disconnect();
    return;
  }

  for (const rate of migratableRates) {
    await equipmentRates.updateOne({ _id: rate._id }, { $set: { equipmentId: targetId } });
  }

  await Promise.all([
    dupaTemplates.updateMany(
      { 'equipmentTemplate.equipmentId': sourceId },
      { $set: { 'equipmentTemplate.$[item].equipmentId': targetId } },
      { arrayFilters: [{ 'item.equipmentId': sourceId }] },
    ),
    projectBoqs.updateMany(
      { 'equipmentItems.equipmentId': sourceId },
      { $set: { 'equipmentItems.$[item].equipmentId': targetId } },
      { arrayFilters: [{ 'item.equipmentId': sourceId }] },
    ),
    costEstimates.updateMany(
      { 'estimateLines.equipmentItems.equipmentId': sourceId },
      { $set: { 'estimateLines.$[].equipmentItems.$[item].equipmentId': targetId } },
      { arrayFilters: [{ 'item.equipmentId': sourceId }] },
    ),
    dupaAdjustments.updateMany({ equipmentId: String(sourceId) }, { $set: { equipmentId: String(targetId) } }),
  ]);

  if (deleteSource) {
    const remaining = await countReferences(sourceId);
    const hasBlockingRefs = Object.values(remaining).some((count) => Number(count) > 0);
    if (hasBlockingRefs) {
      throw new Error(`Source equipment still has references after migration: ${JSON.stringify(remaining)}`);
    }
    await equipment.deleteOne({ _id: sourceId });
  }

  const after = {
    source: await countReferences(sourceId),
    target: await countReferences(targetId),
  };

  console.log(JSON.stringify({ mode: 'apply', plan, after }, null, 2));
  await mongoose.disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
