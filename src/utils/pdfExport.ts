import { jsPDF } from 'jspdf';
import type {
  AiCostReductionTip,
  CurrencyCode,
  CustomExpenseItem,
  GeneratedTripPlan,
  PredictorSummary,
  TransportationPreference,
  TravelCategory,
} from '../types/travel';
import { EXPENSE_CATEGORIES } from './expensePredictor';

function pdfMoney(amount: number, currency: CurrencyCode): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  const sign = safe < 0 ? '-' : '';
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  return `${sign}${currency} ${Math.abs(safe).toLocaleString(locale)}`;
}

export function downloadExpenseReportPdf(params: {
  title: string;
  origin: string;
  destination: string;
  days: number;
  travelers: number;
  rooms: number;
  currency: CurrencyCode;
  summary: PredictorSummary;
  customExpenses: CustomExpenseItem[];
  aiTips?: AiCostReductionTip[];
}): void {
  const { title, origin, destination, days, travelers, rooms, currency, summary, customExpenses, aiTips } = params;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 44;
  const maxWidth = pageWidth - margin * 2;
  let y = margin;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - margin) {
      doc.addPage();
      y = margin;
    }
  };

  const addLine = (
    text: string,
    opts?: { size?: number; bold?: boolean; color?: [number, number, number]; gap?: number; indent?: number },
  ) => {
    const size = opts?.size ?? 10;
    const bold = opts?.bold ?? false;
    const color = opts?.color ?? [30, 41, 59];
    const indent = opts?.indent ?? 0;
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    doc.setTextColor(color[0], color[1], color[2]);
    const lines = doc.splitTextToSize(text, maxWidth - indent) as string[];
    const lineHeight = size * 1.4;
    ensureSpace(lines.length * lineHeight + 4);
    for (const line of lines) {
      doc.text(line, margin + indent, y);
      y += lineHeight;
    }
    y += opts?.gap ?? 4;
  };

  doc.setFillColor(11, 25, 44);
  doc.rect(0, 0, pageWidth, 86, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(45, 212, 191);
  doc.text('TRAVELGURU AI  |  SMART EXPENSE PREDICTOR', margin, 30);

  doc.setFontSize(18);
  doc.setTextColor(255, 255, 255);
  doc.text(title.slice(0, 70), margin, 54);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  const routeLabel = origin ? `${origin} to ${destination}` : destination;
  doc.text(
    `${routeLabel}  |  ${days} Days  |  ${travelers} Travelers  |  ${rooms} Room(s)  |  Currency: ${currency}`,
    margin,
    72,
  );

  y = 112;

  const alertText =
    summary.alertLevel === 'exceeding'
      ? 'EXCEEDING BUDGET'
      : summary.alertLevel === 'approaching'
        ? 'APPROACHING LIMIT'
        : 'WITHIN BUDGET';

  addLine('Budget & Financial Summary', { size: 12, bold: true, color: [11, 25, 44], gap: 4 });
  addLine(
    `Total Estimated Trip Cost: ${pdfMoney(summary.totalExpense, currency)}   |   Available Budget: ${pdfMoney(summary.availableBudget, currency)}`,
    { size: 10, bold: true, color: [15, 118, 110], gap: 2 },
  );
  addLine(
    `Remaining Budget: ${pdfMoney(summary.remainingBudget, currency)}   |   Cost Per Person: ${pdfMoney(summary.perPersonCost, currency)}   |   Utilization: ${summary.utilizationPercent}% (${alertText})`,
    { size: 9.5, gap: 10 },
  );

  addLine('7-Category Expense Breakdown', { size: 12, bold: true, color: [11, 25, 44], gap: 4 });
  for (const cat of EXPENSE_CATEGORIES) {
    const val = summary.categoryTotals[cat.key];
    const pct = summary.totalExpense > 0 ? ((val / summary.totalExpense) * 100).toFixed(1) : '0.0';
    addLine(`- ${cat.label}: ${pdfMoney(val, currency)} (${pct}%)`, { size: 10, indent: 8, gap: 2 });
  }

  if (customExpenses.length > 0) {
    y += 6;
    addLine('Custom Expense Items Included Above', { size: 12, bold: true, color: [11, 25, 44], gap: 4 });
    for (const item of customExpenses) {
      const catLabel = EXPENSE_CATEGORIES.find((c) => c.key === item.category)?.label || item.category;
      addLine(`- ${item.title} [${catLabel}]: ${pdfMoney(item.amount, currency)}`, {
        size: 9.5,
        indent: 8,
        gap: 2,
      });
    }
  }

  if (aiTips && aiTips.length > 0) {
    y += 6;
    addLine('AI Cost Optimization Recommendations', { size: 12, bold: true, color: [11, 25, 44], gap: 4 });
    for (const tip of aiTips) {
      addLine(`- [${tip.category}] ${tip.title}: ${tip.detail} (${tip.potentialSavingsNote})`, {
        size: 9.5,
        indent: 8,
        gap: 3,
      });
    }
  }

  y += 6;
  addLine(
    `Disclaimer: All values represent planning estimates in ${currency}. Verify live hotel, transit, and ticket prices before booking.`,
    { size: 8.5, color: [100, 116, 139], gap: 4 },
  );

  const slug = destination
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  doc.save(`travelguru-${slug || 'trip'}-expense-report.pdf`);
}

