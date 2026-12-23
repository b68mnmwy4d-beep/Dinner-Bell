import { describe, expect, it } from 'vitest';
import { currentAds, findSaleEnd, isSameFood, parseAd, salesFor, usualSaleEnd, type StoreAd } from '../src/lib/sales';

const deals = (text: string, place?: 'before' | 'after') => parseAd(text, place).items.map((i) => `${i.name} | ${i.deal}`);

describe('parseAd', () => {
  it('reads a product grid with names above prices, skipping buttons and sizes', () => {
    expect(
      deals(`Weekly Ad\nSign in\n\nAnjou Pears\n$1.19 avg/ea\n$1.99/lb\nAdd to cart\n\nAmbassador Beef Smokies\n10 oz\n$3.99\nwas $6.99\nAdd to cart\n\nBetty Crocker Scalloped Potatoes\n2 for $5\nAdd to cart`),
    ).toEqual(['Anjou Pears | $1.99/lb', 'Ambassador Beef Smokies | $3.99 was $6.99', 'Betty Crocker Scalloped Potatoes | 2 for $5']);
  });

  it('works without blank lines', () => {
    expect(deals('Chicken Thighs\n$2.99/lb\nYellow Onions\n99¢/lb\nGround Beef\n$4.99')).toEqual([
      'Chicken Thighs | $2.99/lb', 'Yellow Onions | 99¢/lb', 'Ground Beef | $4.99',
    ]);
  });

  it('reads an ad with prices above names, and a price split over two lines', () => {
    expect(deals('$6\nOFF\nChobani Greek Yogurt, 16 pk\n\n$3.30\nOFF\nSkippy or Jif\nPeanut Butter, 2 pk')).toEqual([
      'Chobani Greek Yogurt, 16 pk | $6 OFF', 'Skippy or Jif Peanut Butter, 2 pk | $3.30 OFF',
    ]);
  });

  it('lets us switch which side the price is on', () => {
    const text = '$2.99\nLimes\n$3.99\nLemons';
    expect(deals(text, 'before')).toEqual(['Limes | $2.99', 'Lemons | $3.99']);
  });

  it('reads one deal per line, typed by hand', () => {
    expect(deals('chicken thighs $2.99/lb\n- $3.99 boxed pasta\nsalsa: buy one get one free\ncheese 20% off')).toEqual([
      'chicken thighs | $2.99/lb', 'boxed pasta | $3.99', 'salsa | buy one get one free', 'cheese | 20% off',
    ]);
  });

  it('finds nothing in text without prices', () => {
    expect(deals('Hello there\nHow are you')).toEqual([]);
  });
});

describe('sale dates', () => {
  it('finds the end date', () => {
    expect(findSaleEnd('Valid 12/21/26 - 1/18/27', '2026-12-23')).toBe('2027-01-18');
    expect(findSaleEnd('Prices good December 17 – 23', '2026-12-23')).toBe('2026-12-23');
    expect(findSaleEnd('Dec 27 - Jan 2', '2026-12-28')).toBe('2027-01-02');
    expect(findSaleEnd('Sale ends Jan. 2', '2026-12-28')).toBe('2027-01-02');
  });
  it('ignores past dates, pack sizes and bare dates', () => {
    expect(findSaleEnd('Valid 12/1/26 - 12/7/26', '2026-12-23')).toBeNull();
    expect(findSaleEnd('Spam 8/3.5 oz\nPosted 12/24', '2026-12-23')).toBeNull();
  });
  it('falls back to the usual ad week', () => {
    expect(usualSaleEnd('target', '2026-12-23')).toBe('2026-12-26'); // Saturday
    expect(usualSaleEnd('lunds-byerlys', '2026-12-23')).toBe('2026-12-23'); // Wednesday
  });
});

describe('isSameFood', () => {
  it.each([
    ['chicken thighs', 'Good & Gather Boneless Skinless Chicken Thighs, 1.5 lb'],
    ['boneless skinless chicken thighs', 'Chicken Thighs'],
    ['yellow onion', 'Onions'],
    ['tomatoes', 'Roma Tomato'],
    ['eggs', 'Large Eggs 12 ct'],
    ['chicken broth', 'Swanson Chicken Broth'],
    ['sour cream', 'Daisy Sour Cream and Dips'],
    ['maple syrup', 'Hamel Maple Syrup Co. Pure Maple Syrup'],
    ['paper towels', 'Charmin Bath Tissue and Bounty Paper Towel Double Rolls'],
    ['mayo', "Hellmann's Real Mayonnaise"],
    ['chicken thighs', 'Chicken Breasts or Thighs'],
    ['2 paper towels', 'Bounty Paper Towels'],
  ])('%s matches %s', (a, b) => expect(isSameFood(a, b)).toBe(true));

  it.each([
    ['chicken thighs', 'Chicken Breasts'],
    ['chicken thighs', 'Whole Chicken'],
    ['butter', 'Skippy Peanut Butter'],
    ['milk', 'Coconut Milk'],
    ['rice', 'Price Cutter Socks'],
    ['eggs', 'Eggplant'],
    ['potatoes', "Jackson's Sweet Potato Chips"],
    ['garlic', 'Garlic Bread'],
    ['garlic', 'Garlic and Herb Cheese'],
    ['milk', 'Acme Plant-Based Milks'],
    ['rice', 'Cauliflower Rice'],
  ])('%s does not match %s', (a, b) => expect(isSameFood(a, b)).toBe(false));
});

describe('salesFor', () => {
  const ads: StoreAd[] = [
    { store: 'target', validTo: '2026-12-26', items: [{ name: 'Acme Honey Glazed Chicken Thighs', deal: '$5' }, { name: 'Chicken Thighs', deal: '$2.99/lb' }] },
    { store: 'costco', validTo: '2026-12-20', items: [{ name: 'Chicken Thighs', deal: '$4 off' }] },
  ];
  it('gives the closest deal per store and drops ads that ended', () => {
    expect(salesFor('chicken thighs', ads, '2026-12-26')).toEqual([{ store: 'target', name: 'Chicken Thighs', deal: '$2.99/lb' }]);
    expect(currentAds(ads, '2026-12-27')).toEqual([]);
  });
});
