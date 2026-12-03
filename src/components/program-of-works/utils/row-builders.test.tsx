import { render, screen } from '@testing-library/react';
import {
  buildComponentBreakdownRows,
  buildComponentBreakdownPages,
  buildItemizedPages,
  buildItemizedRows,
  buildWorksRows,
  getComponentBreakdownPageCount,
  getItemizedPageCount,
} from './row-builders';
import type { ComponentBreakdownPart, ItemizedPart, WorksPart } from '@/types/program-of-works';

const formatCurrency = (value: number) => `PHP ${value.toFixed(2)}`;
const formatNumber = (value: number) => value.toFixed(2);

function createItemizedItem(index: number, subGroup?: string) {
  return {
    payItemNumber: `${1000 + index}`,
    payItemDescription: `Item ${index}`,
    quantity: 1,
    quantityEvaluated: 1,
    unitOfMeasurement: 'SQM',
    directCostTotal: 100 + index,
    directCostTotalEvaluated: 100 + index,
    directCostUnit: 100 + index,
    directCostUnitEvaluated: 100 + index,
    totalUnitCost: 112 + index,
    totalUnitCostEvaluated: 112 + index,
    percentDirectCost: 1,
    subGroup,
  };
}

function createComponentBreakdownItem(index: number, subGroup?: string) {
  return {
    itemNumber: `${2000 + index}`,
    description: `Component ${index}`,
    subGroup,
    asSubmitted: {
      percent: 1,
      quantity: 1,
      unit: 'SQM',
      material: 100 + index,
      labor: 50 + index,
      equipment: 25 + index,
      totalDirectCost: 175 + index * 3,
      markupPercent: 12,
      markupValue: 21 + index,
      vat: 22 + index,
      totalCost: 218 + index * 5,
    },
  };
}

