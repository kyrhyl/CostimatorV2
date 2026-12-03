import { describe, expect, it } from 'vitest';
import { sumExpenditureComponents } from './expenditure-breakdown';

describe('sumExpenditureComponents', () => {
  it('converts hourly DUPA costs and per-unit materials using each work quantity', () => {
    const result = sumExpenditureComponents([
      { quantity: 100, outputPerHour: 10, laborCost: 500, equipmentCost: 200, materialCost: 30 },
      { quantity: 20, outputPerHour: 2, laborCost: 100, equipmentCost: 50, materialCost: 10 },
    ]);
    expect(result).toEqual({ laborCost: 6000, equipmentCost: 2500, materialCost: 3200 });
  });

  it('uses the adjusted quantity once and follows the calculator when output is zero', () => {
    expect(sumExpenditureComponents([
      { quantity: 0, outputPerHour: 5, laborCost: 100, equipmentCost: 50, materialCost: 10 },
      { quantity: 4, outputPerHour: 0, laborCost: 100, equipmentCost: 50, materialCost: 10 },
    ])).toEqual({ laborCost: 0, equipmentCost: 0, materialCost: 40 });
  });
});