export function downloadItineraryPdf(params: {
  plan: GeneratedTripPlan;
  origin: string;
  destination: string;
  endingLocation?: string;
  startDate: string;
  endDate: string;
  travelers: number;
  travelCategory: TravelCategory;
  transportationPreference: TransportationPreference;
}): void {
  const {
    plan,
    origin,
    destination,
    endingLocation,
    startDate,
    endDate,
    travelers,
    travelCategory,
    transportationPreference,
  } = params;

  const currency = plan.currency || plan.budgetBreakdown.currency || 'INR';
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 44;
  const maxWidth = pageWidth - margin * 2;
  let y = margin;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - margin) {
      doc.addPage();
      y = margin;
    }
  };

  const addWrapped = (
    text: string,
    opts?: { size?: number; bold?: boolean; color?: [number, number, number]; gap?: number; indent?: number },
  ) => {
    const size = opts?.size ?? 10;
    const bold = opts?.bold ?? false;
    const color = opts?.color ?? [30, 41, 59];
    const indent = opts?.indent ?? 0;
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    doc.setTextColor(color[0], color[1], color[2]);
    const lines = doc.splitTextToSize(text, maxWidth - indent) as string[];
    const lineHeight = size * 1.4;
    ensureSpace(lines.length * lineHeight + 4);
    for (const line of lines) {
      doc.text(line, margin + indent, y);
      y += lineHeight;
    }
    y += opts?.gap ?? 4;
  };

  const routeSuffix = endingLocation && endingLocation !== origin ? ` -> ${endingLocation}` : '';

  // Header Banner
  doc.setFillColor(11, 25, 44);
  doc.rect(0, 0, pageWidth, 86, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(45, 212, 191);
  doc.text('TRAVELGURU AI  |  TEAM GEOPBYTE', margin, 30);

  doc.setFontSize(18);
  doc.setTextColor(255, 255, 255);
  doc.text(plan.title.slice(0, 72), margin, 54);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `${origin} to ${destination}${routeSuffix}  |  ${startDate} to ${endDate}  |  ${travelers} Travelers  |  ${travelCategory}  |  ${transportationPreference}`,
    margin,
    72,
  );

  y = 110;

  addWrapped('Trip Summary', { size: 12, bold: true, color: [11, 25, 44], gap: 2 });
  addWrapped(plan.tripSummary, { size: 10, gap: 8 });

  addWrapped('Destination Overview', { size: 12, bold: true, color: [11, 25, 44], gap: 2 });
  addWrapped(plan.destinationOverview, { size: 10, gap: 10 });

  // Smart Budget Breakdown
  const b = plan.budgetBreakdown;
  const totalEst = b.totalEstimatedCost ?? b.totalEstimatedCostInr ?? 0;
  const perPersonEst = b.perPersonEstimated ?? b.perPersonEstimatedInr ?? 0;
  const availBudget = b.availableBudget ?? b.availableBudgetInr ?? 0;
  const remBudget = b.remainingBudget ?? b.remainingBudgetInr ?? 0;

  addWrapped(`Estimated Budget Breakdown (${currency} Estimates)`, {
    size: 12,
    bold: true,
    color: [11, 25, 44],
    gap: 4,
  });
  addWrapped(
    `Total Estimated Cost: ${pdfMoney(totalEst, currency)}   |   Per Traveler: ${pdfMoney(perPersonEst, currency)}   |   Target Budget: ${pdfMoney(availBudget, currency)}   |   Remaining: ${pdfMoney(remBudget, currency)} (${b.utilizationPercent}%)`,
    { size: 9.5, bold: true, color: [15, 118, 110], gap: 4 },
  );
  addWrapped(
    `Transportation: ${pdfMoney(b.transportation, currency)}  |  Accommodation: ${pdfMoney(b.accommodation, currency)}  |  Food: ${pdfMoney(b.food, currency)}  |  Activities: ${pdfMoney(b.activities, currency)}  |  Miscellaneous: ${pdfMoney(b.miscellaneous, currency)}`,
    { size: 9.5, gap: 4 },
  );
  addWrapped(
    `Note: All prices shown are AI-generated estimates in ${currency}, not confirmed live booking rates.`,
    { size: 8.5, color: [100, 116, 139], gap: 12 },
  );

  // Day-wise Itinerary
  for (const day of plan.days) {
    ensureSpace(80);
    addWrapped(`Day ${day.dayNumber}: ${day.title} (Est. ${pdfMoney(day.dayCostEstimate, currency)})`, {
      size: 12,
      bold: true,
      color: [11, 25, 44],
      gap: 4,
    });

    const slots = [
      { label: 'Morning', data: day.morning },
      { label: 'Afternoon', data: day.afternoon },
      { label: 'Evening', data: day.evening },
    ];
    for (const s of slots) {
      if (!s.data) continue;
      const cost = s.data.estimatedCost ?? s.data.estimatedCostInr ?? 0;
      addWrapped(
        `${s.label} (${s.data.timeRange}) - ${s.data.title} [${s.data.location}] - Est. ${pdfMoney(cost, currency)}`,
        { size: 10, bold: true, indent: 8, gap: 1 },
      );
      addWrapped(s.data.description, { size: 9.5, indent: 14, color: [71, 85, 105], gap: 4 });
    }

    if (day.suggestedRestaurants && day.suggestedRestaurants.length > 0) {
      const restText = day.suggestedRestaurants
        .map((r) => {
          const perPerson = r.estimatedCostPerPerson ?? r.estimatedCostPerPersonInr ?? 0;
          return `${r.name} (${r.cuisine}, ${r.area}, ~${pdfMoney(perPerson, currency)}/person)`;
        })
        .join('; ');
      addWrapped(`Suggested Restaurants: ${restText}`, { size: 9, indent: 8, color: [15, 118, 110], gap: 3 });
    }
    if (day.transportTip) {
      addWrapped(`Local Transit Tip: ${day.transportTip}`, { size: 9, indent: 8, color: [71, 85, 105], gap: 10 });
    }
  }

  // Accommodation & Transport & Tips
  if (plan.accommodationSuggestions.length > 0) {
    addWrapped('Accommodation Suggestions', { size: 12, bold: true, color: [11, 25, 44], gap: 3 });
    for (const acc of plan.accommodationSuggestions) {
      const perNight = acc.estimatedPerNight ?? acc.estimatedPerNightInr ?? 0;
      addWrapped(
        `- ${acc.name} (${acc.area}, ${acc.tier}, ~${pdfMoney(perNight, currency)}/night): ${acc.notes}`,
        { size: 9.5, indent: 8, gap: 3 },
      );
    }
  }

  if (plan.transportationRecommendations.length > 0) {
    addWrapped('Transportation Recommendations', { size: 12, bold: true, color: [11, 25, 44], gap: 3 });
    for (const rec of plan.transportationRecommendations) {
      addWrapped(`- ${rec}`, { size: 9.5, indent: 8, gap: 3 });
    }
  }

  if (plan.travelTips.length > 0) {
    addWrapped('Travel Tips', { size: 12, bold: true, color: [11, 25, 44], gap: 3 });
    for (const tip of plan.travelTips) {
      addWrapped(`- ${tip}`, { size: 9.5, indent: 8, gap: 3 });
    }
  }

  const slug = destination
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  doc.save(`travelguru-${slug || 'trip'}-itinerary.pdf`);
}
