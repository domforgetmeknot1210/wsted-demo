import { describe, expect, it } from 'vitest';
import { cleanDetails, cleanPoint } from '@/lib/rules/report';
import { csvCell } from '@/lib/rules/csv';

describe('cleanPoint', () => {
  it('keeps the place and the accuracy, and nothing else', () => {
    expect(cleanPoint({ lat: 40.7, lng: -73.9, accuracyM: 12, note: 'x' })).toEqual({ lat: 40.7, lng: -73.9, accuracyM: 12 });
    expect(cleanPoint({ lat: 40.7, lng: -73.9 })).toEqual({ lat: 40.7, lng: -73.9 });
  });
  it.each(['abc', -1, NaN, Infinity, null])('drops an accuracy of %j', (accuracyM) => {
    expect(cleanPoint({ lat: 40.7, lng: -73.9, accuracyM })).toEqual({ lat: 40.7, lng: -73.9 });
  });
  it.each([undefined, null, 'x', {}, { lat: '40.7', lng: '-73.9' }, { lat: NaN, lng: 0 }, { lat: 91, lng: 0 }, { lat: 0, lng: 181 }])('refuses %j', (p) => {
    expect(cleanPoint(p)).toBeNull();
  });
});

describe('cleanDetails', () => {
  it('keeps the choices the app offers and leaves out the rest', () => {
    expect(cleanDetails({ size: 'large', surface: 'curb' })).toEqual({ size: 'large', surface: 'curb' });
    expect(cleanDetails({ size: '=1+1', surface: { any: 'thing' } })).toEqual({});
  });
});

describe('csvCell', () => {
  it.each(['=1+1', '+1', '-1+2', '@SUM(A1)', '\tx'])('keeps a spreadsheet from running %j', (v) => {
    expect(csvCell(v)).toBe(`'${v}`);
  });
  it('quotes commas, quotes and line breaks, and leaves numbers alone', () => {
    expect(csvCell('=HYPERLINK("a","b")')).toBe('"\'=HYPERLINK(""a"",""b"")"');
    expect(csvCell('a\nb')).toBe('"a\nb"');
    expect(csvCell(-73.9571)).toBe('-73.9571');
    expect(csvCell(undefined)).toBe('');
  });
});
