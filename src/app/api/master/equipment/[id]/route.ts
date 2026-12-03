/**
 * Master Data API - Equipment Rates [ID]
 * Single equipment operations (Get, Update, Delete)
 */

import { NextRequest, NextResponse } from 'next/server';
import mongoose from 'mongoose';
import dbConnect from '@/lib/db/connect';
import Equipment from '@/models/Equipment';
import EquipmentRate from '@/models/EquipmentRate';
import { z } from 'zod';

// ============================================================================
// Validation Schemas
// ============================================================================

const PricingFields = z.object({
  fuelConsumptionAvgLph: z.number().min(0).optional(),
  lubeConsumptionAvgLph: z.number().min(0).optional(),
  hourlyRate: z.number().min(0).optional(),
  rentalRate: z.number().min(0).optional(),
});

const UpdateEquipmentSchema = PricingFields.extend({
  no: z.number().int().nonnegative('Equipment number must be zero or positive').optional(),
  itemNumber: z.string().optional(),
  majorGroup: z.string().optional(),
  completeDescription: z.string().min(1, 'Complete description is required').optional(),
  description: z.string().min(1, 'Description is required').optional(),
  equipmentModel: z.string().optional(),
  capacity: z.string().optional(),
  flywheelHorsepower: z.number().min(0).optional(),
  rateEdition: z.string().optional(),
  syncRateEntries: z.boolean().optional(),
});

// ============================================================================
// Helper Functions
// ============================================================================

function validateInput<T>(schema: z.ZodSchema<T>, data: unknown) {
  try {
    return { success: true, data: schema.parse(data) };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return {
        success: false,
        error: error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')
      };
    }
    return { success: false, error: 'Validation failed' };
  }
}

async function syncEquipmentRates(
  equipmentId: string,
  rateEdition: string,
  equipmentData: {
    hourlyRate?: number;
    fuelConsumptionAvgLph?: number;
    lubeConsumptionAvgLph?: number;
  }
) {
  const edition = rateEdition.trim().toUpperCase();
  if (!edition) {
    return;
  }

  const hourlyRate = Number(equipmentData.hourlyRate || 0);
  const fuelAvg = Number(equipmentData.fuelConsumptionAvgLph || 0);
  const lubeAvg = Number(equipmentData.lubeConsumptionAvgLph || 0);

  await EquipmentRate.updateOne(
    { equipmentId, edition, mode: 'fixed' },
    {
      $set: {
        source: 'manual',
        ratePerHour: hourlyRate,
        dryRate: hourlyRate,
        isActive: true,
      },
    },
    { upsert: true }
  );

  await EquipmentRate.updateOne(
    { equipmentId, edition, mode: 'variable_fuel_lube' },
    {
      $set: {
        source: 'manual',
        ratePerHour: hourlyRate,
        dryRate: hourlyRate,
        fuel: {
          avgLph: fuelAvg,
          unitCostPerLiter: 0,
          costPerHour: 0,
        },
        lube: {
          avgLph: lubeAvg,
          unitCostPerLiter: 0,
          costPerHour: 0,
        },
        isActive: true,
      },
    },
    { upsert: true }
  );
}

// ============================================================================
// API Routes
// ============================================================================

