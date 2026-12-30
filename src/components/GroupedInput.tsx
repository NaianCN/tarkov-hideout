import type { InputHTMLAttributes } from 'react';
import { caretAfterDigits, groupDigits, normalizeDigits } from '../lib/format';

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> {
  /** 不带分隔符的数字 */
  value: string;
  onChange: (digits: string) => void;
  maxDigits?: number;
}

/** 显示千位分隔的数字输入框。type=number 显示不了逗号，所以用文本框 */
export function GroupedInput({ value, onChange, maxDigits, ...rest }: Props) {
  return (
    <input
      {...rest}
      type="text"
      inputMode="numeric"
      value={groupDigits(value)}
      onChange={(event) => {
        const input = event.target;
        const before = input.value.slice(0, input.selectionStart ?? input.value.length);
        const digits = normalizeDigits(input.value).slice(0, maxDigits);
        const grouped = groupDigits(digits);
        // 先改好 DOM 和光标，React 看到值相同就不会再动，光标不会跳到末尾
        input.value = grouped;
        const caret = caretAfterDigits(grouped, normalizeDigits(before).length);
        input.setSelectionRange(caret, caret);
        onChange(digits);
      }}
    />
  );
}