describe('row-builders', () => {
  it('buildWorksRows renders division and part rows', () => {
    const worksItems: WorksPart[] = [
      {
        part: 'PART A',
        partDescription: 'GENERAL',
        division: 'DIVISION I',
        items: [],
        asSubmitted: 1000,
        percent: 100,
      },
    ];

    const rows = buildWorksRows(worksItems, formatCurrency);

    render(
      <table>
        <tbody>{rows}</tbody>
      </table>,
    );

    expect(screen.getByText('DIVISION I')).toBeInTheDocument();
    expect(screen.getByText('PART A - GENERAL')).toBeInTheDocument();
    expect(screen.getByText('100%')).toBeInTheDocument();
  });

  it('buildWorksRows avoids repeating normalized part descriptions', () => {
    const worksItems: WorksPart[] = [
      {
        part: 'PART C: EARTHWORK',
        partDescription: 'EARTHWORK',
        division: 'DIVISION I',
        items: [],
        asSubmitted: 1000,
        percent: 100,
      },
    ];

    const rows = buildWorksRows(worksItems, formatCurrency);

    render(
      <table>
        <tbody>{rows}</tbody>
      </table>,
    );

    expect(screen.getByText('PART C: EARTHWORK')).toBeInTheDocument();
    expect(screen.queryByText('PART C: EARTHWORK - EARTHWORK')).not.toBeInTheDocument();
  });

  it('buildItemizedRows renders grand total and division totals', () => {
    const parts: ItemizedPart[] = [
      {
        part: 'PART A',
        partDescription: 'GENERAL',
        division: 'DIVISION I',
        partTotal: 100,
        partPercent: 40,
        items: [
          {
            payItemNumber: '100',
            payItemDescription: 'Mobilization',
            quantity: 1,
            quantityEvaluated: 1,
            unitOfMeasurement: 'LOT',
            directCostTotal: 100,
            directCostTotalEvaluated: 100,
            directCostUnit: 100,
            directCostUnitEvaluated: 100,
            totalUnitCost: 112,
            totalUnitCostEvaluated: 112,
            percentDirectCost: 40,
          },
        ],
      },
      {
        part: 'PART E',
        partDescription: 'FINISHINGS',
        division: 'DIVISION II',
        partTotal: 150,
        partPercent: 60,
        items: [
          {
            payItemNumber: '500',
            payItemDescription: 'Paving',
            quantity: 2,
            quantityEvaluated: 2,
            unitOfMeasurement: 'SQM',
            directCostTotal: 150,
            directCostTotalEvaluated: 150,
            directCostUnit: 75,
            directCostUnitEvaluated: 75,
            totalUnitCost: 84,
            totalUnitCostEvaluated: 84,
            percentDirectCost: 60,
          },
        ],
      },
    ];

    const rows = buildItemizedRows(parts, formatCurrency, formatNumber);

    render(
      <table>
        <tbody>{rows}</tbody>
      </table>,
    );

    expect(screen.getByText('TOTAL OF DIVISION I')).toBeInTheDocument();
    expect(screen.getByText('TOTAL OF DIVISION II')).toBeInTheDocument();
    expect(screen.getByText('GRAND TOTAL (ALL DIVISIONS)')).toBeInTheDocument();
  });

  it('buildItemizedPages splits long rows into multiple real pages', () => {
    const parts: ItemizedPart[] = [
      {
        part: 'PART E',
        partDescription: 'FINISHINGS',
        division: 'DIVISION II',
        partTotal: 6000,
        partPercent: 100,
        items: [
          ...Array.from({ length: 20 }, (_, index) => createItemizedItem(index + 1, 'CARPENTRY AND JOINERY')),
          ...Array.from({ length: 12 }, (_, index) => createItemizedItem(index + 21, 'DOORS')),
        ],
      },
    ];

    const pages = buildItemizedPages(parts, formatCurrency, formatNumber);

    expect(pages.length).toBeGreaterThan(1);
    expect(getItemizedPageCount(parts, formatCurrency, formatNumber)).toBe(pages.length);
  });

  it('buildComponentBreakdownPages splits long rows into multiple real pages', () => {
    const parts: ComponentBreakdownPart[] = [
      {
        part: 'PART E',
        partDescription: 'FINISHINGS',
        division: 'DIVISION II',
        items: [
          ...Array.from({ length: 10 }, (_, index) => createComponentBreakdownItem(index + 1, 'CARPENTRY')),
          ...Array.from({ length: 10 }, (_, index) => createComponentBreakdownItem(index + 11, 'DOORS')),
        ],
        totals: {
          material: 1000,
          labor: 500,
          equipment: 250,
          totalDirectCost: 1750,
          markupValue: 210,
          vat: 220,
          totalCost: 2180,
        },
      },
    ];

    const pages = buildComponentBreakdownPages(parts, formatCurrency, formatNumber);

    expect(pages.length).toBeGreaterThan(1);
    expect(getComponentBreakdownPageCount(parts, formatCurrency, formatNumber)).toBe(pages.length);
  });

  it('buildComponentBreakdownRows orders PART E subgroups by earliest item number', () => {
    const parts: ComponentBreakdownPart[] = [
      {
        part: 'PART E',
        partDescription: 'FINISHINGS',
        division: 'DIVISION II',
        items: [
          createComponentBreakdownItem(30, 'DOORS'),
          createComponentBreakdownItem(10, 'CARPENTRY AND JOINERY'),
          createComponentBreakdownItem(20, 'TERMITE CONTROL'),
        ],
        totals: {
          material: 1000,
          labor: 500,
          equipment: 250,
          totalDirectCost: 1750,
          markupValue: 210,
          vat: 220,
          totalCost: 2180,
        },
      },
    ];

    const rows = buildComponentBreakdownPages(parts, formatCurrency, formatNumber)[0];

    render(
      <table>
        <tbody>{rows}</tbody>
      </table>,
    );

    const subgroupCells = screen.getAllByText(/CARPENTRY AND JOINERY|TERMITE CONTROL|DOORS/);
    expect(subgroupCells.map((cell) => cell.textContent)).toEqual([
      'CARPENTRY AND JOINERY',
      'TERMITE CONTROL',
      'DOORS',
    ]);
  });

  it('buildComponentBreakdownRows renders grand total', () => {
    const parts: ComponentBreakdownPart[] = [
      {
        part: 'PART A',
        partDescription: 'GENERAL',
        division: 'DIVISION I',
        items: [createComponentBreakdownItem(1)],
        totals: {
          material: 100,
          labor: 50,
          equipment: 25,
          totalDirectCost: 175,
          markupValue: 21,
          vat: 22,
          totalCost: 218,
        },
      },
      {
        part: 'PART E',
        partDescription: 'FINISHINGS',
        division: 'DIVISION II',
        items: [createComponentBreakdownItem(2)],
        totals: {
          material: 200,
          labor: 75,
          equipment: 30,
          totalDirectCost: 305,
          markupValue: 40,
          vat: 41,
          totalCost: 386,
        },
      },
    ];

    const rows = buildComponentBreakdownRows(parts, formatCurrency, formatNumber);

    render(
      <table>
        <tbody>{rows}</tbody>
      </table>,
    );

    expect(screen.getByText('GRAND TOTAL')).toBeInTheDocument();
    expect(screen.getByText('PHP 300.00')).toBeInTheDocument();
    expect(screen.getByText('PHP 125.00')).toBeInTheDocument();
    expect(screen.getByText('PHP 604.00')).toBeInTheDocument();
  });
});
