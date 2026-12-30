/** 只留数字并去掉多余的前导 0 */
export const normalizeDigits = (text: string) => text.replace(/\D/g, '').replace(/^0+(?=\d)/, '');

/** 1000000 → 1,000,000 */
export const groupDigits = (digits: string) => digits.replace(/\B(?=(\d{3})+$)/g, ',');

/** 分隔后的文本里，第 digitCount 个数字之后的位置 */
export function caretAfterDigits(grouped: string, digitCount: number): number {
  if (digitCount === 0) return 0;
  let seen = 0;
  for (let i = 0; i < grouped.length; i += 1) {
    if (grouped[i] !== ',') seen += 1;
    if (seen === digitCount) return i + 1;
  }
  return grouped.length;
}