/**
 * GET /api/master/equipment/[id]
 * Get a specific equipment by ID
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    await dbConnect();
    
    const equipment = await Equipment.findById(id)
      .select('-fuelConsumptionAvgLph -lubeConsumptionAvgLph -hourlyRate -rentalRate')
      .lean();
    
    if (!equipment) {
      return NextResponse.json(
        { success: false, error: 'Equipment not found' },
        { status: 404 }
      );
    }
    
    return NextResponse.json({
      success: true,
      data: equipment
    });
  } catch (error: any) {
    console.error(`GET /api/master/equipment/[id] error:`, error);
    
    // Handle invalid ObjectId
    if (error.name === 'CastError') {
      return NextResponse.json(
        { success: false, error: 'Invalid equipment ID' },
        { status: 400 }
      );
    }
    
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to fetch equipment' },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/master/equipment/[id]
 * Update a specific equipment by ID
 * 
 * Body: Partial EquipmentSchema (all fields optional)
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    await dbConnect();
    
    const body = await request.json();
    
    // Validate input
    const validation = validateInput(UpdateEquipmentSchema, body);
    if (!validation.success) {
      return NextResponse.json(
        { success: false, error: validation.error },
        { status: 400 }
      );
    }
    
    const validatedData = validation.data!;
    const { rateEdition, syncRateEntries, hourlyRate, rentalRate, fuelConsumptionAvgLph, lubeConsumptionAvgLph, ...rawUpdateData } = validatedData;
    const updateData: Record<string, unknown> = {
      ...rawUpdateData,
    };

    if (typeof updateData.no === 'number' && updateData.no <= 0) {
      delete updateData.no;
    }

    for (const key of ['itemNumber', 'majorGroup', 'completeDescription', 'description', 'equipmentModel', 'capacity'] as const) {
      if (typeof updateData[key] === 'string') {
        updateData[key] = updateData[key].trim();
      }
    }

    if (typeof updateData.completeDescription === 'string' && !updateData.description) {
      updateData.description = updateData.completeDescription;
    }
    
    // Check if nothing to update
    if (Object.keys(updateData).length === 0) {
      return NextResponse.json(
        { success: false, error: 'No fields to update' },
        { status: 400 }
      );
    }
    
    // If updating equipment number, check for duplicates
    if (typeof updateData.no === 'number' && updateData.no > 0) {
      const existing = await Equipment.findOne({
        no: updateData.no,
        _id: { $ne: id }
      });
      
      if (existing) {
        return NextResponse.json(
          { 
            success: false, 
            error: `Equipment #${updateData.no} already exists` 
          },
          { status: 409 }
        );
      }
    }
    
    // Update equipment
    const equipment = await Equipment.findByIdAndUpdate(
      id,
      { $set: updateData },
      { new: true, runValidators: true }
    ).lean();
    
    if (!equipment) {
      return NextResponse.json(
        { success: false, error: 'Equipment not found' },
        { status: 404 }
      );
    }

    if (syncRateEntries && rateEdition) {
      await syncEquipmentRates(id, rateEdition, {
        hourlyRate: Number(hourlyRate ?? 0),
        fuelConsumptionAvgLph: Number(fuelConsumptionAvgLph ?? 0),
        lubeConsumptionAvgLph: Number(lubeConsumptionAvgLph ?? 0),
      });
    }
    
    return NextResponse.json({
      success: true,
      message: 'Equipment updated successfully',
      data: equipment
    });
  } catch (error: any) {
    console.error(`PATCH /api/master/equipment/[id] error:`, error);
    
    // Handle invalid ObjectId
    if (error.name === 'CastError') {
      return NextResponse.json(
        { success: false, error: 'Invalid equipment ID' },
        { status: 400 }
      );
    }
    
    // Handle MongoDB duplicate key error
    if (error.code === 11000) {
      return NextResponse.json(
        { 
          success: false, 
          error: 'Equipment with this number already exists' 
        },
        { status: 409 }
      );
    }
    
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to update equipment' },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/master/equipment/[id]
 * Delete a specific equipment by ID
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    await dbConnect();

    const equipmentId = new mongoose.Types.ObjectId(id);

    const [rateCount, dupaTemplateCount, projectBoqCount, costEstimateCount, dupaAdjustmentCount] = await Promise.all([
      EquipmentRate.countDocuments({ equipmentId }),
      mongoose.connection.collection('dupatemplates').countDocuments({ 'equipmentTemplate.equipmentId': equipmentId }),
      mongoose.connection.collection('projectboqs').countDocuments({ 'equipmentItems.equipmentId': equipmentId }),
      mongoose.connection.collection('costestimates').countDocuments({ 'estimateLines.equipmentItems.equipmentId': equipmentId }),
      mongoose.connection.collection('dupaadjustments').countDocuments({ equipmentId: id }),
    ]);

    const blockingReferences = [
      ['DUPA template', dupaTemplateCount],
      ['project BOQ', projectBoqCount],
      ['cost estimate', costEstimateCount],
      ['DUPA adjustment', dupaAdjustmentCount],
    ].filter(([, count]) => Number(count) > 0);

    if (blockingReferences.length > 0) {
      const details = blockingReferences
        .map(([label, count]) => `${count} ${label}${Number(count) === 1 ? '' : 's'}`)
        .join(', ');

      return NextResponse.json(
        {
          success: false,
          error: `Cannot delete equipment because it is still used by ${details}. Remove or replace those references first.`,
        },
        { status: 409 }
      );
    }

    if (rateCount > 0) {
      await EquipmentRate.deleteMany({ equipmentId });
    }
      
    const equipment = await Equipment.findByIdAndDelete(equipmentId).lean();
    
    if (!equipment) {
      return NextResponse.json(
        { success: false, error: 'Equipment not found' },
        { status: 404 }
      );
    }
    
    return NextResponse.json({
      success: true,
      message: 'Equipment deleted successfully',
      data: equipment
    });
  } catch (error: any) {
    console.error(`DELETE /api/master/equipment/[id] error:`, error);
    
    // Handle invalid ObjectId
    if (error.name === 'CastError') {
      return NextResponse.json(
        { success: false, error: 'Invalid equipment ID' },
        { status: 400 }
      );
    }
    
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to delete equipment' },
      { status: 500 }
    );
  }
}
