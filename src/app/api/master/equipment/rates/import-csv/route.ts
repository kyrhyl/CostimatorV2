import { NextRequest, NextResponse } from 'next/server';
import Papa from 'papaparse';
import dbConnect from '@/lib/db/connect';
import {
  buildEquipmentDescription,
  getEquipmentIdentityKey,
  hasEquipmentValue,
  normalizeEquipmentCapacity,
  normalizeEquipmentModel,
  normalizeEquipmentText,
} from '@/lib/equipment/identity';
import Equipment from '@/models/Equipment';
import EquipmentRate from '@/models/EquipmentRate';

type ParsedAcelRow = {
  itemNumber: string;
  equipment: string;
  category: string;
  description: string;
  model: string;
  capacity: string;
  horsepower: number;
  fixedRate: number;
  basePrice: number;
  dryRate: number;
  fuelLow: number;
  fuelHigh: number;
  fuelAvg: number;
  fuelCostPerLiter: number;
  fuelCostPerHour: number;
  lubeAvg: number;
  lubeCostPerLiter: number;
  lubeCostPerHour: number;
  variableRate: number;
};

const toNum = (value: unknown): number => {
  const cleaned = String(value ?? '')
    .replace(/[^0-9.\-]/g, '')
    .trim();
  if (!cleaned) return 0;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
};

const normalizeHeader = (header: string) => header.toLowerCase().replace(/\s+/g, ' ').trim();

async function findExistingEquipment(row: Pick<ParsedAcelRow, 'equipment' | 'description' | 'model' | 'capacity'>) {
  const shortDescription = String(row.equipment || '').trim();
  const description = buildEquipmentDescription(shortDescription, row.model, row.capacity) || row.description || shortDescription;

  let equipment = await Equipment.findOne({
    $or: [{ description }, { completeDescription: description }],
    equipmentModel: row.model,
    capacity: row.capacity,
  });

  if (equipment) return equipment;

  equipment = await Equipment.findOne({
    $or: [{ description: shortDescription }, { completeDescription: shortDescription }],
    equipmentModel: row.model,
    capacity: row.capacity,
  });

  if (equipment) return equipment;

  const normalizedDescription = normalizeEquipmentText(description);
  const normalizedShortDescription = normalizeEquipmentText(shortDescription);
  const normalizedModel = normalizeEquipmentText(row.model);
  const normalizedCapacity = normalizeEquipmentCapacity(row.capacity);

  const descriptionPatterns = [description, shortDescription].filter(Boolean);
  const regexes = descriptionPatterns.map(
    (value) => new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'), 'i')
  );

  const candidates = await Equipment.find(
    regexes.length
      ? {
          $or: [
            ...regexes.flatMap((regex) => [
              { description: regex },
              { completeDescription: regex },
            ]),
          ],
        }
      : {},
  )
    .sort({ no: 1 })
    .limit(25);

  return (
    candidates.find((candidate) => {
      const candidateDescription = normalizeEquipmentText(candidate.description || candidate.completeDescription || '');
      const candidateCompleteDescription = normalizeEquipmentText(candidate.completeDescription || '');
      const candidateModel = normalizeEquipmentText(candidate.equipmentModel || '');
      const candidateCapacity = normalizeEquipmentCapacity(candidate.capacity || '');

      const descriptionMatches =
        candidateDescription === normalizedDescription ||
        candidateDescription === normalizedShortDescription ||
        candidateCompleteDescription === normalizedDescription ||
        candidateCompleteDescription === normalizedShortDescription;

      if (!descriptionMatches) return false;
      if (normalizedModel && candidateModel && candidateModel !== normalizedModel) return false;
      if (normalizedCapacity && candidateCapacity && candidateCapacity !== normalizedCapacity) return false;
      return true;
    }) || null
  );
}

