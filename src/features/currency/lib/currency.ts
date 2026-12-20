import { PIVOT_CODE } from '../config/codes';
import {
  type CodeString,
  type Currency,
  type RateNumber,
  type Tick,
} from '../types';
import { getLocalTodayDateNumber } from './dates';
import {
  createDivisionRateNumber,
  createUnknownRateNumber,
} from './rates';
import { splitSymbolToCodes } from './symbols';
import { alignTicks, extendTicks } from './ticks';

/**
 * Creates a Currency exchange rate structure from existing values.
 *
 * This function guarantees that created Currency's Ticks are aligned, i.e. goes chronologically, has no missing days or missing rates in between, and reaches the local today (the last rate is repeated up to it).
 *
 * @todo This function is **not pure** and depends on the current time from the external environment. This is intended for now but should be avoided by future refactoring.
 */
export const createCurrency = (
  baseCode: CodeString,
  quoteCode: CodeString,
  ticks: Tick[]
): Currency => {
  const today = getLocalTodayDateNumber();
  const body = extendTicks(alignTicks(ticks), today);

  return {
    head: ['date', `${baseCode}${quoteCode}`],
    body,
  };
};

/**
 * Creates an empty Currency that is intended to be a pivot structure.
 *
 * This structure has pivot for both base and quote codes, and is used for internal cross-rate calculations.
 *
 * Current pivot currency code is **EUR**.
 */
export const createPivotCurrency = (): Currency => {
  return createCurrency(PIVOT_CODE, PIVOT_CODE, []);
};

/**
 * Creates a derived Currency from base and quote Currencies by calculating a cross-rate (see docs for cross-rating).
 *
 * @throws When base and quote currencies have different base codes (e.g. EURCNY-USDCHF: EUR is not USD)
 * @throws When base and quote currencies are non-intersecting (i.e. their Ticks arrays has no items with the same DateNumbers)
 *
 * @todo Describe cross-rating in docs
 * @todo (maybe) Split pivot derivations into separate functions and test separately
 * @todo (maybe) Add extra RateNumber function to invert 1 / x
 */
export const createCrossCurrency = (
  base: Currency,
  quote: Currency
): Currency => {
  const [
    [baseBaseCode, baseQuoteCode],
    [quoteBaseCode, quoteQuoteCode],
  ] = [getCurrencyCodes(base), getCurrencyCodes(quote)];

  if (baseBaseCode !== quoteBaseCode) {
    const baseSymbol = base.head[1];
    const quoteSymbol = quote.head[1];

    throw new Error(`Unequal bases: "${baseSymbol}:${quoteSymbol}"`);
  }

  const head: Currency['head'] = [
    'date',
    `${baseQuoteCode}${quoteQuoteCode}`,
  ];

  const body: Currency['body'] = [];

  if (isPivotCurrency(base)) {
    return {
      head,
      body: quote.body.map(([date, rate]) => {
        return [date, rate];
      }),
    };
  }

  if (isPivotCurrency(quote)) {
    return {
      head,
      body: base.body.map(([date, rate]) => {
        if (rate) {
          return [
            date,
            createDivisionRateNumber(1 as RateNumber, rate),
          ];
        } else {
          return [date, createUnknownRateNumber()];
        }
      }),
    };
  }

  const minDate = Math.max(
    base.body[0]?.[0] ?? -Infinity,
    quote.body[0]?.[0] ?? -Infinity
  );

  const maxDate = Math.min(
    base.body[base.body.length - 1]?.[0] ?? Infinity,
    quote.body[quote.body.length - 1]?.[0] ?? Infinity
  );

  if (minDate > maxDate) {
    const baseSymbol = base.head[1];
    const quoteSymbol = quote.head[1];

    throw new Error(`No intersection: ${baseSymbol}/${quoteSymbol}`);
  }

  let i = 0;

  while (i < base.body.length && base.body[i][0] < minDate) {
    i++;
  }

  let j = 0;

  while (j < quote.body.length && quote.body[j][0] < minDate) {
    j++;
  }

  while (
    i < base.body.length &&
    j < quote.body.length &&
    base.body[i][0] <= maxDate
  ) {
    const [baseDate, baseRate] = base.body[i];
    const quoteRate = quote.body[j][1];

    if (baseRate && quoteRate) {
      body.push([
        baseDate,
        createDivisionRateNumber(quoteRate, baseRate),
      ]);
    } else {
      body.push([baseDate, createUnknownRateNumber()]);
    }

    i++;
    j++;
  }

  return { head, body };
};

/**
 * Returns `true` if Currency is a pivot one, and is suitable for internal cross-rate calculations.
 *
 * Current pivot currency code is **EUR**.
 */
export const isPivotCurrency = (currency: Currency): boolean => {
  const hasPivotCodes =
    currency.head[1] === `${PIVOT_CODE}${PIVOT_CODE}`;

  const isEmpty = currency.body.length === 0;

  return hasPivotCodes && isEmpty;
};

/**
 * Extracts both base and quote codes from a Currency structure.
 */
export const getCurrencyCodes = (
  currency: Currency
): [CodeString, CodeString] => {
  return splitSymbolToCodes(currency.head[1]);
};
