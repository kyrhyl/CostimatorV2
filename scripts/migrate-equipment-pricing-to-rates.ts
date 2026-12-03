import dotenv from 'dotenv';
dotenv.config({ path: '.env.local', quiet: true });

import mongoose from 'mongoose';

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not set');

  await mongoose.connect(uri);
  const equipment = mongoose.connection.collection('equipment');
  const rates = mongoose.connection.collection('equipmentrates');

  const apply = process.argv.includes('--apply');

  const docsWithPricing = await equipment
    .find({
      $or: [
        { hourlyRate: { $exists: true, $ne: 0 } },
        { rentalRate: { $exists: true, $ne: 0 } },
        { fuelConsumptionAvgLph: { $exists: true, $ne: 0 } },
        { lubeConsumptionAvgLph: { $exists: true, $ne: 0 } },
      ],
    })
    .project({
      _id: 1,
      no: 1,
      description: 1,
      hourlyRate: 1,
      rentalRate: 1,
      fuelConsumptionAvgLph: 1,
      lubeConsumptionAvgLph: 1,
    })
    .toArray();

  console.log(`Found ${docsWithPricing.length} equipment document(s) with pricing fields.`);

  if (docsWithPricing.length === 0) {
    console.log('Nothing to migrate.');
    await mongoose.disconnect();
    return;
  }

  for (const doc of docsWithPricing) {
    const id = doc._id;
    const fields = {
      hourlyRate: doc.hourlyRate || 0,
      rentalRate: doc.rentalRate || 0,
      fuelConsumptionAvgLph: doc.fuelConsumptionAvgLph || 0,
      lubeConsumptionAvgLph: doc.lubeConsumptionAvgLph || 0,
    };

    const existingRate = await rates.findOne({ equipmentId: id, mode: 'fixed', isActive: true });

    if (!existingRate && fields.hourlyRate > 0) {
      if (apply) {
        await rates.updateOne(
          { equipmentId: id, edition: 'LEGACY', mode: 'fixed' },
          {
            $set: {
              source: 'legacy',
              ratePerHour: fields.hourlyRate,
              dryRate: fields.hourlyRate,
              isActive: true,
            },
          },
          { upsert: true },
        );
        console.log(`  Created EquipmentRate for #${doc.no} (${doc.description}): rate=${fields.hourlyRate}`);
      } else {
        console.log(`  WOULD create EquipmentRate for #${doc.no} (${doc.description}): rate=${fields.hourlyRate}`);
      }
    }

    const existingVariable = await rates.findOne({
      equipmentId: id,
      mode: 'variable_fuel_lube',
      isActive: true,
    });

    const hasFuelOrLube = fields.fuelConsumptionAvgLph > 0 || fields.lubeConsumptionAvgLph > 0;
    if (!existingVariable && hasFuelOrLube) {
      if (apply) {
        await rates.updateOne(
          { equipmentId: id, edition: 'LEGACY', mode: 'variable_fuel_lube' },
          {
            $set: {
              source: 'legacy',
              ratePerHour: fields.hourlyRate || 0,
              dryRate: fields.hourlyRate || 0,
              fuel: { avgLph: fields.fuelConsumptionAvgLph, unitCostPerLiter: 0, costPerHour: 0 },
              lube: { avgLph: fields.lubeConsumptionAvgLph, unitCostPerLiter: 0, costPerHour: 0 },
              isActive: true,
            },
          },
          { upsert: true },
        );
        console.log(`  Created variable_fuel_lube rate for #${doc.no}: fuel=${fields.fuelConsumptionAvgLph}, lube=${fields.lubeConsumptionAvgLph}`);
      } else {
        console.log(`  WOULD create variable_fuel_lube rate for #${doc.no}: fuel=${fields.fuelConsumptionAvgLph}, lube=${fields.lubeConsumptionAvgLph}`);
      }
    }

    if (apply) {
      await equipment.updateOne(
        { _id: id },
        {
          $unset: {
            hourlyRate: '',
            rentalRate: '',
            fuelConsumptionAvgLph: '',
            lubeConsumptionAvgLph: '',
          },
        },
      );
    }
  }

  if (apply) {
    console.log('\nMigration complete. Fields removed from Equipment documents.');
  } else {
    console.log('\nDry-run complete. Run with --apply to execute.');
  }

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
