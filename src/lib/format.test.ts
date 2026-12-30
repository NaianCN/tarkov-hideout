import { describe, expect, it } from 'vitest';
import { caretAfterDigits, groupDigits, normalizeDigits } from './format';

describe('千位分隔', () => {
  it('每三位加逗号', () => {
    expect(groupDigits('')).toBe('');
    expect(groupDigits('999')).toBe('999');
    expect(groupDigits('1000')).toBe('1,000');
    expect(groupDigits('1000000')).toBe('1,000,000');
    expect(groupDigits('12345678901')).toBe('12,345,678,901');
  });

  it('粘贴的内容只留数字，去掉前导 0', () => {
    expect(normalizeDigits('1,000,000')).toBe('1000000');
    expect(normalizeDigits('₽ 12 500')).toBe('12500');
    expect(normalizeDigits('007')).toBe('7');
    expect(normalizeDigits('000')).toBe('0');
    expect(normalizeDigits('abc')).toBe('');
  });

  it('光标跟着数字走，不算逗号', () => {
    expect(caretAfterDigits('1,000,000', 0)).toBe(0);
    expect(caretAfterDigits('1,000,000', 1)).toBe(1);
    expect(caretAfterDigits('1,000,000', 2)).toBe(3);
    expect(caretAfterDigits('1,000,000', 4)).toBe(5);
    expect(caretAfterDigits('1,000,000', 7)).toBe(9);
    expect(caretAfterDigits('1,000', 99)).toBe(5);
  });
});