const headerMap: Record<string, keyof ParsedAcelRow | 'ignore'> = {
  'item no': 'itemNumber',
  'item number': 'itemNumber',
  equipment: 'equipment',
  description: 'description',
  category: 'category',
  model: 'model',
  capacity: 'capacity',
  horsepower: 'horsepower',
  '27th ed operated hourly rate (with fuel/oil)': 'fixedRate',
  '27th ed': 'fixedRate',
  'fixed price': 'fixedRate',
  'base price': 'basePrice',
  'flywheel horsepower': 'horsepower',
  '27th ed operated dry rate (without fuel/oil)': 'dryRate',
  'low fuel consumption (l/hr)': 'fuelLow',
  'high fuel consumption (l/hr)': 'fuelHigh',
  'average fuel consumption (l/hr)': 'fuelAvg',
  'fuel cost per liter (actual price)': 'fuelCostPerLiter',
  'fuel cost per liter': 'fuelCostPerLiter',
  'fuel cost': 'fuelCostPerHour',
  'average oil/lubricant consumption (l/hr)': 'lubeAvg',
  'oil/lubricant cost per liter (actual price)': 'lubeCostPerLiter',
  'oil/lubricant cost per liter': 'lubeCostPerLiter',
  'oil/lubricant cost': 'lubeCostPerHour',
  'calculation (fuel variation)': 'ignore',
  'rental rate/operated with fuel & oil/lubricant': 'variableRate',
};

function normalizeAcelRows(rawRows: any[]): ParsedAcelRow[] {
  return rawRows
    .map((row) => {
      const mapped: Partial<ParsedAcelRow> = {};
      for (const [k, v] of Object.entries(row)) {
        const key = headerMap[normalizeHeader(k)];
        if (!key || key === 'ignore') continue;
        if (
          key === 'horsepower' ||
          key === 'fixedRate' ||
          key === 'dryRate' ||
          key === 'fuelLow' ||
          key === 'fuelHigh' ||
          key === 'fuelAvg' ||
          key === 'fuelCostPerLiter' ||
          key === 'fuelCostPerHour' ||
          key === 'lubeAvg' ||
          key === 'lubeCostPerLiter' ||
          key === 'lubeCostPerHour' ||
          key === 'variableRate'
        ) {
          (mapped as any)[key] = toNum(v);
        } else {
          (mapped as any)[key] = String(v ?? '').trim();
        }
      }

      return {
        itemNumber: String(mapped.itemNumber || '').trim(),
        equipment: String(mapped.equipment || '').trim(),
        description: buildEquipmentDescription(mapped.equipment, normalizeEquipmentModel(mapped.model), mapped.capacity),
        category: String(mapped.category || '').trim().toUpperCase(),
        model: normalizeEquipmentModel(mapped.model),
        capacity: String(mapped.capacity || '').trim(),
        horsepower: Number(mapped.horsepower || 0),
        fixedRate: Number(mapped.fixedRate || 0),
        basePrice: Number(mapped.basePrice || 0),
        dryRate: Number(mapped.dryRate || mapped.basePrice || 0),
        fuelLow: Number(mapped.fuelLow || 0),
        fuelHigh: Number(mapped.fuelHigh || 0),
        fuelAvg: Number(mapped.fuelAvg || 0),
        fuelCostPerLiter: Number(mapped.fuelCostPerLiter || 0),
        fuelCostPerHour: Number(mapped.fuelCostPerHour || 0),
        lubeAvg: Number(mapped.lubeAvg || 0),
        lubeCostPerLiter: Number(mapped.lubeCostPerLiter || 0),
        lubeCostPerHour: Number(mapped.lubeCostPerHour || 0),
        variableRate: Number(mapped.variableRate || mapped.basePrice || 0),
      } satisfies ParsedAcelRow;
    })
    .filter((row) => row.equipment && (row.fixedRate > 0 || row.basePrice > 0 || row.variableRate > 0))
    .filter((row, index, rows) => {
      const key = getEquipmentIdentityKey(row.equipment, row.model, row.capacity);
      return rows.findIndex((candidate) => getEquipmentIdentityKey(candidate.equipment, candidate.model, candidate.capacity) === key) === index;
    });
}

