export interface ExpenditureLine {
  quantity?: number;
  outputPerHour?: number;
  laborCost?: number;
  equipmentCost?: number;
  materialCost?: number;
}

/** Convert DUPA hourly labor/equipment and per-unit materials to project costs. */
export function sumExpenditureComponents(lines: ExpenditureLine[]) {
  return lines.reduce<{ laborCost: number; equipmentCost: number; materialCost: number }>((total, line) => {
    const quantity = Number(line.quantity || 0);
    const output = Number(line.outputPerHour || 0);
    const hours = output > 0 ? quantity / output : 0;
    total.laborCost += Number(line.laborCost || 0) * hours;
    total.equipmentCost += Number(line.equipmentCost || 0) * hours;
    total.materialCost += Number(line.materialCost || 0) * quantity;
    return total;
  }, { laborCost: 0, equipmentCost: 0, materialCost: 0 });
}
