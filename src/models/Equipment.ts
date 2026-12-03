import mongoose, { Schema, Document } from 'mongoose';

export interface IEquipment extends Document {
  no: number;
  itemNumber?: string;
  majorGroup?: string;
  completeDescription: string;
  description: string;
  equipmentModel?: string;
  capacity?: string;
  flywheelHorsepower?: number;
  createdAt: Date;
  updatedAt: Date;
}

const EquipmentSchema = new Schema<IEquipment>(
  {
    no: {
      type: Number,
      required: true,
      unique: true
    },
    itemNumber: {
      type: String,
      default: '',
      trim: true,
    },
    majorGroup: {
      type: String,
      default: '',
      trim: true,
    },
    completeDescription: {
      type: String,
      required: true
    },
    description: {
      type: String,
      required: true
    },
    equipmentModel: {
      type: String,
      default: ''
    },
    capacity: {
      type: String,
      default: ''
    },
    flywheelHorsepower: {
      type: Number,
      default: 0
    }
  },
  {
    timestamps: true
  }
);

// Index for faster searches
EquipmentSchema.index({ description: 1 });
EquipmentSchema.index({ itemNumber: 1 });
EquipmentSchema.index({ majorGroup: 1 });

export default mongoose.models.Equipment || mongoose.model<IEquipment>('Equipment', EquipmentSchema);