export async function POST(request: NextRequest) {
  try {
    await dbConnect();
    const contentType = request.headers.get('content-type') || '';
    let edition = '';
    let csvData = '';

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      edition = String(formData.get('edition') || '').trim().toUpperCase();
      const file = formData.get('file') as File | null;
      if (!file) {
        return NextResponse.json({ success: false, error: 'CSV file is required' }, { status: 400 });
      }
      csvData = (await file.text()).trim();
    } else {
      const body = await request.json();
      edition = String(body?.edition || '').trim().toUpperCase();
      csvData = String(body?.csvData || '').trim();
    }

    if (!edition) return NextResponse.json({ success: false, error: 'edition is required' }, { status: 400 });
    if (!csvData) return NextResponse.json({ success: false, error: 'csvData is required' }, { status: 400 });

    const parsed = Papa.parse(csvData, { header: true, skipEmptyLines: true });
    if (parsed.errors.length > 0) {
      return NextResponse.json({ success: false, error: parsed.errors[0].message }, { status: 400 });
    }

    const rows = normalizeAcelRows(parsed.data as any[]);
    if (!rows.length) {
      return NextResponse.json({ success: false, error: 'No valid ACEL rows found' }, { status: 400 });
    }

    const maxNoDoc = await Equipment.findOne().sort({ no: -1 }).select('no').lean();
    let nextNo = Number(maxNoDoc?.no || 0) + 1;

    let equipmentCreated = 0;
    let equipmentMatched = 0;
    let fixedRatesUpserted = 0;
    let variableRatesUpserted = 0;
    let skippedRows = 0;

    for (const row of rows) {
      let equipment = await findExistingEquipment(row);

      if (!equipment) {
        equipment = await Equipment.create({
          no: nextNo,
          itemNumber: row.itemNumber,
          majorGroup: row.category,
          description: row.description || row.equipment,
          completeDescription: row.description || row.equipment,
          equipmentModel: row.model,
          capacity: row.capacity,
          flywheelHorsepower: row.horsepower,
        });
        nextNo += 1;
        equipmentCreated += 1;
      } else {
        const patch: Record<string, unknown> = {};
        if (row.itemNumber && equipment.itemNumber !== row.itemNumber) patch.itemNumber = row.itemNumber;
        if (row.category && equipment.majorGroup !== row.category) patch.majorGroup = row.category;
        if ((row.description || row.equipment) && equipment.description !== (row.description || row.equipment)) {
          patch.description = row.description || row.equipment;
        }
        if ((row.description || row.equipment) && equipment.completeDescription !== (row.description || row.equipment)) {
          patch.completeDescription = row.description || row.equipment;
        }
        if (row.model && equipment.equipmentModel !== row.model) patch.equipmentModel = row.model;
        if (row.capacity && equipment.capacity !== row.capacity) patch.capacity = row.capacity;
        if ((!equipment.flywheelHorsepower || equipment.flywheelHorsepower === 0) && row.horsepower > 0) {
          patch.flywheelHorsepower = row.horsepower;
        }
        if (Object.keys(patch).length > 0) {
          await Equipment.updateOne({ _id: equipment._id }, { $set: patch });
        }
        equipmentMatched += 1;
      }

      if (row.fixedRate <= 0 && row.variableRate <= 0) {
        skippedRows += 1;
        continue;
      }

      const equipmentId = equipment._id;
      await EquipmentRate.updateOne(
        { equipmentId, edition, mode: 'fixed' },
        {
          $set: {
            category: row.category,
            source: 'acel',
            ratePerHour: row.fixedRate || row.variableRate,
            dryRate: row.dryRate || row.fixedRate || row.variableRate,
            isActive: true,
          },
        },
        { upsert: true }
      );
      fixedRatesUpserted += 1;

      await EquipmentRate.updateOne(
        { equipmentId, edition, mode: 'variable_fuel_lube' },
        {
          $set: {
            category: row.category,
            source: 'acel',
            ratePerHour: row.variableRate || row.basePrice || row.fixedRate,
            dryRate: row.basePrice || row.dryRate || row.fixedRate,
            fuel: {
              lowLph: row.fuelLow,
              highLph: row.fuelHigh,
              avgLph: row.fuelAvg,
              unitCostPerLiter: row.fuelCostPerLiter,
              costPerHour: row.fuelCostPerHour,
            },
            lube: {
              avgLph: row.lubeAvg,
              unitCostPerLiter: row.lubeCostPerLiter,
              costPerHour: row.lubeCostPerHour,
            },
            isActive: true,
          },
        },
        { upsert: true }
      );
      variableRatesUpserted += 1;
    }

    return NextResponse.json({
      success: true,
      message: 'ACEL CSV import completed',
      summary: {
        parsedRows: rows.length,
        equipmentCreated,
        equipmentMatched,
        fixedRatesUpserted,
        variableRatesUpserted,
        skippedRows,
        edition,
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to import ACEL rates CSV' },
      { status: 500 }
    );
  }
}
