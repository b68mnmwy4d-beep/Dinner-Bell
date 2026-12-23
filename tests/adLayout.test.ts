import { describe, expect, it } from 'vitest';
import { fixPrice, wholePrice } from '../src/lib/adFile';
import { joinPercents, joinPrices, readPage, type Piece } from '../src/lib/adLayout';

/** Text at a spot, with letters about half as wide as they are tall. */
const at = (x: number, y: number, h: number, text: string): Piece => ({ text, x, y, h, w: text.length * h * 0.6 });
const texts = (p: Piece[]) => p.map((i) => i.text).sort();

describe('joinPrices', () => {
  it('puts a small dollar sign, raised cents and a unit back together', () => {
    expect(texts(joinPrices([at(0, 2, 10, '$'), at(7, 0, 30, '2'), at(26, 1, 12, '99'), at(26, 18, 8, '/lb')]))).toEqual(['$2.99/lb']);
  });
  it('reads cents, two-for prices and prices without a dollar sign', () => {
    expect(texts(joinPrices([at(0, 0, 30, '89'), at(37, 0, 12, '¢')]))).toEqual(['89¢']);
    expect(texts(joinPrices([at(0, 0, 20, '2/$5')]))).toEqual(['2/$5']);
    expect(texts(joinPrices([at(0, 0, 20, '6.99')]))).toEqual(['$6.99']);
  });
  it('leaves other numbers alone', () => {
    expect(texts(joinPrices([at(0, 0, 10, '12'), at(60, 0, 10, 'count')]))).toEqual(['12', 'count']);
  });
  it('reads a stacked "% off"', () => {
    expect(texts(joinPercents([at(0, 0, 30, '50'), at(37, 0, 12, '%'), at(37, 16, 12, 'off')]))).toEqual(['50% off']);
  });
});

describe('readPage', () => {
  const cell = (x: number, y: number, price: string, name: string[], small: string, save?: string) => [
    at(x, y, 10, price),
    ...name.map((n, i) => at(x, y + 14 + i * 12, 7, n)),
    at(x, y + 14 + name.length * 12, 4.5, small),
    ...(save ? [at(x, y + 22 + name.length * 12, 4.5, save)] : []),
  ];
  it('pairs prices above names across a grid', () => {
    expect(
      readPage([
        ...cell(0, 0, '$4.99', ['Acme Brioche', 'Dinner Rolls'], '8 count', 'Save $2'),
        ...cell(150, 0, '2/$7', ['Organic Pastas'], '16 oz., select varieties'),
        ...cell(0, 90, 'BOGO', ['Peace Coffee'], '12 oz., 10-12 count', 'Save up to $15.99 on 2'),
        ...cell(150, 90, '30% OFF', ['Beef Tenderloin', 'Roast'], '', 'Save $12/lb.'),
      ]).sort(),
    ).toEqual(['Acme Brioche Dinner Rolls: $4.99', 'Beef Tenderloin Roast: 30% OFF', 'Organic Pastas: 2/$7', 'Peace Coffee: BOGO']);
  });
  it('pairs prices below names, even when the next name down is as close', () => {
    const names = ['Yellow Onions', 'Ground Beef', 'Red Apples'];
    const cells = names.flatMap((n, i) => [at(0, i * 40, 7, n), at(0, i * 40 + 17, 10, `$${i + 1}.99`)]);
    expect(readPage(cells).sort()).toEqual(['Ground Beef: $2.99', 'Red Apples: $3.99', 'Yellow Onions: $1.99']);
  });
  it('keeps "Save $4" when that is the only deal', () => {
    expect(readPage([at(0, 0, 7, 'Sparkling Water'), at(0, 12, 8, 'Save $4')])).toEqual(['Sparkling Water: Save $4']);
  });
  it('reads offers with labels around them', () => {
    const cells = [
      at(0, 0, 10, 'Save when you buy 2'), at(0, 13, 30, '2/$5'), at(0, 47, 10, 'Sale'), at(28, 48, 7, 'Select Acme'), at(0, 58, 7, 'potato chips.'),
      at(200, 0, 10, 'BOGO'), at(200, 13, 30, '50'), at(237, 13, 12, '%'), at(237, 29, 12, 'off'), at(200, 48, 7, 'Select Acme cookies.*'),
    ];
    expect(readPage(cells).sort()).toEqual(['Acme cookies: BOGO 50% off', 'Acme potato chips: 2/$5']);
  });
  it('ignores headings and small print with no price near them', () => {
    const page = [at(0, 0, 20, 'BAKERY'), at(0, 400, 8, '$4.99'), at(0, 412, 7, 'Rye Bread'), at(0, 700, 5, 'We reserve the right to limit')];
    expect(readPage(page)).toEqual(['Rye Bread: $4.99']);
  });
});

describe('fixPrice', () => {
  it('repairs what text recognition gets wrong', () => {
    expect(['$299', '$1399', '$5.99/Ib.', '$4.99/1b.', '2/$5', '$12'].map((w) => fixPrice(w))).toEqual(['$2.99', '$13.99', '$5.99/lb.', '$4.99/lb.', '2/$5', '$12']);
    expect(['2/%5', '2/37', '2/5', 'sekct'].map((w) => fixPrice(w))).toEqual(['2/$5', '2/$7', '2/5', 'Select']);
    expect(fixPrice('279', true)).toBe('$2.79');
    expect(fixPrice('279')).toBe('279');
    expect(fixPrice('102%', true)).toBe('10% off');
    expect(fixPrice('$27°')).toBe('$27');
  });
  it('believes a whole-dollar price only when a second look agrees', () => {
    expect(wholePrice('$7', '$7', false)).toBe('$7');
    expect(wholePrice('$3', '$3 79', true)).toBe('$3.79');
    expect(wholePrice('$1', '$1 4', true)).toBe('');
    expect(wholePrice('$2', '$979', true)).toBe('');
    expect(wholePrice('$2', '$2', true)).toBe('');
  });
});
